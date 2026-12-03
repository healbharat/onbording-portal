import crypto from 'node:crypto';
import {
  cancelInterviewSchema,
  completeInterviewSchema,
  createOnboardingFromInterviewSchema,
  EMAIL_TEMPLATE_EVENTS,
  INTERVIEW_EMAIL_EVENTS,
  interviewDecisionSchema,
  interviewFeedbackSchema,
  rescheduleInterviewSchema,
  scheduleInterviewSchema,
  type CandidateRecord,
  type EmailDeliveryLogRecord,
  type InterviewCandidateRecord,
  type InterviewDashboardStats,
  type InterviewEmailEvent,
  type InterviewEventRecord,
  type InterviewFeedbackRecord,
  type InterviewRecord,
  type UserRecord,
} from '@workdesk/shared';
import { Router } from 'express';
import { z } from 'zod';
import { adminAuth, adminDb } from '../config/firebase.js';
import type { HrStaffRecord } from '@workdesk/shared';
import { authenticate, requireInterviewPermission, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { recordAuditLog } from '../services/auditService.js';
import { generateCandidateId } from '../services/candidateIdService.js';
import { getPortalBaseUrl, retryEmailLogById, sendWelcomeOnboardingEmail } from '../services/emailService.js';
import {
  assertValidStatusTransition,
  buildInterviewEmailContent,
  checkInterviewerConflict,
  computeInterviewWindow,
  dispatchInterviewEmail,
  generateInterviewId,
  recordInterviewEvent,
} from '../services/interviewService.js';
import { createNotification } from '../services/notificationService.js';
import { Errors } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export const interviewRouter = Router();

// Protect all Interview Management routes with ADMIN or INTERVIEW_HR authentication
interviewRouter.use('/admin/interviews', authenticate, requireRole('ADMIN', 'INTERVIEW_HR'));

interviewRouter.get(
  '/admin/interviews/hr-interviewers',
  requireInterviewPermission('interviews.view'),
  async (_req, res, next) => {
    try {
      const snap = await adminDb
        .collection('hrStaff')
        .where('accountStatus', '==', 'ACTIVE')
        .get();
      const items = snap.docs
        .map((d) => d.data() as HrStaffRecord)
        .map((s) => ({
          uid: s.uid,
          hrEmployeeId: s.hrEmployeeId,
          fullName: s.fullName,
          email: s.email,
          designation: s.designation,
        }))
        .sort((a, b) => a.fullName.localeCompare(b.fullName));
      sendSuccess(res, items);
    } catch (err) {
      next(err);
    }
  }
);

interviewRouter.get(
  '/admin/interviews/dashboard',
  requireInterviewPermission('interviews.view'),
  async (req, res, next) => {
    try {
      const mineOnly = String(req.query.mineOnly || '').trim() === 'true';
      const snap = await adminDb.collection('interviews').get();
      let items = snap.docs.map((d) => d.data() as InterviewRecord);
      if (mineOnly) {
        const uid = req.auth!.uid;
        const email = req.auth!.email.toLowerCase();
        items = items.filter(
          (i) =>
            i.assignedHrUid === uid ||
            i.createdBy === uid ||
            (i.interviewerEmail && i.interviewerEmail.toLowerCase() === email)
        );
      }

    // Compute "today" in Asia/Kolkata (YYYY-MM-DD)
    const todayIst = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    const nowMs = Date.now();

    const stats: InterviewDashboardStats = {
      total: items.length,
      scheduled: items.filter((i) => ['SCHEDULED', 'RESCHEDULED'].includes(i.status)).length,
      today: items.filter(
        (i) => i.interviewDate === todayIst && ['SCHEDULED', 'RESCHEDULED'].includes(i.status)
      ).length,
      upcoming: items.filter(
        (i) =>
          ['SCHEDULED', 'RESCHEDULED'].includes(i.status) &&
          new Date(i.startIso).getTime() >= nowMs
      ).length,
      completed: items.filter((i) =>
        ['INTERVIEW_COMPLETED', 'RESULT_PENDING', 'SELECTED', 'REJECTED', 'ON_HOLD'].includes(
          i.status
        )
      ).length,
      selected: items.filter((i) => i.finalResult === 'SELECTED' || i.status === 'SELECTED').length,
      rejected: items.filter((i) => i.finalResult === 'REJECTED' || i.status === 'REJECTED').length,
      onHold: items.filter((i) => i.finalResult === 'ON_HOLD' || i.status === 'ON_HOLD').length,
      cancelled: items.filter((i) => i.status === 'CANCELLED').length,
    };

    sendSuccess(res, stats);
  } catch (err) {
    next(err);
  }
});

interviewRouter.get(
  '/admin/interviews/email-logs',
  requireInterviewPermission('interviews.email_history.view'),
  async (req, res, next) => {
  try {
    const statusFilter = String(req.query.status || '').trim();
    const eventFilter = String(req.query.eventKey || '').trim();
    const snap = await adminDb.collection('emailLogs').get();
    const eventSet = new Set<string>(INTERVIEW_EMAIL_EVENTS);
    let logs = snap.docs
      .map((d) => d.data() as EmailDeliveryLogRecord)
      .filter((l) => eventSet.has(l.eventKey));

    if (statusFilter) logs = logs.filter((l) => l.status === statusFilter);
    if (eventFilter) logs = logs.filter((l) => l.eventKey === eventFilter);
    logs.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    sendSuccess(res, logs.slice(0, 250));
  } catch (err) {
    next(err);
  }
});

interviewRouter.post(
  '/admin/interviews/email-logs/:logId/retry',
  requireInterviewPermission('interviews.email_resend'),
  async (req, res, next) => {
    try {
      const logId = String(req.params.logId);
      const logSnap = await adminDb.collection('emailLogs').doc(logId).get();
      if (!logSnap.exists) throw Errors.notFound('Email log not found');
      const log = logSnap.data() as EmailDeliveryLogRecord;
      const eventSet = new Set<string>(INTERVIEW_EMAIL_EVENTS);
      if (!eventSet.has(log.eventKey)) {
        throw Errors.forbidden('Can only retry Interview Management email logs from this endpoint.');
      }
      const result = await retryEmailLogById(logId);
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  }
);

interviewRouter.get(
  '/admin/interviews',
  requireInterviewPermission('interviews.view'),
  async (req, res, next) => {
    try {
      const status = String(req.query.status || '').trim();
      const result = String(req.query.result || '').trim();
      const search = String(req.query.search || '').trim().toLowerCase();
      const date = String(req.query.date || '').trim();
      const mineOnly = String(req.query.mineOnly || '').trim() === 'true';

      const snap = await adminDb.collection('interviews').get();
      let items = snap.docs.map((d) => d.data() as InterviewRecord);

      if (mineOnly) {
        const uid = req.auth!.uid;
        const email = req.auth!.email.toLowerCase();
        items = items.filter(
          (i) =>
            i.assignedHrUid === uid ||
            i.createdBy === uid ||
            (i.interviewerEmail && i.interviewerEmail.toLowerCase() === email)
        );
      }

    if (status) items = items.filter((i) => i.status === status);
    if (result) items = items.filter((i) => i.finalResult === result);
    if (date) items = items.filter((i) => i.interviewDate === date);
    if (search) {
      items = items.filter((i) =>
        `${i.interviewId} ${i.candidateName} ${i.candidateEmail} ${i.position} ${i.interviewerName} ${i.interviewerEmail}`
          .toLowerCase()
          .includes(search)
      );
    }

    items.sort((a, b) => (a.startIso < b.startIso ? 1 : -1));
    sendSuccess(res, items);
  } catch (err) {
    next(err);
  }
});

interviewRouter.post(
  '/admin/interviews',
  requireInterviewPermission('interviews.create'),
  validateBody(scheduleInterviewSchema),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof scheduleInterviewSchema>;
      const now = new Date().toISOString();
      const normalizedCandidateEmail = body.candidateEmail.trim().toLowerCase();
      const normalizedInterviewerEmail = body.interviewerEmail
        ? body.interviewerEmail.trim().toLowerCase()
        : null;

      // Prevent duplicate scheduling on repeated button clicks
      if (body.idempotencyKey) {
        const dupSnap = await adminDb
          .collection('interviews')
          .where('idempotencyKey', '==', body.idempotencyKey)
          .limit(1)
          .get();
        if (!dupSnap.empty) {
          sendSuccess(res, {
            interview: dupSnap.docs[0].data() as InterviewRecord,
            deduplicated: true,
          });
          return;
        }
      }

      const { startIso, endIso, displayDate, displayTime } = computeInterviewWindow(
        body.interviewDate,
        body.interviewStartTime,
        body.durationMinutes,
        body.timeZone
      );

      // Check for duplicate active slot for same candidate + time
      const candDupSnap = await adminDb
        .collection('interviews')
        .where('candidateEmail', '==', normalizedCandidateEmail)
        .get();
      const sameSlot = candDupSnap.docs
        .map((d) => d.data() as InterviewRecord)
        .find(
          (i) =>
            ['SCHEDULED', 'RESCHEDULED'].includes(i.status) &&
            i.startIso === startIso &&
            i.position.toLowerCase() === body.position.trim().toLowerCase()
        );
      if (sameSlot) {
        throw Errors.conflict(
          `An active interview (${sameSlot.interviewId}) is already scheduled for ${normalizedCandidateEmail} at this time.`
        );
      }

      // Check interviewer conflict if interviewerEmail is provided
      const conflict = await checkInterviewerConflict({
        interviewerEmail: normalizedInterviewerEmail,
        startIso,
        endIso,
      });
      if (conflict) {
        throw Errors.conflict(
          `Interviewer ${body.interviewerName} (${normalizedInterviewerEmail}) has an overlapping interview (${conflict.interviewId} — ${conflict.candidateName}) at this time.`
        );
      }

      const docId = crypto.randomUUID();
      const interviewId = await generateInterviewId();
      const normalizedMeetLink = body.googleMeetLink.trim();

      // Upsert independent interviewCandidates record (never touches onboarding candidates)
      const applicantKey = crypto
        .createHash('sha256')
        .update(normalizedCandidateEmail)
        .digest('hex')
        .slice(0, 24);
      const applicantRef = adminDb.collection('interviewCandidates').doc(applicantKey);
      const applicantSnap = await applicantRef.get();
      const applicantRecord: InterviewCandidateRecord = {
        id: applicantKey,
        fullName: body.candidateName,
        email: normalizedCandidateEmail,
        phoneNumber: body.candidatePhone || null,
        latestInterviewId: interviewId,
        createdAt: applicantSnap.exists
          ? (applicantSnap.data() as InterviewCandidateRecord).createdAt
          : now,
        updatedAt: now,
      };
      await applicantRef.set(applicantRecord);

      let assignedHrName: string | null = null;
      if (body.assignedHrUid) {
        const hrSnap = await adminDb.collection('hrStaff').doc(body.assignedHrUid).get();
        if (hrSnap.exists) {
          assignedHrName = (hrSnap.data() as HrStaffRecord).fullName;
        }
      }

      const interviewRecord: InterviewRecord = {
        id: docId,
        interviewId,
        applicantId: applicantKey,
        candidateName: body.candidateName,
        candidateEmail: normalizedCandidateEmail,
        candidatePhone: body.candidatePhone || null,
        position: body.position,
        department: body.department || null,
        interviewType: body.interviewType,
        interviewRound: body.interviewRound || null,
        interviewDate: body.interviewDate,
        interviewStartTime: body.interviewStartTime,
        durationMinutes: body.durationMinutes,
        timeZone: body.timeZone,
        startIso,
        endIso,
        interviewerName: body.interviewerName,
        interviewerEmail: normalizedInterviewerEmail,
        assignedHrUid: body.assignedHrUid || null,
        assignedHrName,
        additionalInstructions: body.additionalInstructions || null,
        internalNotes: body.internalNotes || null,
        googleCalendarEventId: null,
        googleMeetLink: normalizedMeetLink,
        googleOrganizerEmail: null,
        conferenceRequestId: null,
        status: 'SCHEDULED',
        finalResult: 'PENDING',
        emailStatus: 'QUEUED',
        lastEmailLogId: null,
        lastEmailEvent: 'INTERVIEW_INVITATION',
        rescheduleCount: 0,
        cancellationReason: null,
        overrideReason: null,
        resultFinalizedAt: null,
        resultFinalizedBy: null,
        convertedCandidateUid: null,
        convertedAt: null,
        idempotencyKey: body.idempotencyKey || null,
        createdBy: req.auth!.uid,
        updatedBy: req.auth!.uid,
        createdAt: now,
        updatedAt: now,
      };

      await adminDb.collection('interviews').doc(docId).set(interviewRecord);

      await recordInterviewEvent({
        interviewDocId: docId,
        interviewId,
        eventType: 'SCHEDULED',
        description: `Scheduled ${body.interviewType} interview for ${displayDate} ${displayTime} with Meet link.`,
        actorUid: req.auth!.uid,
        metadata: {
          googleMeetLink: normalizedMeetLink,
        },
      });

      const emailResult = await dispatchInterviewEmail({
        eventKey: 'INTERVIEW_INVITATION',
        interview: interviewRecord,
        idempotencyKey: `interview:${docId}:INVITATION:v1`,
      });

      await recordAuditLog({
        eventType: 'INTERVIEW_SCHEDULED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        action: `Scheduled interview ${interviewId} for ${body.candidateName} (${normalizedCandidateEmail}) — ${body.position}`,
        requestId: req.requestId,
        metadata: {
          interviewDocId: docId,
          interviewId,
          googleMeetLink: normalizedMeetLink,
          emailSent: emailResult.sent,
        },
      });

      const updatedSnap = await adminDb.collection('interviews').doc(docId).get();
      sendSuccess(
        res,
        {
          interview: updatedSnap.data() as InterviewRecord,
          emailResult,
        },
        201
      );
    } catch (err) {
      next(err);
    }
  }
);

interviewRouter.get(
  '/admin/interviews/:id',
  requireInterviewPermission('interviews.view'),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const snap = await adminDb.collection('interviews').doc(id).get();
      if (!snap.exists) throw Errors.notFound('Interview not found');
      const rawInterview = snap.data() as InterviewRecord;

      const isAdmin = req.auth!.role === 'ADMIN';
      const perms = new Set(req.auth!.user.permissions || []);
      const isAssignedHr =
        rawInterview.assignedHrUid === req.auth!.uid ||
        (rawInterview.interviewerEmail &&
          rawInterview.interviewerEmail.toLowerCase() === req.auth!.email.toLowerCase());
      const canViewFeedback =
        isAdmin ||
        perms.has('interviews.feedback') ||
        perms.has('interviews.finalize_result') ||
        isAssignedHr;

      const interview: InterviewRecord = canViewFeedback
        ? rawInterview
        : { ...rawInterview, internalNotes: null };

      const [feedbackSnap, eventsSnap, emailSnap] = await Promise.all([
        canViewFeedback
          ? adminDb.collection('interviewFeedback').doc(id).get()
          : Promise.resolve(null),
        adminDb.collection('interviewEvents').where('interviewDocId', '==', id).get(),
        adminDb.collection('emailLogs').where('candidateId', '==', rawInterview.interviewId).get(),
      ]);

      const events = eventsSnap.docs
        .map((d) => d.data() as InterviewEventRecord)
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
      const emailLogs =
        isAdmin || perms.has('interviews.email_history.view')
          ? emailSnap.docs
              .map((d) => d.data() as EmailDeliveryLogRecord)
              .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
          : [];

      sendSuccess(res, {
        interview,
        feedback:
          feedbackSnap && feedbackSnap.exists
            ? (feedbackSnap.data() as InterviewFeedbackRecord)
            : null,
        events,
        emailLogs,
      });
    } catch (err) {
      next(err);
    }
  }
);

interviewRouter.post(
  '/admin/interviews/:id/resend-invitation',
  requireInterviewPermission('interviews.email_resend'),
  async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const snap = await adminDb.collection('interviews').doc(id).get();
    if (!snap.exists) throw Errors.notFound('Interview not found');
    const interview = snap.data() as InterviewRecord;
    if (!['SCHEDULED', 'RESCHEDULED'].includes(interview.status)) {
      throw Errors.badRequest('Invitations can only be resent for SCHEDULED or RESCHEDULED interviews.');
    }

    const emailResult = await dispatchInterviewEmail({
      eventKey: interview.rescheduleCount > 0 ? 'INTERVIEW_RESCHEDULED' : 'INTERVIEW_INVITATION',
      interview,
      idempotencyKey: `interview:${id}:RESEND:${Date.now()}`,
    });

    await recordInterviewEvent({
      interviewDocId: id,
      interviewId: interview.interviewId,
      eventType: 'INVITATION_RESENT',
      description: 'Resent interview invitation email.',
      actorUid: req.auth!.uid,
    });

    await recordAuditLog({
      eventType: 'INTERVIEW_INVITATION_RESENT',
      actorUid: req.auth!.uid,
      actorRole: 'ADMIN',
      action: `Resent interview invitation for ${interview.interviewId}`,
      requestId: req.requestId,
      metadata: { interviewId: interview.interviewId, emailSent: emailResult.sent },
    });

    sendSuccess(res, { emailResult });
  } catch (err) {
    next(err);
  }
});

interviewRouter.post(
  '/admin/interviews/:id/reschedule',
  requireInterviewPermission('interviews.reschedule'),
  validateBody(rescheduleInterviewSchema),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const body = req.body as z.infer<typeof rescheduleInterviewSchema>;
      const ref = adminDb.collection('interviews').doc(id);
      const snap = await ref.get();
      if (!snap.exists) throw Errors.notFound('Interview not found');
      const existing = snap.data() as InterviewRecord;

      if (['CANCELLED', 'SELECTED', 'REJECTED'].includes(existing.status)) {
        throw Errors.conflict(`Cannot reschedule an interview with status ${existing.status}.`);
      }

      const { startIso, endIso, displayDate, displayTime } = computeInterviewWindow(
        body.interviewDate,
        body.interviewStartTime,
        body.durationMinutes,
        body.timeZone
      );

      const conflict = await checkInterviewerConflict({
        interviewerEmail: existing.interviewerEmail,
        startIso,
        endIso,
        excludeDocId: id,
      });
      if (conflict) {
        throw Errors.conflict(
          `Interviewer ${existing.interviewerName} has an overlapping interview (${conflict.interviewId}) at this new time.`
        );
      }

      const nextCount = (existing.rescheduleCount || 0) + 1;
      const now = new Date().toISOString();
      const updated: InterviewRecord = {
        ...existing,
        interviewDate: body.interviewDate,
        interviewStartTime: body.interviewStartTime,
        durationMinutes: body.durationMinutes,
        timeZone: body.timeZone,
        googleMeetLink: body.googleMeetLink ? body.googleMeetLink.trim() : existing.googleMeetLink,
        startIso,
        endIso,
        status: 'RESCHEDULED',
        rescheduleCount: nextCount,
        updatedBy: req.auth!.uid,
        updatedAt: now,
      };
      await ref.set(updated);

      await recordInterviewEvent({
        interviewDocId: id,
        interviewId: existing.interviewId,
        eventType: 'RESCHEDULED',
        description: `Rescheduled to ${displayDate} ${displayTime}${body.reason ? `: ${body.reason}` : ''}`,
        actorUid: req.auth!.uid,
      });

      const emailResult = await dispatchInterviewEmail({
        eventKey: 'INTERVIEW_RESCHEDULED',
        interview: updated,
        idempotencyKey: `interview:${id}:RESCHEDULE:${nextCount}`,
        reason: body.reason || null,
      });

      await recordAuditLog({
        eventType: 'INTERVIEW_RESCHEDULED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        action: `Rescheduled interview ${existing.interviewId} to ${displayDate} ${displayTime}`,
        requestId: req.requestId,
        metadata: { interviewId: existing.interviewId, rescheduleCount: nextCount },
      });

      sendSuccess(res, { interview: updated, emailResult });
    } catch (err) {
      next(err);
    }
  }
);

interviewRouter.post(
  '/admin/interviews/:id/cancel',
  requireInterviewPermission('interviews.cancel'),
  validateBody(cancelInterviewSchema),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const body = req.body as z.infer<typeof cancelInterviewSchema>;
      const ref = adminDb.collection('interviews').doc(id);
      const snap = await ref.get();
      if (!snap.exists) throw Errors.notFound('Interview not found');
      const existing = snap.data() as InterviewRecord;

      if (existing.status === 'CANCELLED') {
        throw Errors.conflict('Interview is already cancelled.');
      }
      if (['SELECTED', 'REJECTED'].includes(existing.status)) {
        throw Errors.conflict(`Cannot cancel an interview already finalized as ${existing.status}.`);
      }

      const now = new Date().toISOString();
      const updated: InterviewRecord = {
        ...existing,
        status: 'CANCELLED',
        cancellationReason: body.reason,
        updatedBy: req.auth!.uid,
        updatedAt: now,
      };
      await ref.set(updated);

      await recordInterviewEvent({
        interviewDocId: id,
        interviewId: existing.interviewId,
        eventType: 'CANCELLED',
        description: `Cancelled interview: ${body.reason}`,
        actorUid: req.auth!.uid,
      });

      const emailResult = await dispatchInterviewEmail({
        eventKey: 'INTERVIEW_CANCELLED',
        interview: updated,
        idempotencyKey: `interview:${id}:CANCELLED`,
        reason: body.reason,
      });

      await recordAuditLog({
        eventType: 'INTERVIEW_CANCELLED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        action: `Cancelled interview ${existing.interviewId}: ${body.reason}`,
        requestId: req.requestId,
        metadata: { interviewId: existing.interviewId, reason: body.reason },
      });

      sendSuccess(res, { interview: updated, emailResult });
    } catch (err) {
      next(err);
    }
  }
);

interviewRouter.post(
  '/admin/interviews/:id/complete',
  requireInterviewPermission('interviews.edit'),
  validateBody(completeInterviewSchema),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const body = req.body as z.infer<typeof completeInterviewSchema>;
      const ref = adminDb.collection('interviews').doc(id);
      const snap = await ref.get();
      if (!snap.exists) throw Errors.notFound('Interview not found');
      const existing = snap.data() as InterviewRecord;

      if (!['SCHEDULED', 'RESCHEDULED', 'ON_HOLD'].includes(existing.status)) {
        throw Errors.conflict(
          `Cannot mark interview as ${body.outcome} from current status ${existing.status}.`
        );
      }

      const now = new Date().toISOString();
      const updated: InterviewRecord = {
        ...existing,
        status: body.outcome,
        updatedBy: req.auth!.uid,
        updatedAt: now,
      };
      await ref.set(updated);

      await recordInterviewEvent({
        interviewDocId: id,
        interviewId: existing.interviewId,
        eventType: body.outcome,
        description:
          body.outcome === 'NO_SHOW'
            ? `Marked candidate as No Show${body.notes ? `: ${body.notes}` : ''}`
            : `Marked interview as Completed${body.notes ? `: ${body.notes}` : ''}`,
        actorUid: req.auth!.uid,
      });

      await recordAuditLog({
        eventType: body.outcome === 'NO_SHOW' ? 'INTERVIEW_MARKED_NO_SHOW' : 'INTERVIEW_COMPLETED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        action: `Updated interview ${existing.interviewId} to ${body.outcome}`,
        requestId: req.requestId,
        metadata: { interviewId: existing.interviewId },
      });

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  }
);

interviewRouter.post(
  '/admin/interviews/:id/feedback',
  requireInterviewPermission('interviews.feedback'),
  validateBody(interviewFeedbackSchema),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const body = req.body as z.infer<typeof interviewFeedbackSchema>;
      const snap = await adminDb.collection('interviews').doc(id).get();
      if (!snap.exists) throw Errors.notFound('Interview not found');
      const interview = snap.data() as InterviewRecord;

      const now = new Date().toISOString();
      const existingFb = await adminDb.collection('interviewFeedback').doc(id).get();
      const fbRecord: InterviewFeedbackRecord = {
        id,
        interviewDocId: id,
        interviewId: interview.interviewId,
        technicalKnowledge: body.technicalKnowledge,
        communicationSkills: body.communicationSkills,
        problemSolving: body.problemSolving,
        projectKnowledge: body.projectKnowledge,
        overallRating: body.overallRating,
        interviewerFeedback: body.interviewerFeedback,
        internalRemarks: body.internalRemarks || null,
        recommendation: body.recommendation,
        recordedBy: req.auth!.uid,
        recordedAt: existingFb.exists
          ? (existingFb.data() as InterviewFeedbackRecord).recordedAt
          : now,
        updatedAt: now,
      };

      await adminDb.collection('interviewFeedback').doc(id).set(fbRecord);

      await recordInterviewEvent({
        interviewDocId: id,
        interviewId: interview.interviewId,
        eventType: 'FEEDBACK_RECORDED',
        description: `Recorded interviewer feedback (${body.recommendation}, Overall ${body.overallRating}/5).`,
        actorUid: req.auth!.uid,
      });

      await recordAuditLog({
        eventType: 'INTERVIEW_FEEDBACK_RECORDED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        action: `Recorded feedback for interview ${interview.interviewId}`,
        requestId: req.requestId,
        metadata: {
          interviewId: interview.interviewId,
          recommendation: body.recommendation,
          overallRating: body.overallRating,
        },
      });

      sendSuccess(res, fbRecord);
    } catch (err) {
      next(err);
    }
  }
);

interviewRouter.get(
  '/admin/interviews/:id/decision-preview',
  requireInterviewPermission('interviews.finalize_result'),
  async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const decision = String(req.query.decision || 'SELECTED').toUpperCase();
    const snap = await adminDb.collection('interviews').doc(id).get();
    if (!snap.exists) throw Errors.notFound('Interview not found');
    const interview = snap.data() as InterviewRecord;

    const eventKey: InterviewEmailEvent =
      decision === 'REJECTED'
        ? 'INTERVIEW_REJECTED'
        : decision === 'ON_HOLD'
        ? 'INTERVIEW_ON_HOLD'
        : 'INTERVIEW_SELECTED';

    const preview = buildInterviewEmailContent(eventKey, interview);
    sendSuccess(res, {
      to: interview.candidateEmail,
      candidateName: interview.candidateName,
      eventKey,
      subject: preview.subject,
      text: preview.text,
      html: preview.html,
    });
  } catch (err) {
    next(err);
  }
});

interviewRouter.post(
  '/admin/interviews/:id/decision',
  requireInterviewPermission('interviews.finalize_result'),
  validateBody(interviewDecisionSchema),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const body = req.body as z.infer<typeof interviewDecisionSchema>;
      const ref = adminDb.collection('interviews').doc(id);
      const snap = await ref.get();
      if (!snap.exists) throw Errors.notFound('Interview not found');
      const existing = snap.data() as InterviewRecord;

      assertValidStatusTransition({
        currentStatus: existing.status,
        targetDecision: body.decision,
        overrideBeforeCompletion: body.overrideBeforeCompletion,
        overrideReason: body.overrideReason,
      });

      const now = new Date().toISOString();
      const isFinal = body.decision === 'SELECTED' || body.decision === 'REJECTED';
      const updated: InterviewRecord = {
        ...existing,
        status: body.decision,
        finalResult: body.decision,
        overrideReason: body.overrideBeforeCompletion ? body.overrideReason || null : existing.overrideReason,
        resultFinalizedAt: isFinal ? now : null,
        resultFinalizedBy: isFinal ? req.auth!.uid : null,
        updatedBy: req.auth!.uid,
        updatedAt: now,
      };
      await ref.set(updated);

      const eventKey: InterviewEmailEvent =
        body.decision === 'SELECTED'
          ? 'INTERVIEW_SELECTED'
          : body.decision === 'REJECTED'
          ? 'INTERVIEW_REJECTED'
          : 'INTERVIEW_ON_HOLD';

      let emailResult = null;
      if (body.sendEmail) {
        const idempKey = isFinal
          ? `interview:${id}:DECISION:${body.decision}`
          : `interview:${id}:DECISION:ON_HOLD:${now.slice(0, 13)}`;
        emailResult = await dispatchInterviewEmail({
          eventKey,
          interview: updated,
          idempotencyKey: idempKey,
        });
      }

      await recordInterviewEvent({
        interviewDocId: id,
        interviewId: existing.interviewId,
        eventType: `DECISION_${body.decision}`,
        description: `Recorded decision ${body.decision}${
          body.overrideBeforeCompletion ? ` (Admin Override: ${body.overrideReason})` : ''
        }.`,
        actorUid: req.auth!.uid,
      });

      const auditEvent =
        body.decision === 'SELECTED'
          ? 'INTERVIEW_DECISION_SELECTED'
          : body.decision === 'REJECTED'
          ? 'INTERVIEW_DECISION_REJECTED'
          : 'INTERVIEW_DECISION_ON_HOLD';

      await recordAuditLog({
        eventType: auditEvent,
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        action: `Recorded final interview decision ${body.decision} for ${existing.interviewId}`,
        requestId: req.requestId,
        metadata: {
          interviewId: existing.interviewId,
          decision: body.decision,
          overrideBeforeCompletion: body.overrideBeforeCompletion,
          emailSent: emailResult?.sent ?? false,
        },
      });

      const latest = await ref.get();
      sendSuccess(res, {
        interview: latest.data() as InterviewRecord,
        emailResult,
        onboardingTriggered: false,
      });
    } catch (err) {
      next(err);
    }
  }
);

// Optional separate Admin-only explicit conversion (NEVER automatic, NEVER available to INTERVIEW_HR)
interviewRouter.post(
  '/admin/interviews/:id/create-onboarding-account',
  requireRole('ADMIN'),
  validateBody(createOnboardingFromInterviewSchema),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const body = req.body as z.infer<typeof createOnboardingFromInterviewSchema>;
      const ref = adminDb.collection('interviews').doc(id);
      const snap = await ref.get();
      if (!snap.exists) throw Errors.notFound('Interview not found');
      const interview = snap.data() as InterviewRecord;

      if (interview.status !== 'SELECTED') {
        throw Errors.badRequest('Onboarding account can only be created from a SELECTED interview.');
      }
      if (interview.convertedCandidateUid) {
        throw Errors.conflict(
          `An onboarding candidate account (${interview.convertedCandidateUid}) has already been created from this interview.`
        );
      }

      const email = interview.candidateEmail.trim().toLowerCase();
      try {
        await adminAuth.getUserByEmail(email);
        throw Errors.conflict(`An onboarding account with email ${email} already exists.`);
      } catch (err: unknown) {
        if (err && typeof err === 'object' && 'code' in err && (err as { code: string }).code === 'EMAIL_ALREADY_EXISTS') {
          throw err;
        }
        const fbErr = err as { code?: string };
        if (fbErr.code && fbErr.code !== 'auth/user-not-found') {
          throw err;
        }
      }

      const userRecord = await adminAuth.createUser({
        email,
        password: body.temporaryPassword,
        emailVerified: false,
        disabled: false,
        displayName: interview.candidateName,
      });
      const uid = userRecord.uid;
      await adminAuth.setCustomUserClaims(uid, { role: 'STUDENT' });

      const now = new Date().toISOString();
      const candidateId = await generateCandidateId();

      const newUser: UserRecord = {
        uid,
        email,
        role: 'STUDENT',
        accountStatus: 'ACTIVE',
        accountSetupStatus: 'EMAIL_VERIFICATION_PENDING',
        emailVerified: false,
        firstLoginCompleted: false,
        mustChangePassword: body.requirePasswordChange,
        profileCompleted: false,
        firstLoginAt: null,
        lastLoginAt: null,
        passwordChangedAt: null,
        profileCompletedAt: null,
        createdBy: req.auth!.uid,
        createdAt: now,
        updatedAt: now,
      };

      const nameParts = interview.candidateName.trim().split(/\s+/);
      const firstName = nameParts[0] || '';
      const lastName = nameParts.slice(1).join(' ');

      const newCandidate: CandidateRecord = {
        uid,
        candidateId,
        personalInformation: {
          firstName,
          lastName,
          fullLegalName: interview.candidateName,
          registeredEmail: email,
          mobileNumber: interview.candidatePhone || undefined,
        },
        addressInformation: {},
        educationalInformation: {},
        professionalInformation: {
          technicalSkills: [],
          nonTechnicalSkills: [],
          careerInterests: [],
        },
        emergencyContact: {},
        administrativeInformation: {
          designation: interview.position,
          internalNotes: `Converted from Interview ${interview.interviewId}`,
        },
        profileStatus: 'NOT_STARTED',
        profileCompletionPercentage: 0,
        onboardingStatus: 'LOCKED',
        currentSetupStep: 'VERIFY_EMAIL',
        declarationAccepted: false,
        declarationAcceptedAt: null,
        departmentId: null,
        batchId: null,
        createdAt: now,
        updatedAt: now,
        submittedAt: null,
      };

      const batch = adminDb.batch();
      batch.set(adminDb.collection('users').doc(uid), newUser);
      batch.set(adminDb.collection('candidates').doc(uid), newCandidate);
      batch.update(ref, {
        convertedCandidateUid: uid,
        convertedAt: now,
        updatedBy: req.auth!.uid,
        updatedAt: now,
      });
      await batch.commit();

      const portalUrl = getPortalBaseUrl();
      let resetLink = `${portalUrl}/student/login`;
      try {
        resetLink = await adminAuth.generatePasswordResetLink(email, {
          url: `${portalUrl}/reset-password`,
          handleCodeInApp: false,
        });
      } catch {
        // Fallback to login URL in test/emulator
      }

      await sendWelcomeOnboardingEmail({
        candidateUid: uid,
        candidateId,
        candidateEmail: email,
        candidateFullName: interview.candidateName,
        activationUrl: resetLink,
        idempotencyKey: `welcome_invite:${uid}:${candidateId}`,
      });

      await createNotification({
        recipientUid: uid,
        type: 'ACCOUNT_CREATED',
        title: 'WorkDesk Account Created',
        message: `Your Heal Bharat WorkDesk candidate account (${candidateId}) is ready.`,
        actionUrl: '/student/setup/verify-email',
      });

      await recordInterviewEvent({
        interviewDocId: id,
        interviewId: interview.interviewId,
        eventType: 'CONVERTED_TO_ONBOARDING',
        description: `Admin explicitly created onboarding candidate account ${candidateId}.`,
        actorUid: req.auth!.uid,
        metadata: { candidateUid: uid, candidateId },
      });

      await recordAuditLog({
        eventType: 'INTERVIEW_CONVERTED_TO_ONBOARDING',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        targetUid: uid,
        action: `Created onboarding account ${candidateId} from selected interview ${interview.interviewId}`,
        requestId: req.requestId,
        metadata: { interviewId: interview.interviewId, candidateId },
      });

      sendSuccess(res, { candidateUid: uid, candidateId, email }, 201);
    } catch (err) {
      next(err);
    }
  }
);

// Export unused EMAIL_TEMPLATE_EVENTS reference check cleanly
void EMAIL_TEMPLATE_EVENTS;
