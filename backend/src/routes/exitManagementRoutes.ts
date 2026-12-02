import crypto from 'node:crypto';
import { Router } from 'express';
import {
  adminExitUpdateSchema,
  DEFAULT_CLEARANCE_CHECKLIST,
  formatCandidateDisplayName,
  studentExitRequestSchema,
  type CandidateRecord,
  type ExitClearanceRecord,
} from '@workdesk/shared';
import type { z } from 'zod';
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
import { generateExitAcknowledgementPdfBuffer } from '../services/pdfService.js';
import { readPrivateFile, savePrivateFile } from '../services/storageService.js';
import { Errors } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export const exitManagementRouter = Router();

async function getExitAcknowledgementPdf(
  rec: ExitClearanceRecord
): Promise<{ buffer: Buffer; contentType: string }> {
  if (!rec.acknowledgementPdfPath && !rec.acknowledgementSha256 && rec.status !== 'CLOSED') {
    throw Errors.notFound('Exit acknowledgement PDF not generated yet');
  }
  if (rec.acknowledgementPdfPath && isStorageConfigured()) {
    return readPrivateFile(rec.acknowledgementPdfPath);
  }
  const company = await getCompanySettings();
  const { buffer } = await generateExitAcknowledgementPdfBuffer(rec, company);
  return { buffer, contentType: 'application/pdf' };
}

// ============================================================================
// STUDENT EXIT REQUEST (/api/v1/student/exit-request)
// ============================================================================

exitManagementRouter.get(
  '/student/exit-request',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const snap = await adminDb
        .collection('exitRequests')
        .where('candidateUid', '==', uid)
        .get();
      const list = snap.docs
        .map((d) => d.data() as ExitClearanceRecord)
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
      sendSuccess(res, list);
    } catch (err) {
      next(err);
    }
  }
);

exitManagementRouter.post(
  '/student/exit-request',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  validateBody(studentExitRequestSchema),
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const body = req.body as z.infer<typeof studentExitRequestSchema>;
      const candSnap = await adminDb.collection('candidates').doc(uid).get();
      if (!candSnap.exists) throw Errors.notFound('Candidate not found');

      const candidate = candSnap.data() as CandidateRecord;
      const now = new Date().toISOString();
      const id = crypto.randomUUID();

      const record: ExitClearanceRecord = {
        id,
        candidateUid: uid,
        candidateId: candidate.candidateId,
        candidateName: formatCandidateDisplayName(candidate),
        designation: candidate.administrativeInformation?.designation || 'Intern',
        departmentName: candidate.administrativeInformation?.departmentName || '',
        batchName: candidate.administrativeInformation?.batchName || '',
        reason: body.reason,
        requestedExitDate: body.requestedExitDate,
        effectiveExitDate: null,
        explanation: body.explanation,
        pendingResponsibilities: body.pendingResponsibilities,
        handoverDetails: body.handoverDetails,
        status: 'REQUESTED',
        assignedAdminUid: null,
        adminRemarks: '',
        checklist: DEFAULT_CLEARANCE_CHECKLIST.map((item) => ({
          key: item.key,
          label: item.label,
          completed: false,
          verifiedByUid: null,
          verifiedAt: null,
          notes: '',
        })),
        acknowledgementPdfPath: null,
        acknowledgementSha256: null,
        createdAt: now,
        updatedAt: now,
        closedAt: null,
      };

      const assignSnap = await adminDb
        .collection('workflowAssignments')
        .where('candidateUid', '==', uid)
        .where('status', '==', 'ACTIVE')
        .get();

      const batch = adminDb.batch();
      batch.set(adminDb.collection('exitRequests').doc(id), record);
      batch.update(adminDb.collection('candidates').doc(uid), {
        onboardingStatus: 'WITHDRAWN',
        updatedAt: now,
      });
      assignSnap.docs.forEach((d) => batch.update(d.ref, { status: 'WITHDRAWN' }));
      await batch.commit();

      await recordAuditLog({
        eventType: 'WITHDRAWAL_REQUESTED',
        actorUid: uid,
        actorRole: 'STUDENT',
        targetUid: uid,
        action: `Submitted formal exit/withdrawal request: ${body.reason}`,
        requestId: req.requestId,
        metadata: { exitId: id, requestedExitDate: body.requestedExitDate },
      });

      sendSuccess(res, record, 201);
    } catch (err) {
      next(err);
    }
  }
);

exitManagementRouter.get(
  '/student/exit-request/:id/pdf',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const id = String(req.params.id);
      const snap = await adminDb.collection('exitRequests').doc(id).get();
      if (!snap.exists) throw Errors.notFound('Exit record not found');
      const rec = snap.data() as ExitClearanceRecord;
      if (rec.candidateUid !== uid) throw Errors.forbidden();
      const { buffer, contentType } = await getExitAcknowledgementPdf(rec);
      res.setHeader('Content-Type', contentType);
      res.setHeader(
        'Content-Disposition',
        `inline; filename="exit-acknowledgement-${rec.candidateId}.pdf"`
      );
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================================
// ADMIN EXIT & CLEARANCE MANAGEMENT (/api/v1/admin/exit-management)
// ============================================================================

exitManagementRouter.get(
  '/admin/exit-management',
  authenticate,
  requireRole('ADMIN'),
  async (_req, res, next) => {
    try {
      const snap = await adminDb
        .collection('exitRequests')
        .orderBy('createdAt', 'desc')
        .get();
      sendSuccess(res, snap.docs.map((d) => d.data()));
    } catch (err) {
      next(err);
    }
  }
);

exitManagementRouter.patch(
  '/admin/exit-management/:id',
  authenticate,
  requireRole('ADMIN'),
  validateBody(adminExitUpdateSchema),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const ref = adminDb.collection('exitRequests').doc(id);
      const snap = await ref.get();
      if (!snap.exists) throw Errors.notFound('Exit request not found');

      const existing = snap.data() as ExitClearanceRecord;
      const body = req.body as z.infer<typeof adminExitUpdateSchema>;
      const now = new Date().toISOString();

      let nextChecklist = existing.checklist || [];
      if (body.checklistUpdates) {
        const updateMap = new Map(body.checklistUpdates.map((u) => [u.key, u]));
        nextChecklist = nextChecklist.map((item) => {
          const u = updateMap.get(item.key);
          if (!u) return item;
          return {
            ...item,
            completed: u.completed,
            notes: u.notes || item.notes,
            verifiedByUid: u.completed ? req.auth!.uid : null,
            verifiedAt: u.completed ? now : null,
          };
        });
      }

      const nextStatus = body.status || existing.status;
      const updated: ExitClearanceRecord = {
        ...existing,
        status: nextStatus,
        effectiveExitDate:
          body.effectiveExitDate !== undefined
            ? body.effectiveExitDate
            : existing.effectiveExitDate,
        adminRemarks:
          body.adminRemarks !== undefined ? body.adminRemarks : existing.adminRemarks,
        assignedAdminUid: existing.assignedAdminUid || req.auth!.uid,
        checklist: nextChecklist,
        closedAt: nextStatus === 'CLOSED' ? existing.closedAt || now : existing.closedAt,
        updatedAt: now,
      };

      await ref.set(updated);

      await Promise.all([
        createNotification({
          recipientUid: existing.candidateUid,
          type: 'GENERAL',
          title: 'Exit & Clearance Update',
          message: `Your exit request status has been updated to ${nextStatus.replace(/_/g, ' ')}.`,
          actionUrl: '/student/exit-request',
        }),
        sendCandidateEventEmailSafe({
          candidateUid: existing.candidateUid,
          eventKey: 'EXIT_CLEARANCE_UPDATE',
          actionUrl: '/student/exit-request',
          actionLabel: 'View Exit Status',
          idempotencyKey: `exit_update:${id}:${nextStatus}:${now.slice(0, 16)}`,
          metaRows: [
            { label: 'Exit Status', value: nextStatus.replace(/_/g, ' ') },
            ...(body.adminRemarks ? [{ label: 'HR Remarks', value: body.adminRemarks }] : []),
          ],
        }),
      ]);

      await recordAuditLog({
        eventType: nextStatus === 'CLOSED' ? 'EXIT_COMPLETED' : 'EXIT_CLEARANCE_UPDATED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        targetUid: existing.candidateUid,
        action: `Updated exit & clearance record (${nextStatus})`,
        requestId: req.requestId,
        metadata: { exitId: id, status: nextStatus },
      });

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  }
);

exitManagementRouter.post(
  '/admin/exit-management/:id/generate-acknowledgement',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const ref = adminDb.collection('exitRequests').doc(id);
      const snap = await ref.get();
      if (!snap.exists) throw Errors.notFound('Exit request not found');

      const rec = snap.data() as ExitClearanceRecord;
      const company = await getCompanySettings();
      const { buffer, sha256 } = await generateExitAcknowledgementPdfBuffer(rec, company);
      let storagePath: string | null = null;
      if (isStorageConfigured()) {
        storagePath = `candidates/${rec.candidateUid}/exit/${id}/exit-acknowledgement.pdf`;
        await savePrivateFile(storagePath, buffer, 'application/pdf');
      }

      const now = new Date().toISOString();
      await ref.update({
        acknowledgementPdfPath: storagePath,
        acknowledgementSha256: sha256,
        updatedAt: now,
      });

      const updated = await ref.get();
      sendSuccess(res, updated.data());
    } catch (err) {
      next(err);
    }
  }
);

exitManagementRouter.get(
  '/admin/exit-management/:id/pdf',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const snap = await adminDb.collection('exitRequests').doc(id).get();
      if (!snap.exists) throw Errors.notFound('Exit request not found');
      const rec = snap.data() as ExitClearanceRecord;
      const { buffer, contentType } = await getExitAcknowledgementPdf(rec);
      res.setHeader('Content-Type', contentType);
      res.setHeader(
        'Content-Disposition',
        `inline; filename="exit-acknowledgement-${rec.candidateId}.pdf"`
      );
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  }
);
