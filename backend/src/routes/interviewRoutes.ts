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
import { env } from '../config/env.js';
import { adminAuth, adminDb } from '../config/firebase.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { recordAuditLog } from '../services/auditService.js';
import { generateCandidateId } from '../services/candidateIdService.js';
import { getPortalBaseUrl, sendWelcomeOnboardingEmail } from '../services/emailService.js';
import {
  buildGoogleCalendarAuthUrl,
  cancelGoogleCalendarEvent,
  createGoogleMeetEvent,
  disconnectGoogleCalendar,
  exchangeGoogleOAuthCode,
  getGoogleCalendarConnectionStatus,
  updateGoogleCalendarEvent,
  verifyGoogleOAuthState,
} from '../services/googleCalendarService.js';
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

// Google OAuth callback (browser redirect from Google; validated via HMAC-signed state)
interviewRouter.get('/admin/interviews/google-calendar/callback', async (req, res) => {
  const errorParam = String(req.query.error || '').trim();
  const code = String(req.query.code || '').trim();
  const state = String(req.query.state || '').trim();
  const redirectBase = `${env.appBaseUrl.replace(/\/+$/, '')}/admin/interviews/create`;

  if (errorParam) {
    res.redirect(`${redirectBase}?calendar=error&message=${encodeURIComponent(errorParam)}`);
    return;
  }
  if (!code || !state) {
    res.redirect(`${redirectBase}?calendar=error&message=${encodeURIComponent('Missing OAuth code or state')}`);
    return;
  }

  try {
    const { uid } = verifyGoogleOAuthState(state);
    const { organizerEmail } = await exchangeGoogleOAuthCode({ code, adminUid: uid });
    await recordAuditLog({
      eventType: 'GOOGLE_CALENDAR_CONNECTED',
      actorUid: uid,
      actorRole: 'ADMIN',
      action: `Connected Google Calendar OAuth for ${organizerEmail}`,
      requestId: req.requestId || crypto.randomUUID(),
      metadata: { organizerEmail },
    });
    res.redirect(`${redirectBase}?calendar=connected&organizer=${encodeURIComponent(organizerEmail)}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Google Calendar authorization failed';
    res.redirect(`${redirectBase}?calendar=error&message=${encodeURIComponent(msg)}`);
  }
});

// Protect all other Interview Management routes with Admin RBAC
interviewRouter.use('/admin/interviews', authenticate, requireRole('ADMIN'));

interviewRouter.get('/admin/interviews/google-calendar/status', async (_req, res, next) => {
  try {
    const status = await getGoogleCalendarConnectionStatus();
    sendSuccess(res, status);
  } catch (err) {
    next(err);
  }
});

interviewRouter.get('/admin/interviews/google-calendar/auth-url', (req, res, next) => {
  try {
    const authUrl = buildGoogleCalendarAuthUrl(req.auth!.uid);
    sendSuccess(res, { authUrl });
  } catch (err) {
    next(err);
  }
});

interviewRouter.post('/admin/interviews/google-calendar/disconnect', async (req, res, next) => {
  try {
    await disconnectGoogleCalendar();
    await recordAuditLog({
      eventType: 'GOOGLE_CALENDAR_DISCONNECTED',
      actorUid: req.auth!.uid,
      actorRole: 'ADMIN',
      action: 'Disconnected Google Calendar OAuth integration',
      requestId: req.requestId,
    });
    sendSuccess(res, { disconnected: true });
  } catch (err) {
    next(err);
  }
});

interviewRouter.get('/admin/interviews/dashboard', async (_req, res, next) => {
  try {
    const snap = await adminDb.collection('interviews').get();
    const items = snap.docs.map((d) => d.data() as InterviewRecord);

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

interviewRouter.get('/admin/interviews/email-logs', async (req, res, next) => {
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

interviewRouter.get('/admin/interviews', async (req, res, next) => {
  try {
    const status = String(req.query.status || '').trim();
    const result = String(req.query.result || '').trim();
    const search = String(req.query.search || '').trim().toLowerCase();
    const date = String(req.query.date || '').trim();

    const snap = await adminDb.collection('interviews').get();
    let items = snap.docs.map((d) => d.data() as InterviewRecord);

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
  validateBody(scheduleInterviewSchema),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof scheduleInterviewSchema>;
      const now = new Date().toISOString();
      const normalizedCandidateEmail = body.candidateEmail.trim().toLowerCase();
      const normalizedInterviewerEmail = body.interviewerEmail.trim().toLowerCase();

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

      // Check interviewer calendar conflict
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

      // Create Google Calendar Event + real Google Meet Link BEFORE saving or emailing
      const docId = crypto.randomUUID();
      const conferenceRequestId = `hb-int-${docId}`;
      const interviewId = await generateInterviewId();

      const calendarDesc = [
        `Interview ID: ${interviewId}`,
        `Candidate: ${body.candidateName} (${normalizedCandidateEmail})`,
        `Position: ${body.position}`,
        `Type: ${body.interviewType}${body.interviewRound ? ` (${body.interviewRound})` : ''}`,
        `Interviewer: ${body.interviewerName} (${normalizedInterviewerEmail})`,
        body.additionalInstructions ? `Instructions: ${body.additionalInstructions}` : '',
        'No Heal Bharat WorkDesk login is required to attend this interview.',
      ]
        .filter(Boolean)
        .join('\n');

      const calResult = await createGoogleMeetEvent({
        interviewId,
        summary: `Interview: ${body.candidateName} — ${body.position} (${interviewId})`,
        description: calendarDesc,
        startIso,
        endIso,
        timeZone: body.timeZone,
        candidateEmail: normalizedCandidateEmail,
        candidateName: body.candidateName,
        interviewerEmail: normalizedInterviewerEmail,
        interviewerName: body.interviewerName,
        conferenceRequestId,
      });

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
        additionalInstructions: body.additionalInstructions || null,
        internalNotes: body.internalNotes || null,
        googleCalendarEventId: calResult.calendarEventId,
        googleMeetLink: calResult.meetLink,
        googleOrganizerEmail: calResult.organizerEmail,
        conferenceRequestId,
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
          calendarEventId: calResult.calendarEventId,
          organizerEmail: calResult.organizerEmail,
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
          calendarEventId: calResult.calendarEventId,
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

interviewRouter.get('/admin/interviews/:id', async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const snap = await adminDb.collection('interviews').doc(id).get();
    if (!snap.exists) throw Errors.notFound('Interview not found');
    const interview = snap.data() as InterviewRecord;

    const [feedbackSnap, eventsSnap, emailSnap] = await Promise.all([
      adminDb.collection('interviewFeedback').doc(id).get(),
      adminDb.collection('interviewEvents').where('interviewDocId', '==', id).get(),
      adminDb.collection('emailLogs').where('candidateId', '==', interview.interviewId).get(),
    ]);

    const events = eventsSnap.docs
      .map((d) => d.data() as InterviewEventRecord)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    const emailLogs = emailSnap.docs
      .map((d) => d.data() as EmailDeliveryLogRecord)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));

    sendSuccess(res, {
      interview,
      feedback: feedbackSnap.exists ? (feedbackSnap.data() as InterviewFeedbackRecord) : null,
      events,
      emailLogs,
    });
  } catch (err) {
    next(err);
  }
});

interviewRouter.post('/admin/interviews/:id/resend-invitation', async (req, res, next) => {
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

      if (existing.googleCalendarEventId) {
        await updateGoogleCalendarEvent({
          calendarEventId: existing.googleCalendarEventId,
          startIso,
          endIso,
          timeZone: body.timeZone,
        });
      }

      const nextCount = (existing.rescheduleCount || 0) + 1;
      const now = new Date().toISOString();
      const updated: InterviewRecord = {
        ...existing,
        interviewDate: body.interviewDate,
        interviewStartTime: body.interviewStartTime,
        durationMinutes: body.durationMinutes,
        timeZone: body.timeZone,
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

      if (existing.googleCalendarEventId) {
        await cancelGoogleCalendarEvent(existing.googleCalendarEventId);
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

interviewRouter.get('/admin/interviews/:id/decision-preview', async (req, res, next) => {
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

// Optional separate Admin-only explicit conversion (NEVER automatic)
interviewRouter.post(
  '/admin/interviews/:id/create-onboarding-account',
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
