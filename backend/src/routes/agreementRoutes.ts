import crypto from 'node:crypto';
import { Router } from 'express';
import {
  agreementTemplateSchema,
  formatCandidateDisplayName,
  renderAgreementTemplate,
  signAgreementSchema,
  type AgreementTemplateRecord,
  type CandidateAgreementRecord,
  type CandidateRecord,
  type SignatureEvidenceRecord,
} from '@workdesk/shared';
import { z } from 'zod';
import { isStorageConfigured } from '../config/env.js';
import { adminDb } from '../config/firebase.js';
import { authenticate, requireRole, requireSetupComplete } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { recordAuditLog } from '../services/auditService.js';
import { getCompanySettings } from '../services/companySettingsService.js';
import {
  createNotification,
  sendCandidateEventEmailSafe,
} from '../services/notificationService.js';
import { computeSha256, generateSignedAgreementPdfBuffer } from '../services/pdfService.js';
import { readPrivateFile, savePrivateFile } from '../services/storageService.js';
import {
  assertStudentStepUnlocked,
  completeTaskByProcessCode,
} from '../services/workflowEngineService.js';
import { Errors } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export const agreementRouter = Router();

async function getSignedAgreementPdf(
  agr: CandidateAgreementRecord
): Promise<{ buffer: Buffer; contentType: string }> {
  if (agr.status !== 'SIGNED' && !agr.signedPdfStoragePath) {
    throw Errors.notFound('Signed PDF not yet generated');
  }
  if (agr.signedPdfStoragePath && isStorageConfigured()) {
    return readPrivateFile(agr.signedPdfStoragePath);
  }
  if (!agr.signatureId) {
    throw Errors.notFound('Signature evidence not found');
  }
  const [sigSnap, company] = await Promise.all([
    adminDb.collection('signatures').doc(agr.signatureId).get(),
    getCompanySettings(),
  ]);
  if (!sigSnap.exists) {
    throw Errors.notFound('Signature evidence not found');
  }
  const { buffer } = await generateSignedAgreementPdfBuffer(
    agr,
    sigSnap.data() as SignatureEvidenceRecord,
    company
  );
  return { buffer, contentType: 'application/pdf' };
}

// ============================================================================
// ADMIN AGREEMENT TEMPLATES & ASSIGNMENTS (/api/v1/admin/agreements)
// ============================================================================

agreementRouter.get(
  '/admin/agreements',
  authenticate,
  requireRole('ADMIN'),
  async (_req, res, next) => {
    try {
      const [tplSnap, candAgrSnap] = await Promise.all([
        adminDb.collection('agreementTemplates').orderBy('createdAt', 'desc').get(),
        adminDb.collection('candidateAgreements').orderBy('assignedAt', 'desc').get(),
      ]);
      sendSuccess(res, {
        templates: tplSnap.docs.map((d) => d.data()),
        assignedAgreements: candAgrSnap.docs.map((d) => d.data()),
      });
    } catch (err) {
      next(err);
    }
  }
);

agreementRouter.post(
  '/admin/agreements/templates',
  authenticate,
  requireRole('ADMIN'),
  validateBody(agreementTemplateSchema),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof agreementTemplateSchema>;
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      const tpl: AgreementTemplateRecord = {
        id,
        title: body.title,
        agreementType: body.agreementType,
        referencePrefix: body.referencePrefix,
        content: body.content,
        clauses: body.clauses,
        currentVersion: 1,
        status: 'DRAFT',
        storagePath: null,
        createdBy: req.auth!.uid,
        createdAt: now,
        updatedAt: now,
        publishedAt: null,
      };
      await adminDb.collection('agreementTemplates').doc(id).set(tpl);
      sendSuccess(res, tpl, 201);
    } catch (err) {
      next(err);
    }
  }
);

agreementRouter.patch(
  '/admin/agreements/templates/:id',
  authenticate,
  requireRole('ADMIN'),
  validateBody(agreementTemplateSchema.partial()),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const ref = adminDb.collection('agreementTemplates').doc(id);
      const snap = await ref.get();
      if (!snap.exists) throw Errors.notFound('Agreement template not found');
      const existing = snap.data() as AgreementTemplateRecord;

      const now = new Date().toISOString();
      const nextVersion =
        existing.status === 'PUBLISHED' ? existing.currentVersion + 1 : existing.currentVersion;

      const updated: AgreementTemplateRecord = {
        ...existing,
        ...(req.body as Partial<AgreementTemplateRecord>),
        currentVersion: nextVersion,
        status: existing.status === 'PUBLISHED' ? 'DRAFT' : existing.status,
        updatedAt: now,
      };
      await ref.set(updated);
      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  }
);

agreementRouter.post(
  '/admin/agreements/templates/:id/publish',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const ref = adminDb.collection('agreementTemplates').doc(id);
      const snap = await ref.get();
      if (!snap.exists) throw Errors.notFound('Agreement template not found');
      const tpl = snap.data() as AgreementTemplateRecord;

      const now = new Date().toISOString();
      await ref.update({ status: 'PUBLISHED', publishedAt: now, updatedAt: now });

      await recordAuditLog({
        eventType: 'AGREEMENT_PUBLISHED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        action: `Published agreement template ${tpl.title} v${tpl.currentVersion}`,
        requestId: req.requestId,
        metadata: { templateId: id, version: tpl.currentVersion },
      });

      const updated = await ref.get();
      sendSuccess(res, updated.data());
    } catch (err) {
      next(err);
    }
  }
);

const assignAgreementSchema = z.object({
  candidateUid: z.string().trim().min(1),
});

agreementRouter.post(
  '/admin/agreements/templates/:id/assign',
  authenticate,
  requireRole('ADMIN'),
  validateBody(assignAgreementSchema),
  async (req, res, next) => {
    try {
      const templateId = String(req.params.id);
      const { candidateUid } = req.body as z.infer<typeof assignAgreementSchema>;

      const [tplSnap, candSnap, company] = await Promise.all([
        adminDb.collection('agreementTemplates').doc(templateId).get(),
        adminDb.collection('candidates').doc(candidateUid).get(),
        getCompanySettings(),
      ]);

      if (!tplSnap.exists) throw Errors.notFound('Agreement template not found');
      if (!candSnap.exists) throw Errors.notFound('Candidate not found');

      const tpl = tplSnap.data() as AgreementTemplateRecord;
      if (tpl.status !== 'PUBLISHED') {
        throw Errors.badRequest('Only published agreement templates can be assigned.');
      }

      const candidate = candSnap.data() as CandidateRecord;
      const now = new Date().toISOString();
      const agrId = crypto.randomUUID();
      const agrRefNum = `${tpl.referencePrefix}-${candidate.candidateId}-${Date.now().toString().slice(-4)}`;

      const rendered = renderAgreementTemplate(tpl.content, {
        candidateFullName: formatCandidateDisplayName(candidate),
        candidateId: candidate.candidateId,
        designation: candidate.administrativeInformation?.designation || 'Intern',
        department: candidate.administrativeInformation?.departmentName || 'Assigned Department',
        internshipStartDate: candidate.administrativeInformation?.internshipStartDate || 'TBD',
        internshipEndDate: candidate.administrativeInformation?.internshipEndDate || 'TBD',
        companyLegalName: company.companyLegalName,
        agreementReference: agrRefNum,
        agreementDate: now.slice(0, 10),
      });

      const record: CandidateAgreementRecord = {
        id: agrId,
        templateId: tpl.id,
        templateVersion: tpl.currentVersion,
        agreementType: tpl.agreementType,
        agreementReference: agrRefNum,
        title: tpl.title,
        renderedContent: rendered,
        clauses: tpl.clauses,
        candidateUid,
        candidateId: candidate.candidateId,
        status: 'PENDING',
        originalHash: computeSha256(rendered),
        signedPdfStoragePath: null,
        signedDocumentHash: null,
        signatureId: null,
        assignedBy: req.auth!.uid,
        assignedAt: now,
        signedAt: null,
      };

      await adminDb.collection('candidateAgreements').doc(agrId).set(record);

      await Promise.all([
        createNotification({
          recipientUid: candidateUid,
          type: 'GENERAL',
          title: `Agreement Assigned: ${tpl.title}`,
          message: `Please review and electronically sign ${tpl.title} (${agrRefNum}).`,
          actionUrl: '/student/agreements',
        }),
        sendCandidateEventEmailSafe({
          candidateUid,
          eventKey:
            tpl.agreementType === 'NDA' ? 'NDA_SIGNING_REMINDER' : 'AGREEMENT_SIGNING_REMINDER',
          actionUrl: '/student/agreements',
          actionLabel: 'Review & Sign Agreement',
          idempotencyKey: `agr_assigned:${record.id}`,
          metaRows: [
            { label: 'Agreement', value: tpl.title },
            { label: 'Reference', value: agrRefNum },
          ],
        }),
      ]);

      await recordAuditLog({
        eventType: 'AGREEMENT_ASSIGNED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        targetUid: candidateUid,
        action: `Assigned ${tpl.title} (${agrRefNum})`,
        requestId: req.requestId,
        metadata: { agrId, templateId, agrRefNum },
      });

      sendSuccess(res, record, 201);
    } catch (err) {
      next(err);
    }
  }
);

agreementRouter.get(
  '/admin/agreements/:agrId/pdf',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const agrId = String(req.params.agrId);
      const snap = await adminDb.collection('candidateAgreements').doc(agrId).get();
      if (!snap.exists) throw Errors.notFound('Agreement not found');
      const agr = snap.data() as CandidateAgreementRecord;
      const { buffer, contentType } = await getSignedAgreementPdf(agr);
      res.setHeader('Content-Type', contentType);
      res.setHeader(
        'Content-Disposition',
        `inline; filename="${agr.agreementReference}-signed.pdf"`
      );
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================================
// STUDENT AGREEMENTS & SIGNING (/api/v1/student/agreements)
// ============================================================================

agreementRouter.get(
  '/student/agreements',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const [agrSnap, sigSnap] = await Promise.all([
        adminDb.collection('candidateAgreements').where('candidateUid', '==', uid).get(),
        adminDb.collection('signatures').where('candidateUid', '==', uid).get(),
      ]);

      sendSuccess(res, {
        agreements: agrSnap.docs.map((d) => d.data()),
        signatures: sigSnap.docs.map((d) => d.data()),
      });
    } catch (err) {
      next(err);
    }
  }
);

agreementRouter.post(
  '/student/agreements/:agrId/sign',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  validateBody(signAgreementSchema),
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const agrId = String(req.params.agrId);
      const body = req.body as z.infer<typeof signAgreementSchema>;

      const [agrSnap, candSnap, company] = await Promise.all([
        adminDb.collection('candidateAgreements').doc(agrId).get(),
        adminDb.collection('candidates').doc(uid).get(),
        getCompanySettings(),
      ]);

      if (!agrSnap.exists) throw Errors.notFound('Agreement not found');
      const agr = agrSnap.data() as CandidateAgreementRecord;

      if (agr.candidateUid !== uid) throw Errors.forbidden();
      if (agr.status === 'SIGNED') {
        throw Errors.conflict('This agreement has already been signed and is immutable.');
      }
      if (agr.status !== 'PENDING') {
        throw Errors.badRequest(`Cannot sign agreement in status ${agr.status}.`);
      }

      if (agr.clauses.length > 0) {
        const missing = agr.clauses.filter((c) => !body.acceptedClauses.includes(c));
        if (missing.length > 0) {
          throw Errors.badRequest('All mandatory clauses must be acknowledged before signing.');
        }
      }

      const requiredStep = agr.agreementType === 'NDA' ? 'DP06' : 'DP07';
      await assertStudentStepUnlocked(uid, requiredStep);

      const candidate = candSnap.data() as CandidateRecord;
      const now = new Date().toISOString();
      const sigId = crypto.randomUUID();

      const signature: SignatureEvidenceRecord = {
        id: sigId,
        agreementId: agr.id,
        agreementVersion: agr.templateVersion,
        agreementReference: agr.agreementReference,
        candidateUid: uid,
        candidateId: candidate.candidateId,
        candidateNameSnapshot: formatCandidateDisplayName(candidate),
        signatureMethod: body.signatureMethod,
        signatureValue: body.signatureValue,
        signingDeclaration: body.signingDeclaration,
        acceptedClauses: body.acceptedClauses,
        originalDocumentHash: agr.originalHash,
        signedDocumentHash: '',
        authConfirmationRef: `auth_${req.auth!.token.auth_time || Date.now()}`,
        requestId: req.requestId,
        signedAt: now,
      };

      const { buffer, sha256 } = await generateSignedAgreementPdfBuffer(agr, signature, company);
      signature.signedDocumentHash = sha256;

      let storagePath: string | null = null;
      if (isStorageConfigured()) {
        storagePath = `candidates/${uid}/agreements/${agr.id}/v${agr.templateVersion}/signed.pdf`;
        await savePrivateFile(storagePath, buffer, 'application/pdf');
      }

      const batch = adminDb.batch();
      batch.set(adminDb.collection('signatures').doc(sigId), signature);
      batch.update(adminDb.collection('candidateAgreements').doc(agrId), {
        status: 'SIGNED',
        signedPdfStoragePath: storagePath,
        signedDocumentHash: sha256,
        signatureId: sigId,
        signedAt: now,
      });
      await batch.commit();

      // Auto-complete DP06 (NDA) or DP07 (Internship Agreement)
      const targetDp =
        agr.agreementType === 'NDA' || agr.agreementType === 'CONFIDENTIALITY_AGREEMENT'
          ? 'DP06'
          : 'DP07';

      await completeTaskByProcessCode({
        candidateUid: uid,
        processCode: targetDp,
        evidenceRef: sigId,
        actorUid: uid,
        actorRole: 'STUDENT',
        requestId: req.requestId,
      }).catch(() => null);

      await recordAuditLog({
        eventType: 'AGREEMENT_SIGNED',
        actorUid: uid,
        actorRole: 'STUDENT',
        targetUid: uid,
        action: `Signed ${agr.title} (${agr.agreementReference})`,
        requestId: req.requestId,
        metadata: { agrId, sigId, sha256, method: body.signatureMethod },
      });

      sendSuccess(res, { status: 'SIGNED', signature }, 201);
    } catch (err) {
      next(err);
    }
  }
);

agreementRouter.get(
  '/student/agreements/:agrId/pdf',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const agrId = String(req.params.agrId);
      const snap = await adminDb.collection('candidateAgreements').doc(agrId).get();
      if (!snap.exists) throw Errors.notFound('Agreement not found');
      const agr = snap.data() as CandidateAgreementRecord;
      if (agr.candidateUid !== uid) throw Errors.forbidden();
      const { buffer, contentType } = await getSignedAgreementPdf(agr);
      res.setHeader('Content-Type', contentType);
      res.setHeader(
        'Content-Disposition',
        `inline; filename="${agr.agreementReference}-signed.pdf"`
      );
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  }
);
