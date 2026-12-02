import crypto from 'node:crypto';
import { Router } from 'express';
import {
  createSupportTicketSchema,
  replySupportTicketSchema,
  updateSupportTicketSchema,
  type CandidateRecord,
  type SupportTicketMessage,
  type SupportTicketRecord,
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
  savePrivateFile,
  scanFileBuffer,
} from '../services/storageService.js';
import { Errors } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export const supportTicketRouter = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

async function generateTicketNumber(): Promise<string> {
  const year = new Date().getUTCFullYear();
  const ref = adminDb.collection('ticketCounters').doc(String(year));
  const seq = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const next = (snap.exists ? Number(snap.data()?.lastSequence ?? 0) : 0) + 1;
    tx.set(ref, { year, lastSequence: next }, { merge: true });
    return next;
  });
  return `HB-TKT-${year}-${String(seq).padStart(6, '0')}`;
}

// ============================================================================
// STUDENT SUPPORT TICKETS (/api/v1/student/support)
// ============================================================================

supportTicketRouter.get(
  '/student/support',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const snap = await adminDb
        .collection('supportTickets')
        .where('requesterUid', '==', uid)
        .get();
      const tickets = snap.docs
        .map((d) => d.data() as SupportTicketRecord)
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
      sendSuccess(res, tickets);
    } catch (err) {
      next(err);
    }
  }
);

supportTicketRouter.post(
  '/student/support',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  upload.single('attachment'),
  validateBody(createSupportTicketSchema),
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const body = req.body as z.infer<typeof createSupportTicketSchema>;
      const candSnap = await adminDb.collection('candidates').doc(uid).get();
      const candidate = candSnap.exists ? (candSnap.data() as CandidateRecord) : null;

      const id = crypto.randomUUID();
      const ticketNumber = await generateTicketNumber();
      const now = new Date().toISOString();

      let attachmentStoragePath: string | null = null;
      let attachmentFileName: string | null = null;

      if (req.file) {
        assertStorageConfigured();
        const mime = detectMimeTypeFromMagicBytes(req.file.buffer);
        if (!mime || !['application/pdf', 'image/jpeg', 'image/png'].includes(mime)) {
          throw Errors.badRequest('Attachment must be a valid PDF, JPG, or PNG file.');
        }
        const scan = await scanFileBuffer(req.file.buffer);
        if (!scan.clean) {
          throw Errors.badRequest(`Attachment failed security scan: ${scan.reason}`);
        }
        const sanitized = sanitizeFileName(req.file.originalname);
        attachmentStoragePath = `tickets/${uid}/${id}/${sanitized}`;
        await savePrivateFile(attachmentStoragePath, req.file.buffer, mime);
        attachmentFileName = sanitized;
      }

      const ticket: SupportTicketRecord = {
        id,
        ticketNumber,
        requesterUid: uid,
        candidateId: candidate?.candidateId || null,
        subject: body.subject,
        category: body.category,
        description: body.description,
        priority: body.priority,
        status: 'OPEN',
        assignedAdminUid: null,
        attachmentStoragePath,
        attachmentFileName,
        createdAt: now,
        updatedAt: now,
        resolvedAt: null,
      };

      await adminDb.collection('supportTickets').doc(id).set(ticket);

      await Promise.all([
        notifyAdmins({
          type: 'GENERAL',
          title: `New Support Ticket (${ticketNumber})`,
          message: `Candidate ${ticket.candidateId || uid} submitted: ${ticket.subject}`,
          actionUrl: '/admin/support',
        }),
        sendAdminEventEmailSafe({
          eventKey: 'ADMIN_SUPPORT_TICKET_CREATED',
          candidateUid: uid,
          subject: `New Support Ticket ${ticketNumber}: ${ticket.subject}`,
          html: `<p>Candidate <strong>${ticket.candidateId || uid}</strong> submitted support ticket <strong>${ticketNumber}</strong>: ${ticket.subject}</p>`,
          text: `Candidate ${ticket.candidateId || uid} submitted support ticket ${ticketNumber}: ${ticket.subject}`,
        }),
      ]);

      await recordAuditLog({
        eventType: 'TICKET_CREATED',
        actorUid: uid,
        actorRole: 'STUDENT',
        targetUid: uid,
        action: `Created support ticket ${ticketNumber}`,
        requestId: req.requestId,
        metadata: { ticketId: id, ticketNumber, category: body.category },
      });

      sendSuccess(res, ticket, 201);
    } catch (err) {
      next(err);
    }
  }
);

supportTicketRouter.get(
  '/student/support/:id',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const id = String(req.params.id);
      const [tSnap, mSnap] = await Promise.all([
        adminDb.collection('supportTickets').doc(id).get(),
        adminDb.collection('ticketMessages').where('ticketId', '==', id).get(),
      ]);
      if (!tSnap.exists) throw Errors.notFound('Ticket not found');
      const ticket = tSnap.data() as SupportTicketRecord;
      if (ticket.requesterUid !== uid) throw Errors.forbidden();

      // Never expose internal administrative notes to students
      const messages = mSnap.docs
        .map((d) => d.data() as SupportTicketMessage)
        .filter((m) => !m.isInternalNote)
        .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));

      sendSuccess(res, { ticket, messages });
    } catch (err) {
      next(err);
    }
  }
);

supportTicketRouter.post(
  '/student/support/:id/reply',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  validateBody(replySupportTicketSchema),
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const id = String(req.params.id);
      const body = req.body as z.infer<typeof replySupportTicketSchema>;

      const tRef = adminDb.collection('supportTickets').doc(id);
      const tSnap = await tRef.get();
      if (!tSnap.exists) throw Errors.notFound('Ticket not found');
      const ticket = tSnap.data() as SupportTicketRecord;
      if (ticket.requesterUid !== uid) throw Errors.forbidden();

      const now = new Date().toISOString();
      const msgId = crypto.randomUUID();
      const msg: SupportTicketMessage = {
        id: msgId,
        ticketId: id,
        senderUid: uid,
        senderRole: 'STUDENT',
        body: body.body,
        isInternalNote: false, // Students can never create internal notes
        attachmentStoragePath: null,
        attachmentFileName: null,
        createdAt: now,
      };

      const nextStatus =
        ticket.status === 'RESOLVED' || ticket.status === 'CLOSED'
          ? 'REOPENED'
          : ticket.status === 'WAITING_FOR_STUDENT'
          ? 'OPEN'
          : ticket.status;

      const batch = adminDb.batch();
      batch.set(adminDb.collection('ticketMessages').doc(msgId), msg);
      batch.update(tRef, { status: nextStatus, updatedAt: now });
      await batch.commit();

      sendSuccess(res, msg, 201);
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================================
// ADMIN SUPPORT TICKETS (/api/v1/admin/support-tickets)
// ============================================================================

supportTicketRouter.get(
  '/admin/support-tickets',
  authenticate,
  requireRole('ADMIN'),
  async (_req, res, next) => {
    try {
      const snap = await adminDb
        .collection('supportTickets')
        .orderBy('updatedAt', 'desc')
        .get();
      sendSuccess(res, snap.docs.map((d) => d.data()));
    } catch (err) {
      next(err);
    }
  }
);

supportTicketRouter.get(
  '/admin/support-tickets/:id',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const [tSnap, mSnap] = await Promise.all([
        adminDb.collection('supportTickets').doc(id).get(),
        adminDb.collection('ticketMessages').where('ticketId', '==', id).get(),
      ]);
      if (!tSnap.exists) throw Errors.notFound('Ticket not found');

      const messages = mSnap.docs
        .map((d) => d.data() as SupportTicketMessage)
        .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));

      sendSuccess(res, { ticket: tSnap.data(), messages });
    } catch (err) {
      next(err);
    }
  }
);

supportTicketRouter.post(
  '/admin/support-tickets/:id/reply',
  authenticate,
  requireRole('ADMIN'),
  validateBody(replySupportTicketSchema),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const body = req.body as z.infer<typeof replySupportTicketSchema>;
      const tRef = adminDb.collection('supportTickets').doc(id);
      const tSnap = await tRef.get();
      if (!tSnap.exists) throw Errors.notFound('Ticket not found');
      const ticket = tSnap.data() as SupportTicketRecord;

      const now = new Date().toISOString();
      const msgId = crypto.randomUUID();
      const msg: SupportTicketMessage = {
        id: msgId,
        ticketId: id,
        senderUid: req.auth!.uid,
        senderRole: 'ADMIN',
        body: body.body,
        isInternalNote: body.isInternalNote,
        attachmentStoragePath: null,
        attachmentFileName: null,
        createdAt: now,
      };

      const batch = adminDb.batch();
      batch.set(adminDb.collection('ticketMessages').doc(msgId), msg);
      batch.update(tRef, {
        status: body.isInternalNote ? ticket.status : 'WAITING_FOR_STUDENT',
        assignedAdminUid: ticket.assignedAdminUid || req.auth!.uid,
        updatedAt: now,
      });
      await batch.commit();

      if (!body.isInternalNote) {
        await Promise.all([
          createNotification({
            recipientUid: ticket.requesterUid,
            type: 'GENERAL',
            title: `Support Reply (${ticket.ticketNumber})`,
            message: `HR/Support replied to "${ticket.subject}".`,
            actionUrl: '/student/support',
          }),
          sendCandidateEventEmailSafe({
            candidateUid: ticket.requesterUid,
            eventKey: 'SUPPORT_TICKET_RESPONSE',
            actionUrl: '/student/support',
            actionLabel: 'View Support Reply',
            idempotencyKey: `ticket_reply:${msg.id}`,
            metaRows: [
              { label: 'Ticket Number', value: ticket.ticketNumber },
              { label: 'Subject', value: ticket.subject },
            ],
          }),
        ]);
      }

      await recordAuditLog({
        eventType: 'TICKET_REPLIED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        targetUid: ticket.requesterUid,
        action: `${body.isInternalNote ? 'Added internal note' : 'Replied'} on ticket ${ticket.ticketNumber}`,
        requestId: req.requestId,
      });

      sendSuccess(res, msg, 201);
    } catch (err) {
      next(err);
    }
  }
);

supportTicketRouter.patch(
  '/admin/support-tickets/:id',
  authenticate,
  requireRole('ADMIN'),
  validateBody(updateSupportTicketSchema),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const body = req.body as z.infer<typeof updateSupportTicketSchema>;
      const tRef = adminDb.collection('supportTickets').doc(id);
      const tSnap = await tRef.get();
      if (!tSnap.exists) throw Errors.notFound('Ticket not found');
      const ticket = tSnap.data() as SupportTicketRecord;

      const now = new Date().toISOString();
      await tRef.update({
        ...body,
        resolvedAt: body.status === 'RESOLVED' ? now : ticket.resolvedAt,
        updatedAt: now,
      });

      await recordAuditLog({
        eventType: 'TICKET_STATUS_UPDATED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        targetUid: ticket.requesterUid,
        action: `Updated ticket ${ticket.ticketNumber} (${body.status || ticket.status})`,
        requestId: req.requestId,
      });

      const updated = await tRef.get();
      sendSuccess(res, updated.data());
    } catch (err) {
      next(err);
    }
  }
);

supportTicketRouter.get(
  '/admin/support-tickets/:id/attachment',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const snap = await adminDb.collection('supportTickets').doc(id).get();
      if (!snap.exists) throw Errors.notFound('Ticket not found');
      const ticket = snap.data() as SupportTicketRecord;
      if (!ticket.attachmentStoragePath) throw Errors.notFound('No attachment');

      const { buffer, contentType } = await readPrivateFile(ticket.attachmentStoragePath);
      res.setHeader('Content-Type', contentType);
      res.setHeader(
        'Content-Disposition',
        `inline; filename="${ticket.attachmentFileName || 'attachment'}"`
      );
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  }
);
