import crypto from 'node:crypto';
import { Router } from 'express';
import {
  DEFAULT_ALLOWED_FILE_TYPES,
  DEFAULT_MAX_FILE_SIZE_BYTES,
  documentRequirementSchema,
  formatCandidateDisplayName,
  verifyDocumentSchema,
  type CandidateDocumentRecord,
  type CandidateRecord,
  type DocumentRequirementRecord,
  type DocumentVerificationRecord,
  type DocumentVersionRecord,
} from '@workdesk/shared';
import multer from 'multer';
import type { z } from 'zod';
import { adminDb } from '../config/firebase.js';
import { authenticate, requireRole, requireSetupComplete } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { recordAuditLog } from '../services/auditService.js';
import {
  createNotification,
  notifyAdmins,
  sendAdminEventEmailSafe,
  sendCandidateEventEmailSafe,
} from '../services/notificationService.js';
import {
  assertStorageConfigured,
  detectMimeTypeFromMagicBytes,
  readPrivateFile,
  sanitizeFileName,
  sanitizeJpegUploadBuffer,
  savePrivateFile,
  scanFileBuffer,
} from '../services/storageService.js';
import {
  assertStudentStepUnlockedIfAssigned,
  completeTaskByProcessCode,
} from '../services/workflowEngineService.js';
import { Errors } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export const documentRouter = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: DEFAULT_MAX_FILE_SIZE_BYTES }, // Strict 50 KB cap
});

const OBSOLETE_DEFAULT_TYPES = new Set([
  'RESUME_CV',
  'COLLEGE_ID_CARD',
  'ACADEMIC_MARKSHEET',
]);

const DEFAULT_REQUIREMENTS = [
  {
    documentType: 'PASSPORT_PHOTO',
    title: 'Passport-Size Photograph',
    description: 'Clear recent passport-size photograph on a plain background.',
    instructions:
      'Upload JPG or JPEG only (max 50 KB). Large JPG/JPEG images are automatically compressed before upload.',
    isMandatory: true,
    acceptedMimeTypes: ['image/jpeg'],
    maxFileSizeBytes: DEFAULT_MAX_FILE_SIZE_BYTES,
  },
  {
    documentType: 'IDENTITY_PROOF',
    title: 'Identity Proof (Masked Aadhaar / Accepted ID)',
    description:
      'Masked Aadhaar (last 4 digits visible only), College ID, Voter ID, Driving License, or Passport.',
    instructions:
      'Do not upload unmasked Aadhaar. Upload JPG or JPEG only (max 50 KB; auto-compressed). PDF uploads are temporarily disabled.',
    isMandatory: true,
    acceptedMimeTypes: ['image/jpeg'],
    maxFileSizeBytes: DEFAULT_MAX_FILE_SIZE_BYTES,
  },
];

function isAllowedScanStatus(status: CandidateDocumentRecord['scanStatus']): boolean {
  return status === 'CLEAN' || status === 'IMAGE_SANITIZED';
}

export async function ensureDefaultRequirements(actorUid = 'SYSTEM'): Promise<DocumentRequirementRecord[]> {
  const snap = await adminDb.collection('documentRequirements').get();
  const now = new Date().toISOString();

  if (!snap.empty) {
    const existing = snap.docs.map((d) => d.data() as DocumentRequirementRecord);
    const batch = adminDb.batch();
    let dirty = false;

    const kept: DocumentRequirementRecord[] = [];
    for (const req of existing) {
      if (OBSOLETE_DEFAULT_TYPES.has(req.documentType)) {
        // Remove obsolete requirement definitions only; historical candidate uploads & audit logs are preserved.
        batch.delete(adminDb.collection('documentRequirements').doc(req.id));
        dirty = true;
        continue;
      }

      const targetDef = DEFAULT_REQUIREMENTS.find((d) => d.documentType === req.documentType);
      if (
        targetDef &&
        (req.maxFileSizeBytes !== targetDef.maxFileSizeBytes ||
          req.isMandatory !== targetDef.isMandatory ||
          JSON.stringify(req.acceptedMimeTypes) !== JSON.stringify(targetDef.acceptedMimeTypes))
      ) {
        const updated: DocumentRequirementRecord = {
          ...req,
          title: targetDef.title,
          description: targetDef.description,
          instructions: targetDef.instructions,
          isMandatory: targetDef.isMandatory,
          acceptedMimeTypes: [...targetDef.acceptedMimeTypes],
          maxFileSizeBytes: targetDef.maxFileSizeBytes,
          updatedAt: now,
        };
        batch.set(adminDb.collection('documentRequirements').doc(req.id), updated);
        kept.push(updated);
        dirty = true;
      } else {
        kept.push(req);
      }
    }

    for (const def of DEFAULT_REQUIREMENTS) {
      if (!kept.some((r) => r.documentType === def.documentType)) {
        const id = crypto.randomUUID();
        const rec: DocumentRequirementRecord = {
          id,
          documentType: def.documentType,
          title: def.title,
          description: def.description,
          instructions: def.instructions,
          isMandatory: def.isMandatory,
          acceptedMimeTypes: [...def.acceptedMimeTypes],
          maxFileSizeBytes: def.maxFileSizeBytes,
          maxFiles: 1,
          requiresVerification: true,
          alternativeDocuments: [],
          requiresExpiryDate: false,
          scopeType: 'GLOBAL',
          scopeId: null,
          createdBy: actorUid,
          createdAt: now,
          updatedAt: now,
        };
        batch.set(adminDb.collection('documentRequirements').doc(id), rec);
        kept.push(rec);
        dirty = true;
      }
    }

    if (dirty) {
      await batch.commit();
    }
    return kept;
  }

  const batch = adminDb.batch();
  const created: DocumentRequirementRecord[] = [];
  for (const item of DEFAULT_REQUIREMENTS) {
    const id = crypto.randomUUID();
    const rec: DocumentRequirementRecord = {
      id,
      documentType: item.documentType,
      title: item.title,
      description: item.description,
      instructions: item.instructions,
      isMandatory: item.isMandatory,
      acceptedMimeTypes: [...item.acceptedMimeTypes],
      maxFileSizeBytes: item.maxFileSizeBytes,
      maxFiles: 1,
      requiresVerification: true,
      alternativeDocuments: [],
      requiresExpiryDate: false,
      scopeType: 'GLOBAL',
      scopeId: null,
      createdBy: actorUid,
      createdAt: now,
      updatedAt: now,
    };
    batch.set(adminDb.collection('documentRequirements').doc(id), rec);
    created.push(rec);
  }
  await batch.commit();
  return created;
}

function requirementAppliesToCandidate(
  req: DocumentRequirementRecord,
  candidate: CandidateRecord
): boolean {
  if (req.scopeType === 'GLOBAL') return true;
  if (req.scopeType === 'CANDIDATE') return req.scopeId === candidate.uid;
  if (req.scopeType === 'DEPARTMENT') return req.scopeId === candidate.departmentId;
  if (req.scopeType === 'BATCH') return req.scopeId === candidate.batchId;
  return true;
}

// ============================================================================
// ADMIN DOCUMENT REQUIREMENTS & VERIFICATION
// ============================================================================

documentRouter.get(
  '/admin/document-requirements',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const list = await ensureDefaultRequirements(req.auth!.uid);
      sendSuccess(res, list);
    } catch (err) {
      next(err);
    }
  }
);

documentRouter.post(
  '/admin/document-requirements',
  authenticate,
  requireRole('ADMIN'),
  validateBody(documentRequirementSchema),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof documentRequirementSchema>;
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      const rec: DocumentRequirementRecord = {
        id,
        ...body,
        createdBy: req.auth!.uid,
        createdAt: now,
        updatedAt: now,
      };
      await adminDb.collection('documentRequirements').doc(id).set(rec);
      sendSuccess(res, rec, 201);
    } catch (err) {
      next(err);
    }
  }
);

documentRouter.delete(
  '/admin/document-requirements/:id',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      await adminDb.collection('documentRequirements').doc(id).delete();
      sendSuccess(res, { deleted: true });
    } catch (err) {
      next(err);
    }
  }
);

// Admin Verification Queue
documentRouter.get(
  '/admin/documents/queue',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const statusFilter = String(req.query.status || '').trim();
      const [docsSnap, candsSnap] = await Promise.all([
        adminDb.collection('documents').get(),
        adminDb.collection('candidates').get(),
      ]);

      const candMap = new Map(
        candsSnap.docs.map((d) => [d.id, d.data() as CandidateRecord])
      );

      let docs = docsSnap.docs.map((d) => {
        const doc = d.data() as CandidateDocumentRecord;
        const cand = candMap.get(doc.candidateUid);
        return {
          ...doc,
          candidateName: cand ? formatCandidateDisplayName(cand) : 'Unknown',
          departmentName: cand?.administrativeInformation?.departmentName || '',
          batchName: cand?.administrativeInformation?.batchName || '',
        };
      });

      if (statusFilter) {
        docs = docs.filter((d) => d.status === statusFilter);
      }

      docs.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
      sendSuccess(res, docs);
    } catch (err) {
      next(err);
    }
  }
);

documentRouter.get(
  '/admin/documents/:docId',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const docId = String(req.params.docId);
      const [docSnap, versSnap, verifSnap] = await Promise.all([
        adminDb.collection('documents').doc(docId).get(),
        adminDb.collection('documentVersions').where('documentId', '==', docId).get(),
        adminDb.collection('documentVerifications').where('documentId', '==', docId).get(),
      ]);
      if (!docSnap.exists) throw Errors.notFound('Document not found');

      const doc = docSnap.data() as CandidateDocumentRecord;
      const candSnap = await adminDb.collection('candidates').doc(doc.candidateUid).get();

      sendSuccess(res, {
        document: doc,
        candidate: candSnap.exists ? candSnap.data() : null,
        versions: versSnap.docs
          .map((d) => d.data() as DocumentVersionRecord)
          .sort((a, b) => b.version - a.version),
        verifications: verifSnap.docs
          .map((d) => d.data() as DocumentVerificationRecord)
          .sort((a, b) => (a.verifiedAt < b.verifiedAt ? 1 : -1)),
      });
    } catch (err) {
      next(err);
    }
  }
);

documentRouter.get(
  '/admin/documents/:docId/download',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const docId = String(req.params.docId);
      const docSnap = await adminDb.collection('documents').doc(docId).get();
      if (!docSnap.exists) throw Errors.notFound('Document not found');
      const doc = docSnap.data() as CandidateDocumentRecord;
      if (!doc.latestStoragePath) throw Errors.notFound('No uploaded file found');

      if (!isAllowedScanStatus(doc.scanStatus)) {
        throw Errors.forbidden('Document is quarantined or failed security validation.');
      }

      const { buffer, contentType } = await readPrivateFile(doc.latestStoragePath);
      res.setHeader('Content-Type', contentType);
      res.setHeader(
        'Content-Disposition',
        `inline; filename="${doc.latestFileName || 'document'}"`
      );
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  }
);

documentRouter.post(
  '/admin/documents/:docId/verify',
  authenticate,
  requireRole('ADMIN'),
  validateBody(verifyDocumentSchema),
  async (req, res, next) => {
    try {
      const docId = String(req.params.docId);
      const { decision, remarks } = req.body as z.infer<typeof verifyDocumentSchema>;

      if (decision !== 'VERIFIED' && !remarks.trim()) {
        throw Errors.badRequest('A reason/remark is required when rejecting, requesting re-upload, or waiving.');
      }

      const docRef = adminDb.collection('documents').doc(docId);
      const docSnap = await docRef.get();
      if (!docSnap.exists) throw Errors.notFound('Document not found');
      const doc = docSnap.data() as CandidateDocumentRecord;

      if (decision === 'VERIFIED') {
        if (!doc.latestStoragePath) {
          throw Errors.badRequest('Cannot verify a document without an uploaded file. Use WAIVED if waiving this requirement.');
        }
        if (!isAllowedScanStatus(doc.scanStatus)) {
          throw Errors.forbidden('Document cannot be verified until security checks pass.');
        }
      }

      const now = new Date().toISOString();
      const verifId = crypto.randomUUID();
      const verifRecord: DocumentVerificationRecord = {
        id: verifId,
        candidateUid: doc.candidateUid,
        documentId: doc.id,
        documentVersionId: doc.latestVersionId || 'none',
        reviewerUid: req.auth!.uid,
        decision,
        remarks,
        previousStatus: doc.status,
        newStatus: decision,
        requestId: req.requestId,
        verifiedAt: now,
      };

      const batch = adminDb.batch();
      batch.set(adminDb.collection('documentVerifications').doc(verifId), verifRecord);
      batch.update(docRef, {
        status: decision,
        rejectionReason: decision === 'REJECTED' || decision === 'REUPLOAD_REQUIRED' ? remarks : '',
        adminRemarks: remarks,
        verifiedAt: decision === 'VERIFIED' || decision === 'WAIVED' ? now : null,
        verifiedBy: req.auth!.uid,
        updatedAt: now,
      });
      await batch.commit();

      // Notify candidate
      await createNotification({
        recipientUid: doc.candidateUid,
        type: 'GENERAL',
        title: `Document ${decision.replace(/_/g, ' ')}: ${doc.title}`,
        message:
          decision === 'VERIFIED'
            ? `Your ${doc.title} has been verified.`
            : decision === 'WAIVED'
            ? `Requirement ${doc.title} has been waived: ${remarks}`
            : `Action required on ${doc.title}: ${remarks}`,
        actionUrl: '/student/documents',
      });

      const auditEvent =
        decision === 'VERIFIED'
          ? 'DOCUMENT_VERIFIED'
          : decision === 'WAIVED'
          ? 'DOCUMENT_WAIVED'
          : decision === 'REUPLOAD_REQUIRED'
          ? 'DOCUMENT_REUPLOAD_REQUESTED'
          : 'DOCUMENT_REJECTED';

      await recordAuditLog({
        eventType: auditEvent,
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        targetUid: doc.candidateUid,
        action: `${decision} document ${doc.title}`,
        requestId: req.requestId,
        metadata: { docId, decision, remarks },
      });

      // Check if all mandatory documents for this candidate are VERIFIED or WAIVED
      const [reqs, candSnap, candDocsSnap] = await Promise.all([
        ensureDefaultRequirements(),
        adminDb.collection('candidates').doc(doc.candidateUid).get(),
        adminDb.collection('documents').where('candidateUid', '==', doc.candidateUid).get(),
      ]);

      const candidate = candSnap.data() as CandidateRecord;
      const applicableReqs = reqs.filter((r) => requirementAppliesToCandidate(r, candidate));
      const candDocsByReq = new Map(
        candDocsSnap.docs.map((d) => {
          const cd = d.data() as CandidateDocumentRecord;
          return [cd.requirementId, cd];
        })
      );

      const allMandatoryVerified = applicableReqs
        .filter((r) => r.isMandatory && r.requiresVerification)
        .every((r) => {
          const cd = candDocsByReq.get(r.id);
          return cd && (cd.status === 'VERIFIED' || cd.status === 'WAIVED');
        });

      if (allMandatoryVerified) {
        await completeTaskByProcessCode({
          candidateUid: doc.candidateUid,
          processCode: 'DP05',
          evidenceRef: verifId,
          actorUid: req.auth!.uid,
          actorRole: 'ADMIN',
          requestId: req.requestId,
        }).catch(() => null);

        await sendCandidateEventEmailSafe({
          candidateUid: doc.candidateUid,
          eventKey: 'DOCUMENT_VERIFICATION_COMPLETED',
        });
      } else if (decision === 'REJECTED' || decision === 'REUPLOAD_REQUIRED') {
        await sendCandidateEventEmailSafe({
          candidateUid: doc.candidateUid,
          eventKey: 'DOCUMENT_REJECTED',
          variables: {
            taskName: doc.title,
            rejectionReason: remarks,
          },
        });
      }

      const updated = await docRef.get();
      sendSuccess(res, updated.data());
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================================
// STUDENT DOCUMENT UPLOAD & RETRIEVAL (/api/v1/student/documents)
// ============================================================================

documentRouter.get(
  '/student/documents',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const [reqs, candSnap, docsSnap] = await Promise.all([
        ensureDefaultRequirements(),
        adminDb.collection('candidates').doc(uid).get(),
        adminDb.collection('documents').where('candidateUid', '==', uid).get(),
      ]);

      const candidate = candSnap.data() as CandidateRecord;
      const applicable = reqs.filter((r) => requirementAppliesToCandidate(r, candidate));
      const docsByReq = new Map(
        docsSnap.docs.map((d) => {
          const cd = d.data() as CandidateDocumentRecord;
          return [cd.requirementId, cd];
        })
      );

      const items = applicable.map((reqItem) => ({
        requirement: reqItem,
        document: docsByReq.get(reqItem.id) || null,
      }));

      sendSuccess(res, items);
    } catch (err) {
      next(err);
    }
  }
);

documentRouter.post(
  '/student/documents/:requirementId/upload',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  upload.single('file'),
  async (req, res, next) => {
    try {
      assertStorageConfigured();
      const uid = req.auth!.uid;
      await assertStudentStepUnlockedIfAssigned(uid, 'DP04');
      const requirementId = String(req.params.requirementId);

      const reqSnap = await adminDb.collection('documentRequirements').doc(requirementId).get();
      if (!reqSnap.exists) throw Errors.notFound('Document requirement not found');
      const requirement = reqSnap.data() as DocumentRequirementRecord;

      if (!req.file) throw Errors.badRequest('File is required');

      const maxBytes = requirement.maxFileSizeBytes || DEFAULT_MAX_FILE_SIZE_BYTES;
      if (req.file.size > maxBytes) {
        const limitLabel =
          maxBytes >= 1024 * 1024
            ? `${Math.round(maxBytes / (1024 * 1024))} MB`
            : `${Math.round(maxBytes / 1024)} KB`;
        throw Errors.badRequest(`File size exceeds maximum allowed (${limitLabel}).`);
      }

      // Validate actual magic bytes instead of trusting browser MIME/extension
      const detectedMime = detectMimeTypeFromMagicBytes(req.file.buffer);
      const allowed = requirement.acceptedMimeTypes?.length
        ? requirement.acceptedMimeTypes
        : [...DEFAULT_ALLOWED_FILE_TYPES];

      if (!detectedMime || !allowed.includes(detectedMime)) {
        throw Errors.badRequest(
          `Invalid file content. Allowed formats: ${allowed.join(', ')}`
        );
      }

      // Check existing document record
      const existingDocsSnap = await adminDb
        .collection('documents')
        .where('candidateUid', '==', uid)
        .get();
      const existingDoc = existingDocsSnap.docs
        .map((d) => d.data() as CandidateDocumentRecord)
        .find((d) => d.requirementId === requirementId);

      if (existingDoc && existingDoc.status === 'VERIFIED') {
        throw Errors.conflict('Verified documents cannot be overwritten by candidates.');
      }

      // Sanitize JPEG via full Sharp decode + metadata strip + re-encode,
      // or run fail-closed AV scan for any non-JPEG format.
      let finalBuffer: Buffer;
      let finalMime = detectedMime;
      let finalSha256: string;
      let finalScanStatus: CandidateDocumentRecord['scanStatus'];
      let sanitizedName = sanitizeFileName(req.file.originalname);

      try {
        if (detectedMime === 'image/jpeg') {
          const sanitizedImg = await sanitizeJpegUploadBuffer(req.file.buffer, maxBytes);
          finalBuffer = sanitizedImg.buffer;
          finalMime = 'image/jpeg';
          finalSha256 = sanitizedImg.sha256;
          finalScanStatus = sanitizedImg.scanStatus; // 'IMAGE_SANITIZED' or 'CLEAN'
          if (!/\.jpe?g$/i.test(sanitizedName)) {
            sanitizedName = `${sanitizedName.replace(/\.[^.]+$/, '') || 'document'}.jpg`;
          }
        } else {
          const scan = await scanFileBuffer(req.file.buffer);
          if (!scan.clean) {
            throw Errors.badRequest(`Security scan failed: ${scan.reason}`);
          }
          finalBuffer = req.file.buffer;
          finalSha256 = '';
          finalScanStatus = 'CLEAN';
        }
      } catch (secErr) {
        await recordAuditLog({
          eventType: 'DOCUMENT_SCAN_FAILED',
          actorUid: uid,
          actorRole: 'STUDENT',
          targetUid: uid,
          action: `Security validation failed for ${requirement.title}: ${
            secErr instanceof Error ? secErr.message : 'Rejected'
          }`,
          result: 'FAILURE',
          requestId: req.requestId,
        });
        throw secErr;
      }

      const candSnap = await adminDb.collection('candidates').doc(uid).get();
      const candidate = candSnap.data() as CandidateRecord;

      const now = new Date().toISOString();
      const docId = existingDoc?.id || crypto.randomUUID();
      const nextVersion = (existingDoc?.currentVersion || 0) + 1;
      const versionId = crypto.randomUUID();
      const storagePath = `candidates/${uid}/documents/${requirementId}/v${nextVersion}/${versionId}-${sanitizedName}`;

      // Store ONLY the sanitized/validated buffer, never the raw untrusted upload
      const { sha256 } = await savePrivateFile(storagePath, finalBuffer, finalMime);
      const recordedSha256 = finalSha256 || sha256;

      const versionRecord: DocumentVersionRecord = {
        id: versionId,
        documentId: docId,
        candidateUid: uid,
        requirementId,
        version: nextVersion,
        fileName: req.file.originalname,
        sanitizedFileName: sanitizedName,
        mimeType: finalMime,
        fileSizeBytes: finalBuffer.length,
        sha256: recordedSha256,
        storagePath,
        scanStatus: finalScanStatus,
        status: 'UPLOADED',
        uploadedAt: now,
      };

      const docRecord: CandidateDocumentRecord = {
        id: docId,
        candidateUid: uid,
        candidateId: candidate.candidateId,
        requirementId,
        documentType: requirement.documentType,
        title: requirement.title,
        isMandatory: requirement.isMandatory,
        status: 'UPLOADED',
        currentVersion: nextVersion,
        latestVersionId: versionId,
        latestFileName: sanitizedName,
        latestMimeType: finalMime,
        latestFileSizeBytes: finalBuffer.length,
        latestSha256: recordedSha256,
        latestStoragePath: storagePath,
        scanStatus: finalScanStatus,
        rejectionReason: '',
        adminRemarks: existingDoc?.adminRemarks || '',
        expiryDate: (req.body as { expiryDate?: string })?.expiryDate || null,
        uploadedAt: now,
        verifiedAt: null,
        verifiedBy: null,
        createdAt: existingDoc?.createdAt || now,
        updatedAt: now,
      };

      const batch = adminDb.batch();
      batch.set(adminDb.collection('documents').doc(docId), docRecord);
      batch.set(adminDb.collection('documentVersions').doc(versionId), versionRecord);
      await batch.commit();

      await recordAuditLog({
        eventType: 'DOCUMENT_UPLOADED',
        actorUid: uid,
        actorRole: 'STUDENT',
        targetUid: uid,
        action: `Uploaded ${requirement.title} (v${nextVersion})`,
        requestId: req.requestId,
        metadata: {
          docId,
          versionId,
          sha256: recordedSha256,
          mimeType: finalMime,
          scanStatus: finalScanStatus,
        },
      });

      sendSuccess(res, docRecord, 201);
    } catch (err) {
      next(err);
    }
  }
);

documentRouter.get(
  '/student/documents/:docId/download',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const docId = String(req.params.docId);
      const docSnap = await adminDb.collection('documents').doc(docId).get();
      if (!docSnap.exists) throw Errors.notFound('Document not found');

      const doc = docSnap.data() as CandidateDocumentRecord;
      if (doc.candidateUid !== uid) {
        throw Errors.forbidden('You can only download your own documents.');
      }
      if (!isAllowedScanStatus(doc.scanStatus)) {
        throw Errors.forbidden('Document is quarantined or failed security validation.');
      }
      if (!doc.latestStoragePath) throw Errors.notFound('No uploaded file found');

      const { buffer, contentType } = await readPrivateFile(doc.latestStoragePath);
      res.setHeader('Content-Type', contentType);
      res.setHeader(
        'Content-Disposition',
        `inline; filename="${doc.latestFileName || 'document'}"`
      );
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  }
);

// Submit DP04 after all mandatory documents are uploaded
documentRouter.post(
  '/student/documents/submit-dp04',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      await assertStudentStepUnlockedIfAssigned(uid, 'DP04');
      const [reqs, candSnap, docsSnap] = await Promise.all([
        ensureDefaultRequirements(),
        adminDb.collection('candidates').doc(uid).get(),
        adminDb.collection('documents').where('candidateUid', '==', uid).get(),
      ]);

      const candidate = candSnap.data() as CandidateRecord;
      const applicable = reqs.filter((r) => requirementAppliesToCandidate(r, candidate));
      const docsByReq = new Map(
        docsSnap.docs.map((d) => {
          const cd = d.data() as CandidateDocumentRecord;
          return [cd.requirementId, cd];
        })
      );

      const missing = applicable
        .filter((r) => r.isMandatory)
        .filter((r) => {
          const cd = docsByReq.get(r.id);
          return !cd || ['NOT_UPLOADED', 'SCAN_FAILED', 'REJECTED', 'REUPLOAD_REQUIRED'].includes(cd.status);
        });

      if (missing.length > 0) {
        throw Errors.badRequest(
          `Upload all mandatory documents before submitting: ${missing.map((m) => m.title).join(', ')}`
        );
      }

      const task = await completeTaskByProcessCode({
        candidateUid: uid,
        processCode: 'DP04',
        evidenceRef: `docs_submitted_${Date.now()}`,
        actorUid: uid,
        actorRole: 'STUDENT',
        requestId: req.requestId,
      });

      const candName = formatCandidateDisplayName(candidate);
      await Promise.all([
        notifyAdmins({
          type: 'GENERAL',
          title: 'Documents Submitted for Verification',
          message: `${candName} (${candidate.candidateId}) submitted mandatory documents (DP04) for HR verification.`,
          actionUrl: '/admin/documents',
        }),
        sendCandidateEventEmailSafe({
          candidateUid: uid,
          eventKey: 'DOCUMENT_UPLOAD_CONFIRMATION',
        }),
        sendAdminEventEmailSafe({
          eventKey: 'ADMIN_DOCUMENTS_SUBMITTED',
          candidateUid: uid,
          subject: `Documents Submitted for Verification: ${candName} (${candidate.candidateId})`,
          html: `<p>${candName} (${candidate.candidateId}) has submitted all mandatory documents (DP04) and is awaiting HR verification (DP05).</p>`,
          text: `${candName} (${candidate.candidateId}) has submitted all mandatory documents (DP04) and is awaiting HR verification (DP05).`,
        }),
      ]);

      sendSuccess(res, { submitted: true, task });
    } catch (err) {
      next(err);
    }
  }
);
