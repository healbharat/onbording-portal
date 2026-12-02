import crypto from 'node:crypto';
import { Router } from 'express';
import {
  emailTemplateUpdateSchema,
  reminderRuleUpdateSchema,
  testEmailSchema,
  type EmailDeliveryLogRecord,
  type EmailTemplateRecord,
} from '@workdesk/shared';
import type { z } from 'zod';
import { env } from '../config/env.js';
import { adminDb } from '../config/firebase.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { recordAuditLog } from '../services/auditService.js';
import {
  ensureDefaultEmailTemplates,
  sendTemplatedEmail,
} from '../services/emailService.js';
import {
  ensureDefaultReminderRules,
  runReminderCycle,
} from '../services/reminderService.js';
import { Errors } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export const emailAndReminderRouter = Router();

// ============================================================================
// EMAIL MANAGEMENT (/api/v1/admin/email-*)
// ============================================================================

emailAndReminderRouter.get(
  '/admin/email-templates',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const templates = await ensureDefaultEmailTemplates(req.auth!.uid);
      sendSuccess(res, templates);
    } catch (err) {
      next(err);
    }
  }
);

emailAndReminderRouter.patch(
  '/admin/email-templates/:eventKey',
  authenticate,
  requireRole('ADMIN'),
  validateBody(emailTemplateUpdateSchema),
  async (req, res, next) => {
    try {
      const eventKey = String(req.params.eventKey);
      await ensureDefaultEmailTemplates(req.auth!.uid);
      const ref = adminDb.collection('emailTemplates').doc(eventKey);
      const snap = await ref.get();
      if (!snap.exists) throw Errors.notFound('Email template not found');

      const body = req.body as z.infer<typeof emailTemplateUpdateSchema>;
      const now = new Date().toISOString();
      await ref.update({
        subject: body.subject,
        htmlBody: body.htmlBody,
        textBody: body.textBody || body.htmlBody.replace(/<[^>]+>/g, ''),
        active: body.active,
        isDefault: false,
        updatedBy: req.auth!.uid,
        updatedAt: now,
      });

      await recordAuditLog({
        eventType: 'EMAIL_TEMPLATE_UPDATED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        action: `Updated email template ${eventKey}`,
        requestId: req.requestId,
      });

      const updated = await ref.get();
      sendSuccess(res, updated.data());
    } catch (err) {
      next(err);
    }
  }
);

emailAndReminderRouter.post(
  '/admin/email-templates/test',
  authenticate,
  requireRole('ADMIN'),
  validateBody(testEmailSchema),
  async (req, res, next) => {
    try {
      const { recipientEmail, eventKey } = req.body as z.infer<typeof testEmailSchema>;
      const result = await sendTemplatedEmail({
        eventKey: eventKey as EmailTemplateRecord['eventKey'],
        to: recipientEmail,
        variables: {
          candidateName: 'Test Candidate',
          candidateId: 'HB-CAN-2026-000001',
          designation: 'Software Engineering Intern',
          department: 'Software Development',
          taskName: 'DP01 Offer Review',
          dueDate: new Date().toISOString().slice(0, 10),
        },
      });
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  }
);

emailAndReminderRouter.get(
  '/admin/email-logs',
  authenticate,
  requireRole('ADMIN'),
  async (_req, res, next) => {
    try {
      const snap = await adminDb
        .collection('emailLogs')
        .orderBy('createdAt', 'desc')
        .limit(100)
        .get();
      sendSuccess(res, snap.docs.map((d) => d.data() as EmailDeliveryLogRecord));
    } catch (err) {
      next(err);
    }
  }
);

// Signed Email Provider Delivery Webhook
emailAndReminderRouter.post('/webhooks/email-delivery', async (req, res, next) => {
  try {
    if (!env.emailWebhookSecret) {
      throw Errors.forbidden('Webhook secret is not configured.');
    }
    const sig = req.header('x-webhook-signature') || '';
    const expected = crypto
      .createHmac('sha256', env.emailWebhookSecret)
      .update(JSON.stringify(req.body))
      .digest('hex');

    if (sig !== expected) {
      throw Errors.unauthorized('Invalid webhook signature');
    }

    const { logId, status, failureReason } = req.body as {
      logId?: string;
      status?: EmailDeliveryLogRecord['status'];
      failureReason?: string;
    };
    if (!logId || !status) throw Errors.badRequest('logId and status are required');

    const ref = adminDb.collection('emailLogs').doc(logId);
    const snap = await ref.get();
    if (!snap.exists) throw Errors.notFound('Email log not found');

    await ref.update({
      status,
      ...(failureReason ? { failureReason } : {}),
      updatedAt: new Date().toISOString(),
    });

    sendSuccess(res, { updated: true });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// AUTOMATED REMINDER ENGINE (/api/v1/admin/reminders & /api/v1/internal/scheduler)
// ============================================================================

emailAndReminderRouter.get(
  '/admin/reminders/rules',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const rules = await ensureDefaultReminderRules(req.auth!.uid);
      sendSuccess(res, rules);
    } catch (err) {
      next(err);
    }
  }
);

emailAndReminderRouter.patch(
  '/admin/reminders/rules',
  authenticate,
  requireRole('ADMIN'),
  validateBody(reminderRuleUpdateSchema),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof reminderRuleUpdateSchema>;
      await ensureDefaultReminderRules(req.auth!.uid);
      const ref = adminDb.collection('reminderRules').doc(body.reminderType);
      await ref.update({
        ...body,
        updatedBy: req.auth!.uid,
        updatedAt: new Date().toISOString(),
      });

      await recordAuditLog({
        eventType: 'REMINDER_RULE_UPDATED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        action: `Updated reminder rule ${body.reminderType}`,
        requestId: req.requestId,
      });

      const updated = await ref.get();
      sendSuccess(res, updated.data());
    } catch (err) {
      next(err);
    }
  }
);

emailAndReminderRouter.get(
  '/admin/reminders/jobs',
  authenticate,
  requireRole('ADMIN'),
  async (_req, res, next) => {
    try {
      const snap = await adminDb
        .collection('reminderJobs')
        .orderBy('scheduledAt', 'desc')
        .limit(100)
        .get();
      sendSuccess(res, snap.docs.map((d) => d.data()));
    } catch (err) {
      next(err);
    }
  }
);

emailAndReminderRouter.post(
  '/admin/reminders/run',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const result = await runReminderCycle(req.auth!.uid, req.requestId);
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  }
);

// Authenticated Cloud Scheduler endpoint
emailAndReminderRouter.post('/internal/scheduler/run-reminders', async (req, res, next) => {
  try {
    const secret = req.header('x-scheduler-secret') || '';
    if (!env.schedulerSecret || secret !== env.schedulerSecret) {
      throw Errors.unauthorized('Invalid scheduler authentication secret.');
    }
    const result = await runReminderCycle('SCHEDULER', req.requestId);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});
