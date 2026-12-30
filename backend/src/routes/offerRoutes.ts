import crypto from 'node:crypto';
import { Router } from 'express';
import {
  createOfferSchema,
  formatCandidateDisplayName,
  respondOfferSchema,
  type CandidateRecord,
  type OfferAcceptanceRecord,
  type OfferLetterData,
  type UserRecord,
} from '@workdesk/shared';
import multer from 'multer';
import { z } from 'zod';
import { isStorageConfigured } from '../config/env.js';
import { adminDb } from '../config/firebase.js';
import { authenticate, requireRole, requireSetupComplete } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { recordAuditLog } from '../services/auditService.js';
import { getCompanySettings } from '../services/companySettingsService.js';
import {
  createNotification,
  notifyAdmins,
  sendAdminEventEmailSafe,
  sendCandidateEventEmailSafe,
} from '../services/notificationService.js';
import { autoAssignStandardOnboardingForCandidate } from '../services/onboardingSetupService.js';
import {
  generateOfferAcceptancePdfBuffer,
  generateOfferPdfBuffer,
  OFFER_PDF_TEMPLATE_VERSION,
} from '../services/pdfService.js';
import {
  assertStorageConfigured,
  buildUniqueOfferPdfPath,
  deletePrivateFile,
  detectMimeTypeFromMagicBytes,
  readPrivateFile,
  savePrivateFile,
} from '../services/storageService.js';
import { completeTaskByProcessCode } from '../services/workflowEngineService.js';
import { Errors } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export const offerRouter = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

// ============================================================================
// ADMIN OFFER LETTER ROUTES (/api/v1/admin/offer-letters)
// ============================================================================

offerRouter.get(
  '/admin/offer-letters',
  authenticate,
  requireRole('ADMIN'),
  async (_req, res, next) => {
    try {
      const snap = await adminDb
        .collection('offerLetters')
        .orderBy('createdAt', 'desc')
        .get();
      sendSuccess(res, snap.docs.map((d) => d.data()));
    } catch (err) {
      next(err);
    }
  }
);

function evaluateCandidateOfferEligibility(
  user: UserRecord | undefined,
  candidate: CandidateRecord,
  candidateOffers: OfferLetterData[]
): { eligible: boolean; reason?: string } {
  if (!user || user.accountStatus !== 'ACTIVE') {
    return { eligible: false, reason: 'Candidate account is not active.' };
  }
  if (!user.profileCompleted || candidate.profileStatus !== 'COMPLETED') {
    return {
      eligible: false,
      reason: 'Mandatory student profile must be completed and submitted before creating an offer.',
    };
  }
  if (['DECLINED', 'WITHDRAWN', 'COMPLETED'].includes(candidate.onboardingStatus)) {
    return {
      eligible: false,
      reason: `Candidate onboarding status is ${candidate.onboardingStatus} and is not eligible for a new offer.`,
    };
  }
  const activeOffer = candidateOffers.find((o) =>
    ['DRAFT', 'ISSUED', 'VIEWED', 'ACCEPTED'].includes(o.status)
  );
  if (activeOffer) {
    return {
      eligible: false,
      reason: `Candidate already has an active offer letter (${activeOffer.offerReferenceNumber}, ${activeOffer.status}).`,
    };
  }
  return { eligible: true };
}

offerRouter.get(
  '/admin/offer-letters/eligible-candidates',
  authenticate,
  requireRole('ADMIN'),
  async (_req, res, next) => {
    try {
      const [usersSnap, candsSnap, offersSnap] = await Promise.all([
        adminDb.collection('users').where('role', '==', 'STUDENT').get(),
        adminDb.collection('candidates').get(),
        adminDb.collection('offerLetters').get(),
      ]);

      const usersByUid = new Map(usersSnap.docs.map((d) => [d.id, d.data() as UserRecord]));
      const offersByUid = new Map<string, OfferLetterData[]>();
      for (const doc of offersSnap.docs) {
        const o = doc.data() as OfferLetterData;
        const list = offersByUid.get(o.candidateUid) || [];
        list.push(o);
        offersByUid.set(o.candidateUid, list);
      }

      const eligible = candsSnap.docs
        .map((d) => d.data() as CandidateRecord)
        .filter((cand) => {
          const user = usersByUid.get(cand.uid);
          const candOffers = offersByUid.get(cand.uid) || [];
          return evaluateCandidateOfferEligibility(user, cand, candOffers).eligible;
        })
        .map((cand) => {
          const user = usersByUid.get(cand.uid);
          return {
            uid: cand.uid,
            candidateId: cand.candidateId,
            displayName: formatCandidateDisplayName(cand),
            email: user?.email || cand.personalInformation?.registeredEmail || '',
            departmentName: cand.administrativeInformation?.departmentName || '',
            batchName: cand.administrativeInformation?.batchName || '',
          };
        })
        .sort((a, b) => a.candidateId.localeCompare(b.candidateId));

      sendSuccess(res, { count: eligible.length, candidates: eligible });
    } catch (err) {
      next(err);
    }
  }
);

offerRouter.post(
  '/admin/offer-letters/deduplicate',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const snap = await adminDb.collection('offerLetters').get();
      const all = snap.docs.map((d) => d.data() as OfferLetterData);

      const byCandidate = new Map<string, OfferLetterData[]>();
      for (const o of all) {
        if (!['DRAFT', 'ISSUED', 'VIEWED', 'ACCEPTED'].includes(o.status)) continue;
        const list = byCandidate.get(o.candidateUid) || [];
        list.push(o);
        byCandidate.set(o.candidateUid, list);
      }

      const priority: Record<string, number> = { ACCEPTED: 4, VIEWED: 3, ISSUED: 2, DRAFT: 1 };
      const batch = adminDb.batch();
      let deletedDrafts = 0;
      let revokedDuplicates = 0;
      const now = new Date().toISOString();

      for (const list of byCandidate.values()) {
        if (list.length <= 1) continue;
        list.sort((a, b) => {
          const pDiff = (priority[b.status] || 0) - (priority[a.status] || 0);
          if (pDiff !== 0) return pDiff;
          return a.createdAt < b.createdAt ? 1 : -1;
        });
        const [, ...duplicates] = list;
        for (const dup of duplicates) {
          if (dup.status === 'ACCEPTED') continue;
          const ref = adminDb.collection('offerLetters').doc(dup.id);
          if (dup.status === 'DRAFT') {
            batch.delete(ref);
            deletedDrafts += 1;
          } else {
            batch.update(ref, { status: 'REVOKED', updatedAt: now });
            revokedDuplicates += 1;
          }
        }
      }

      if (deletedDrafts > 0 || revokedDuplicates > 0) {
        await batch.commit();
        await recordAuditLog({
          eventType: 'OFFER_REVOKED',
          actorUid: req.auth!.uid,
          actorRole: 'ADMIN',
          action: `Cleaned up duplicate offers (${deletedDrafts} drafts deleted, ${revokedDuplicates} duplicates revoked)`,
          requestId: req.requestId,
        });
      }

      sendSuccess(res, { deletedDrafts, revokedDuplicates });
    } catch (err) {
      next(err);
    }
  }
);

offerRouter.post(
  '/admin/offer-letters',
  authenticate,
  requireRole('ADMIN'),
  validateBody(createOfferSchema),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof createOfferSchema>;
      const [userSnap, candSnap, existingOffersSnap, company] = await Promise.all([
        adminDb.collection('users').doc(body.candidateUid).get(),
        adminDb.collection('candidates').doc(body.candidateUid).get(),
        adminDb.collection('offerLetters').where('candidateUid', '==', body.candidateUid).get(),
        getCompanySettings(),
      ]);

      if (!userSnap.exists || !candSnap.exists) {
        throw Errors.notFound('Candidate not found');
      }

      const user = userSnap.data() as UserRecord;
      const candidate = candSnap.data() as CandidateRecord;
      const existingOffers = existingOffersSnap.docs.map((d) => d.data() as OfferLetterData);

      const eligibility = evaluateCandidateOfferEligibility(user, candidate, existingOffers);
      if (!eligibility.eligible) {
        const isDuplicate = eligibility.reason?.includes('already has an active offer');
        throw isDuplicate
          ? Errors.conflict(
              `${eligibility.reason} Issue, revise, or revoke the existing offer instead of creating duplicates.`
            )
          : Errors.badRequest(eligibility.reason || 'Candidate is not eligible for an offer letter.');
      }

      const now = new Date().toISOString();
      const id = crypto.randomUUID();
      const refNum = `HB-OFR-${new Date().getUTCFullYear()}-${String(Date.now()).slice(-6)}`;

      const offer: OfferLetterData = {
        id,
        offerReferenceNumber: refNum,
        candidateUid: candidate.uid,
        candidateId: candidate.candidateId,
        candidateFullName: formatCandidateDisplayName(candidate),
        candidateEmail: user.email,
        designation: body.designation,
        departmentName:
          body.departmentName || candidate.administrativeInformation?.departmentName || '',
        batchName: body.batchName || candidate.administrativeInformation?.batchName || '',
        internshipType: body.internshipType,
        internshipMode: body.internshipMode,
        reportingManager:
          body.reportingManager || candidate.administrativeInformation?.reportingManager || '',
        internshipStartDate: body.internshipStartDate,
        internshipEndDate: body.internshipEndDate,
        duration: body.duration,
        workingHours: body.workingHours,
        stipendType: body.stipendType,
        stipendAmount: body.stipendAmount ?? null,
        issueDate: now.slice(0, 10),
        expiryDate: body.expiryDate,
        joiningInstructions: body.joiningInstructions,
        specialConditions: body.specialConditions,
        authorizedSignatoryName: body.authorizedSignatoryName,
        authorizedSignatoryDesignation: body.authorizedSignatoryDesignation,
        companyLegalName: company.companyLegalName,
        companyAddress: company.registeredOfficeAddress,
        companyLogoUrl: company.logoUrl || '',
        status: 'DRAFT',
        currentVersion: 1,
        storagePath: null,
        documentSha256: null,
        pdfTemplateVersion: OFFER_PDF_TEMPLATE_VERSION,
        approvedByAdminUid: body.approveBeforeIssue ? req.auth!.uid : null,
        approvedAt: body.approveBeforeIssue ? now : null,
        viewedAt: null,
        respondedAt: null,
        createdBy: req.auth!.uid,
        createdAt: now,
        updatedAt: now,
      };

      const { buffer, sha256 } = await generateOfferPdfBuffer(offer);
      if (isStorageConfigured()) {
        const storagePath = buildUniqueOfferPdfPath(candidate.uid, id, 1);
        await savePrivateFile(storagePath, buffer, 'application/pdf');
        offer.storagePath = storagePath;
      } else {
        offer.storagePath = null;
      }
      offer.documentSha256 = sha256;

      // Atomic transaction lock to prevent concurrent duplicate offer creation
      const offerRef = adminDb.collection('offerLetters').doc(id);
      const lockRef = adminDb.collection('offerLocks').doc(candidate.uid);
      try {
        await adminDb.runTransaction(async (tx) => {
          const lockSnap = await tx.get(lockRef);
          if (lockSnap.exists) {
            const lockData = lockSnap.data() as { active?: boolean; offerId?: string };
            if (lockData.active && lockData.offerId) {
              const lockedOfferSnap = await tx.get(
                adminDb.collection('offerLetters').doc(lockData.offerId)
              );
              const lockedOffer = lockedOfferSnap.data() as OfferLetterData | undefined;
              if (
                lockedOffer &&
                ['DRAFT', 'ISSUED', 'VIEWED', 'ACCEPTED'].includes(lockedOffer.status)
              ) {
                throw Errors.conflict(
                  `Candidate already has an active offer letter (${lockedOffer.offerReferenceNumber}, ${lockedOffer.status}).`
                );
              }
            }
          }
          tx.set(lockRef, {
            active: true,
            offerId: id,
            status: 'DRAFT',
            updatedAt: now,
          });
          tx.set(offerRef, offer);
        });
      } catch (txErr) {
        if (offer.storagePath) {
          await deletePrivateFile(offer.storagePath).catch(() => {});
        }
        throw txErr;
      }

      await recordAuditLog({
        eventType: 'OFFER_CREATED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        targetUid: candidate.uid,
        action: `Created offer letter draft ${refNum}`,
        requestId: req.requestId,
        metadata: { offerId: id, refNum, sha256 },
      });

      sendSuccess(res, offer, 201);
    } catch (err) {
      next(err);
    }
  }
);

offerRouter.post(
  '/admin/offer-letters/:id/upload-pdf',
  authenticate,
  requireRole('ADMIN'),
  upload.single('file'),
  async (req, res, next) => {
    try {
      assertStorageConfigured();
      const id = String(req.params.id);
      const ref = adminDb.collection('offerLetters').doc(id);
      const snap = await ref.get();
      if (!snap.exists) throw Errors.notFound('Offer letter not found');
      const offer = snap.data() as OfferLetterData;

      if (offer.status === 'ACCEPTED') {
        throw Errors.conflict('Accepted offer versions are immutable. Issue a revised offer instead.');
      }

      if (!req.file) throw Errors.badRequest('PDF file is required');
      const detected = detectMimeTypeFromMagicBytes(req.file.buffer);
      if (detected !== 'application/pdf') {
        throw Errors.badRequest('Uploaded file must be a valid PDF document.');
      }

      const storagePath = buildUniqueOfferPdfPath(
        offer.candidateUid,
        id,
        offer.currentVersion,
        'custom-offer'
      );
      const { sha256 } = await savePrivateFile(storagePath, req.file.buffer, 'application/pdf');
      const now = new Date().toISOString();

      await ref.update({
        storagePath,
        documentSha256: sha256,
        updatedAt: now,
      });

      const updated = await ref.get();
      sendSuccess(res, updated.data());
    } catch (err) {
      next(err);
    }
  }
);

offerRouter.post(
  '/admin/offer-letters/:id/issue',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const ref = adminDb.collection('offerLetters').doc(id);
      const snap = await ref.get();
      if (!snap.exists) throw Errors.notFound('Offer letter not found');
      const offer = snap.data() as OfferLetterData;

      if (offer.status !== 'DRAFT') {
        throw Errors.badRequest(`Cannot issue offer from status ${offer.status}.`);
      }

      const [userSnap, candSnap] = await Promise.all([
        adminDb.collection('users').doc(offer.candidateUid).get(),
        adminDb.collection('candidates').doc(offer.candidateUid).get(),
      ]);
      const user = userSnap.data() as UserRecord | undefined;
      const candidate = candSnap.data() as CandidateRecord | undefined;
      if (!user || user.accountStatus !== 'ACTIVE' || !user.profileCompleted || !candidate || candidate.profileStatus !== 'COMPLETED') {
        throw Errors.badRequest(
          'Cannot issue offer letter: candidate account must be active and mandatory student profile must be completed.'
        );
      }

      const autoAssignment = await autoAssignStandardOnboardingForCandidate({
        candidateUid: offer.candidateUid,
        actorUid: req.auth!.uid,
        requestId: req.requestId,
      });

      const now = new Date().toISOString();
      await ref.update({
        status: 'ISSUED',
        issueDate: now.slice(0, 10),
        approvedByAdminUid: offer.approvedByAdminUid || req.auth!.uid,
        approvedAt: offer.approvedAt || now,
        updatedAt: now,
      });

      await Promise.all([
        createNotification({
          recipientUid: offer.candidateUid,
          type: 'GENERAL',
          title: 'Offer Letter Issued',
          message: `Your offer letter (${offer.offerReferenceNumber}) for ${offer.designation} has been issued. Your onboarding workflow is ready—please review and respond.`,
          actionUrl: '/student/offer-letter',
        }),
        sendCandidateEventEmailSafe({
          candidateUid: offer.candidateUid,
          eventKey: 'OFFER_LETTER_ISSUED',
          actionUrl: '/student/offer-letter',
          actionLabel: 'View & Accept Offer Letter',
          idempotencyKey: `offer_issue:${offer.id}:v${offer.currentVersion}`,
          metaRows: [
            { label: 'Designation', value: offer.designation },
            { label: 'Joining Date', value: offer.internshipStartDate },
            { label: 'Offer Reference', value: offer.offerReferenceNumber },
          ],
          variables: {
            designation: offer.designation,
          },
        }),
      ]);

      await recordAuditLog({
        eventType: 'OFFER_ISSUED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        targetUid: offer.candidateUid,
        action: `Issued offer letter ${offer.offerReferenceNumber} v${offer.currentVersion}`,
        requestId: req.requestId,
        metadata: { offerId: id, version: offer.currentVersion, autoAssignment },
      });

      const updated = await ref.get();
      sendSuccess(res, updated.data());
    } catch (err) {
      next(err);
    }
  }
);

const reviseOfferSchema = createOfferSchema.partial().extend({
  revisionReason: z.string().trim().min(5, 'Revision reason is required (minimum 5 characters).').max(1000),
});

offerRouter.post(
  '/admin/offer-letters/:id/revise',
  authenticate,
  requireRole('ADMIN'),
  validateBody(reviseOfferSchema),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const ref = adminDb.collection('offerLetters').doc(id);
      const snap = await ref.get();
      if (!snap.exists) throw Errors.notFound('Offer letter not found');
      const existing = snap.data() as OfferLetterData;
      const body = req.body as z.infer<typeof reviseOfferSchema>;
      const { revisionReason, ...offerUpdates } = body;

      const now = new Date().toISOString();
      const nextVersion = existing.currentVersion + 1;

      const revised: OfferLetterData = {
        ...existing,
        ...(offerUpdates as Partial<OfferLetterData>),
        currentVersion: nextVersion,
        status: 'ISSUED',
        pdfTemplateVersion: OFFER_PDF_TEMPLATE_VERSION,
        issueDate: now.slice(0, 10),
        respondedAt: null,
        updatedAt: now,
      };

      const { buffer, sha256 } = await generateOfferPdfBuffer(revised);
      if (isStorageConfigured()) {
        const storagePath = buildUniqueOfferPdfPath(existing.candidateUid, id, nextVersion);
        await savePrivateFile(storagePath, buffer, 'application/pdf');
        revised.storagePath = storagePath;
      } else {
        revised.storagePath = null;
      }
      revised.documentSha256 = sha256;

      // Atomically archive previous version snapshot + save revised offer only after storage upload succeeds
      const versionRef = adminDb
        .collection('offerVersions')
        .doc(`${id}_v${existing.currentVersion}`);
      const batch = adminDb.batch();
      batch.set(versionRef, {
        id: `${id}_v${existing.currentVersion}`,
        offerId: id,
        version: existing.currentVersion,
        snapshot: existing,
        archivedAt: now,
        archivedBy: req.auth!.uid,
        revisionReason,
      });
      batch.set(ref, revised);
      await batch.commit();

      await Promise.all([
        createNotification({
          recipientUid: existing.candidateUid,
          type: 'GENERAL',
          title: 'Revised Offer Letter Issued',
          message: `A revised offer letter (${revised.offerReferenceNumber} v${nextVersion}) has been issued. Fresh acceptance is required.`,
          actionUrl: '/student/offer-letter',
        }),
        sendCandidateEventEmailSafe({
          candidateUid: existing.candidateUid,
          eventKey: 'OFFER_LETTER_ISSUED',
          actionUrl: '/student/offer-letter',
          actionLabel: 'View & Accept Revised Offer',
          idempotencyKey: `offer_revise:${revised.id}:v${nextVersion}`,
          metaRows: [
            { label: 'Designation', value: revised.designation },
            { label: 'Joining Date', value: revised.internshipStartDate },
            { label: 'Revised Version', value: `${revised.offerReferenceNumber} (v${nextVersion})` },
          ],
          variables: {
            designation: revised.designation,
          },
        }),
      ]);

      await recordAuditLog({
        eventType: 'OFFER_REVISED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        targetUid: existing.candidateUid,
        action: `Issued revised offer ${revised.offerReferenceNumber} v${nextVersion}: ${revisionReason}`,
        requestId: req.requestId,
        metadata: { offerId: id, version: nextVersion, revisionReason },
      });

      sendSuccess(res, revised);
    } catch (err) {
      next(err);
    }
  }
);

offerRouter.post(
  '/admin/offer-letters/:id/revoke',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const ref = adminDb.collection('offerLetters').doc(id);
      const snap = await ref.get();
      if (!snap.exists) throw Errors.notFound('Offer letter not found');
      const offer = snap.data() as OfferLetterData;

      const now = new Date().toISOString();
      await ref.update({ status: 'REVOKED', updatedAt: now });

      await Promise.all([
        createNotification({
          recipientUid: offer.candidateUid,
          type: 'GENERAL',
          title: 'Offer Letter Revoked',
          message: `Your offer letter (${offer.offerReferenceNumber}) has been revoked by HR. Please contact support if you have questions.`,
          actionUrl: '/student/offer-letter',
        }),
        sendCandidateEventEmailSafe({
          candidateUid: offer.candidateUid,
          eventKey: 'PENDING_TASK_REMINDER',
          actionUrl: '/student/offer-letter',
          actionLabel: 'View Offer Status',
          idempotencyKey: `offer_revoked:${id}:${now.slice(0, 10)}`,
          variables: {
            taskName: `Offer Letter Revoked (${offer.offerReferenceNumber})`,
          },
          metaRows: [
            { label: 'Offer Reference', value: offer.offerReferenceNumber },
            { label: 'Status', value: 'REVOKED' },
          ],
        }),
      ]);

      await recordAuditLog({
        eventType: 'OFFER_REVOKED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        targetUid: offer.candidateUid,
        action: `Revoked offer letter ${offer.offerReferenceNumber}`,
        requestId: req.requestId,
      });

      sendSuccess(res, { status: 'REVOKED' });
    } catch (err) {
      next(err);
    }
  }
);

const extendExpirySchema = z.object({ expiryDate: z.string().trim().min(1) });

offerRouter.post(
  '/admin/offer-letters/:id/extend-expiry',
  authenticate,
  requireRole('ADMIN'),
  validateBody(extendExpirySchema),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const { expiryDate } = req.body as z.infer<typeof extendExpirySchema>;
      const ref = adminDb.collection('offerLetters').doc(id);
      const snap = await ref.get();
      if (!snap.exists) throw Errors.notFound('Offer letter not found');

      const offer = snap.data() as OfferLetterData;
      const now = new Date().toISOString();
      const nextStatus = offer.status === 'EXPIRED' ? 'ISSUED' : offer.status;
      await ref.update({ expiryDate, status: nextStatus, updatedAt: now });

      const updated = await ref.get();
      sendSuccess(res, updated.data());
    } catch (err) {
      next(err);
    }
  }
);

offerRouter.post(
  '/admin/offer-letters/:id/regenerate-pdf',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const ref = adminDb.collection('offerLetters').doc(id);
      const snap = await ref.get();
      if (!snap.exists) throw Errors.notFound('Offer letter not found');

      const existing = snap.data() as OfferLetterData;
      if (existing.status === 'ACCEPTED') {
        throw Errors.conflict('Accepted offer letters are immutable and cannot be regenerated.');
      }
      if (existing.status === 'REVOKED' || existing.status === 'DECLINED') {
        throw Errors.conflict(
          `Offer letter with status ${existing.status} cannot be regenerated.`
        );
      }

      const now = new Date().toISOString();
      const updatedOffer: OfferLetterData = {
        ...existing,
        pdfTemplateVersion: OFFER_PDF_TEMPLATE_VERSION,
        updatedAt: now,
      };

      const { buffer, sha256 } = await generateOfferPdfBuffer(updatedOffer);
      if (isStorageConfigured()) {
        const storagePath = buildUniqueOfferPdfPath(
          existing.candidateUid,
          id,
          existing.currentVersion
        );
        await savePrivateFile(storagePath, buffer, 'application/pdf');
        updatedOffer.storagePath = storagePath;
      } else {
        updatedOffer.storagePath = null;
      }
      updatedOffer.documentSha256 = sha256;

      await ref.update({
        storagePath: updatedOffer.storagePath,
        documentSha256: updatedOffer.documentSha256,
        pdfTemplateVersion: OFFER_PDF_TEMPLATE_VERSION,
        updatedAt: now,
      });

      await recordAuditLog({
        eventType: 'OFFER_PDF_REGENERATED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        targetUid: existing.candidateUid,
        action: `Regenerated PDF for offer ${existing.offerReferenceNumber} v${existing.currentVersion} (${OFFER_PDF_TEMPLATE_VERSION})`,
        requestId: req.requestId,
        metadata: {
          offerId: id,
          version: existing.currentVersion,
          pdfTemplateVersion: OFFER_PDF_TEMPLATE_VERSION,
        },
      });

      const updatedSnap = await ref.get();
      sendSuccess(res, updatedSnap.data());
    } catch (err) {
      next(err);
    }
  }
);

offerRouter.get(
  '/admin/offer-letters/:id/pdf',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const snap = await adminDb.collection('offerLetters').doc(id).get();
      if (!snap.exists) throw Errors.notFound('Offer letter not found');
      const offer = snap.data() as OfferLetterData;
      let pdfResult: { buffer: Buffer; contentType: string } | null = null;
      if (offer.storagePath && isStorageConfigured()) {
        try {
          pdfResult = await readPrivateFile(offer.storagePath);
        } catch (err) {
          console.warn('[OFFER_PDF_STORAGE_FALLBACK_ADMIN]', {
            offerId: offer.id,
            storagePath: offer.storagePath,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
      const { buffer, contentType } = pdfResult || {
        buffer: (await generateOfferPdfBuffer(offer)).buffer,
        contentType: 'application/pdf',
      };

      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.setHeader(
        'Content-Disposition',
        `inline; filename="${offer.offerReferenceNumber}-v${offer.currentVersion}.pdf"`
      );
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================================
// STUDENT OFFER LETTER ROUTES (/api/v1/student/offer-letter)
// ============================================================================

offerRouter.get(
  '/student/offer-letter',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const snap = await adminDb
        .collection('offerLetters')
        .where('candidateUid', '==', uid)
        .get();

      const offers = snap.docs
        .map((d) => d.data() as OfferLetterData)
        .filter((o) => o.status !== 'DRAFT')
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));

      const currentOffer = offers[0] || null;
      if (currentOffer && currentOffer.status === 'ISSUED') {
        const now = new Date().toISOString();
        await adminDb.collection('offerLetters').doc(currentOffer.id).update({
          status: 'VIEWED',
          viewedAt: currentOffer.viewedAt || now,
          updatedAt: now,
        });
        currentOffer.status = 'VIEWED';
      }

      const accSnap = await adminDb
        .collection('offerAcceptances')
        .where('candidateUid', '==', uid)
        .get();

      sendSuccess(res, {
        offer: currentOffer,
        history: offers,
        acceptances: accSnap.docs.map((d) => d.data()),
      });
    } catch (err) {
      next(err);
    }
  }
);

offerRouter.get(
  '/student/offer-letter/pdf',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const snap = await adminDb
        .collection('offerLetters')
        .where('candidateUid', '==', uid)
        .get();

      const offers = snap.docs
        .map((d) => d.data() as OfferLetterData)
        .filter((o) => o.status !== 'DRAFT')
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));

      const offer = offers[0];
      if (!offer) throw Errors.notFound('Offer letter not found');

      let pdfResult: { buffer: Buffer; contentType: string } | null = null;
      if (offer.storagePath && isStorageConfigured()) {
        try {
          pdfResult = await readPrivateFile(offer.storagePath);
        } catch (err) {
          console.warn('[OFFER_PDF_STORAGE_FALLBACK_ADMIN]', {
            offerId: offer.id,
            storagePath: offer.storagePath,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
      const { buffer, contentType } = pdfResult || {
        buffer: (await generateOfferPdfBuffer(offer)).buffer,
        contentType: 'application/pdf',
      };

      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.setHeader(
        'Content-Disposition',
        `inline; filename="${offer.offerReferenceNumber}.pdf"`
      );
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  }
);

offerRouter.post(
  '/student/offer-letter/:id/respond',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  validateBody(respondOfferSchema),
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const offerId = String(req.params.id);
      const body = req.body as z.infer<typeof respondOfferSchema>;

      const offerRef = adminDb.collection('offerLetters').doc(offerId);
      const offerSnap = await offerRef.get();
      if (!offerSnap.exists) throw Errors.notFound('Offer letter not found');

      const offer = offerSnap.data() as OfferLetterData;
      if (offer.candidateUid !== uid) throw Errors.forbidden();

      if (offer.status === 'REVOKED') {
        throw Errors.badRequest('This offer letter has been revoked and can no longer be accepted.');
      }
      if (offer.status === 'ACCEPTED') {
        throw Errors.conflict('This offer letter has already been accepted.');
      }
      if (offer.status === 'DECLINED') {
        throw Errors.conflict('This offer letter has already been declined.');
      }
      if (offer.status === 'EXPIRED' || offer.expiryDate < new Date().toISOString().slice(0, 10)) {
        await offerRef.update({ status: 'EXPIRED', updatedAt: new Date().toISOString() });
        throw Errors.badRequest('This offer letter has expired. Contact HR to extend the expiry.');
      }

      const now = new Date().toISOString();

      if (body.decision === 'DECLINED') {
        const assignSnap = await adminDb
          .collection('workflowAssignments')
          .where('candidateUid', '==', uid)
          .where('status', '==', 'ACTIVE')
          .get();

        const batch = adminDb.batch();
        batch.update(offerRef, {
          status: 'DECLINED',
          declineReason: body.declineReason || '',
          respondedAt: now,
          updatedAt: now,
        });
        batch.update(adminDb.collection('candidates').doc(uid), {
          onboardingStatus: 'DECLINED',
          updatedAt: now,
        });
        assignSnap.docs.forEach((d) => batch.update(d.ref, { status: 'DECLINED' }));
        await batch.commit();

        await recordAuditLog({
          eventType: 'OFFER_DECLINED',
          actorUid: uid,
          actorRole: 'STUDENT',
          targetUid: uid,
          action: `Declined offer letter ${offer.offerReferenceNumber}`,
          requestId: req.requestId,
          metadata: { offerId, reason: body.declineReason },
        });

        await Promise.all([
          notifyAdmins({
            type: 'GENERAL',
            title: 'Offer Letter Declined',
            message: `${offer.candidateFullName} (${offer.candidateId}) declined offer letter ${offer.offerReferenceNumber}.`,
            actionUrl: `/admin/onboarding/${uid}`,
          }),
          sendAdminEventEmailSafe({
            eventKey: 'ADMIN_OFFER_DECLINED',
            candidateUid: uid,
            subject: `Offer Declined: ${offer.candidateFullName} (${offer.offerReferenceNumber})`,
            html: `<p>${offer.candidateFullName} (${offer.candidateId}) declined offer letter ${offer.offerReferenceNumber}. Reason: ${body.declineReason || 'Not specified'}</p>`,
            text: `${offer.candidateFullName} (${offer.candidateId}) declined offer letter ${offer.offerReferenceNumber}. Reason: ${body.declineReason || 'Not specified'}`,
          }),
        ]);

        sendSuccess(res, { status: 'DECLINED' });
        return;
      }

      // ACCEPTANCE
      if (!body.acknowledgedContents) {
        throw Errors.badRequest('You must acknowledge the offer letter contents before accepting.');
      }

      const candSnap = await adminDb.collection('candidates').doc(uid).get();
      const candidate = candSnap.data() as CandidateRecord;
      const acceptanceId = crypto.randomUUID();

      const acceptance: OfferAcceptanceRecord = {
        id: acceptanceId,
        candidateUid: uid,
        candidateId: candidate.candidateId,
        offerId: offer.id,
        offerVersion: offer.currentVersion,
        offerReferenceNumber: offer.offerReferenceNumber,
        documentSha256: offer.documentSha256 || '',
        acceptanceDeclaration:
          body.acceptanceDeclaration ||
          'I have read, understood, and hereby accept the terms of this internship offer letter.',
        candidateNameSnapshot: formatCandidateDisplayName(candidate),
        acceptedAt: now,
        authConfirmationRef: `auth_${req.auth!.token.auth_time || Date.now()}`,
        requestId: req.requestId,
        status: 'ACCEPTED',
        acknowledgementStoragePath: null,
      };

      const { buffer } = await generateOfferAcceptancePdfBuffer(offer, acceptance);
      if (isStorageConfigured()) {
        const ackPath = `candidates/${uid}/offers/${offer.id}/v${offer.currentVersion}/acceptance-${acceptanceId}.pdf`;
        await savePrivateFile(ackPath, buffer, 'application/pdf');
        acceptance.acknowledgementStoragePath = ackPath;
      } else {
        acceptance.acknowledgementStoragePath = null;
      }

      const batch = adminDb.batch();
      batch.set(adminDb.collection('offerAcceptances').doc(acceptanceId), acceptance);
      batch.update(offerRef, {
        status: 'ACCEPTED',
        respondedAt: now,
        updatedAt: now,
      });
      await batch.commit();

      // Ensure standard onboarding & agreements are assigned if not yet present
      await autoAssignStandardOnboardingForCandidate({
        candidateUid: uid,
        actorUid: 'SYSTEM',
        requestId: req.requestId,
      }).catch(() => null);

      // Complete DP01 if active in workflow
      await completeTaskByProcessCode({
        candidateUid: uid,
        processCode: 'DP01',
        evidenceRef: acceptanceId,
        actorUid: uid,
        actorRole: 'STUDENT',
        requestId: req.requestId,
      });

      await Promise.all([
        notifyAdmins({
          type: 'GENERAL',
          title: 'Offer Letter Accepted',
          message: `${acceptance.candidateNameSnapshot} (${candidate.candidateId}) accepted offer letter ${offer.offerReferenceNumber}.`,
          actionUrl: `/admin/onboarding/${uid}`,
        }),
        sendCandidateEventEmailSafe({
          candidateUid: uid,
          eventKey: 'OFFER_ACCEPTANCE_CONFIRMATION',
        }),
        sendAdminEventEmailSafe({
          eventKey: 'ADMIN_OFFER_ACCEPTED',
          candidateUid: uid,
          subject: `Offer Accepted: ${acceptance.candidateNameSnapshot} (${offer.offerReferenceNumber})`,
          html: `<p>${acceptance.candidateNameSnapshot} (${candidate.candidateId}) accepted offer letter ${offer.offerReferenceNumber}.</p>`,
          text: `${acceptance.candidateNameSnapshot} (${candidate.candidateId}) accepted offer letter ${offer.offerReferenceNumber}.`,
        }),
      ]);

      await recordAuditLog({
        eventType: 'OFFER_ACCEPTED',
        actorUid: uid,
        actorRole: 'STUDENT',
        targetUid: uid,
        action: `Accepted offer letter ${offer.offerReferenceNumber} v${offer.currentVersion}`,
        requestId: req.requestId,
        metadata: { offerId: offer.id, acceptanceId, version: offer.currentVersion },
      });

      sendSuccess(res, { status: 'ACCEPTED', acceptance });
    } catch (err) {
      next(err);
    }
  }
);

offerRouter.get(
  '/student/offer-letter/acceptance-pdf',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const accSnap = await adminDb
        .collection('offerAcceptances')
        .where('candidateUid', '==', uid)
        .get();
      if (accSnap.empty) throw Errors.notFound('Offer acceptance record not found');

      const acceptances = accSnap.docs
        .map((d) => d.data() as OfferAcceptanceRecord)
        .sort((a, b) => (a.acceptedAt < b.acceptedAt ? 1 : -1));
      const latest = acceptances[0]!;
      let buffer: Buffer;
      let contentType = 'application/pdf';

      if (latest.acknowledgementStoragePath && isStorageConfigured()) {
        const file = await readPrivateFile(latest.acknowledgementStoragePath);
        buffer = file.buffer;
        contentType = file.contentType;
      } else {
        const offerSnap = await adminDb.collection('offerLetters').doc(latest.offerId).get();
        if (!offerSnap.exists) throw Errors.notFound('Associated offer letter not found');
        const generated = await generateOfferAcceptancePdfBuffer(
          offerSnap.data() as OfferLetterData,
          latest
        );
        buffer = generated.buffer;
      }

      res.setHeader('Content-Type', contentType);
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="offer-acceptance-${latest.offerReferenceNumber}.pdf"`
      );
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  }
);
