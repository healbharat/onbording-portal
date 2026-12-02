import crypto from 'node:crypto';
import {
  EMAIL_TEMPLATE_EVENTS,
  renderSafeEmailTemplate,
  type EmailDeliveryLogRecord,
  type EmailProviderType,
  type EmailTemplateEvent,
  type EmailTemplateRecord,
} from '@workdesk/shared';
import nodemailer, { type SendMailOptions, type TransportOptions } from 'nodemailer';
import { env, isEmailProviderConfigured } from '../config/env.js';
import { adminDb } from '../config/firebase.js';

export interface EmailSendResult {
  configured: boolean;
  sent: boolean;
  deduplicated?: boolean;
  logId?: string;
  providerReference?: string | null;
  message: string;
}

export interface EmailPayload {
  to: string;
  subject: string;
  html: string;
  text: string;
  templateId?: string;
  eventKey?: string;
  candidateUid?: string | null;
  candidateId?: string | null;
  candidateName?: string | null;
  actionUrl?: string | null;
  actionLabel?: string | null;
  idempotencyKey?: string | null;
  metaRows?: Array<{ label: string; value: string }>;
  skipBrandWrapper?: boolean;
}

const DEFAULT_TEMPLATES: Record<EmailTemplateEvent, { name: string; subject: string; body: string }> = {
  STUDENT_ACCOUNT_INVITATION: {
    name: 'Student Account Invitation',
    subject: 'Welcome to {{companyName}} — Your WorkDesk Account ({{candidateId}})',
    body: '<p>Hello {{candidateName}},</p><p>Your candidate account (<strong>{{candidateId}}</strong>) has been created on Heal Bharat WorkDesk. Sign in using the credentials shared securely by your administrator to complete your onboarding setup.</p>',
  },
  EMAIL_VERIFICATION: {
    name: 'Email Verification',
    subject: 'Verify Your Email Address | Heal Bharat WorkDesk',
    body: '<p>Hello {{candidateName}},</p><p>Please verify your registered email address in Heal Bharat WorkDesk to proceed with your onboarding setup.</p>',
  },
  PASSWORD_RESET: {
    name: 'Password Reset',
    subject: 'Password Reset Request | Heal Bharat WorkDesk',
    body: '<p>Hello {{candidateName}},</p><p>A password reset was requested for your WorkDesk account. If you initiated this request, sign in or complete your reset in the portal.</p>',
  },
  PROFILE_COMPLETION_REMINDER: {
    name: 'Profile Completion Reminder',
    subject: 'Action Required | Complete Your Candidate Profile ({{candidateId}})',
    body: '<p>Hello {{candidateName}},</p><p>Please complete and submit your candidate profile so HR can proceed with your Offer Letter and onboarding steps.</p>',
  },
  PROFILE_SUBMISSION_CONFIRMATION: {
    name: 'Profile Submission Confirmation',
    subject: 'Profile Submitted Successfully | Heal Bharat WorkDesk',
    body: '<p>Hello {{candidateName}},</p><p>Your candidate profile (<strong>{{candidateId}}</strong>) has been submitted. Our HR team will review your profile and issue your Offer Letter shortly.</p>',
  },
  WORKFLOW_ASSIGNED: {
    name: 'Onboarding Workflow Assigned',
    subject: 'Action Required | Complete Your Onboarding ({{candidateId}})',
    body: '<p>Hello {{candidateName}},</p><p>Your DP01–DP10 onboarding workflow has been assigned. Please sign in to complete your next required step.</p>',
  },
  OFFER_LETTER_ISSUED: {
    name: 'Offer Letter Issued',
    subject: 'Heal Bharat WorkDesk | Your Offer Letter Is Ready ({{designation}})',
    body: '<p>Hello {{candidateName}},</p><p>Congratulations! Your official internship Offer Letter for <strong>{{designation}}</strong> has been issued. Please review the terms and respond in Heal Bharat WorkDesk.</p>',
  },
  OFFER_ACCEPTANCE_CONFIRMATION: {
    name: 'Offer Acceptance Confirmation',
    subject: 'Offer Letter Accepted | Heal Bharat WorkDesk',
    body: '<p>Hello {{candidateName}},</p><p>Thank you for accepting your internship offer for <strong>{{designation}}</strong>. Please continue with your remaining onboarding stages.</p>',
  },
  OFFER_EXPIRY_REMINDER: {
    name: 'Offer Expiry Reminder',
    subject: 'Action Required | Your Offer Letter Expires on {{dueDate}}',
    body: '<p>Hello {{candidateName}},</p><p>This is a reminder that your Offer Letter is due for response by <strong>{{dueDate}}</strong>. Please review and respond before the deadline.</p>',
  },
  PENDING_TASK_REMINDER: {
    name: 'Pending Onboarding Task Reminder',
    subject: 'Action Required | Complete Your Onboarding ({{taskName}})',
    body: '<p>Hello {{candidateName}},</p><p>Your onboarding task <strong>{{taskName}}</strong> is now ready for your action. Please open Heal Bharat WorkDesk to complete it.</p>',
  },
  DOCUMENT_UPLOAD_CONFIRMATION: {
    name: 'Document Upload Confirmation',
    subject: 'Document Verification Update | Documents Submitted for Review',
    body: '<p>Hello {{candidateName}},</p><p>Your mandatory onboarding documents have been submitted and are now queued for HR verification.</p>',
  },
  DOCUMENT_REJECTED: {
    name: 'Document Rejected',
    subject: 'Document Verification Update | Action Required on {{taskName}}',
    body: '<p>Hello {{candidateName}},</p><p>Your submitted document could not be verified. Reason: <strong>{{rejectionReason}}</strong>. Please upload a corrected document in Heal Bharat WorkDesk.</p>',
  },
  DOCUMENT_REUPLOAD_REQUEST: {
    name: 'Document Re-upload Request',
    subject: 'Document Verification Update | Re-upload Requested ({{taskName}})',
    body: '<p>Hello {{candidateName}},</p><p>HR requested a re-upload for <strong>{{taskName}}</strong>. Remarks: {{rejectionReason}}.</p>',
  },
  DOCUMENT_VERIFICATION_COMPLETED: {
    name: 'Document Verification Completed',
    subject: 'Document Verification Update | All Mandatory Documents Verified',
    body: '<p>Hello {{candidateName}},</p><p>All your mandatory onboarding documents have been verified by HR. You may now proceed to your next onboarding step.</p>',
  },
  NDA_SIGNING_REMINDER: {
    name: 'NDA Signing Reminder',
    subject: 'Action Required | Sign Your Confidentiality & NDA Agreement',
    body: '<p>Hello {{candidateName}},</p><p>Your Confidentiality &amp; Non-Disclosure Agreement (NDA) is ready for electronic signature in Heal Bharat WorkDesk.</p>',
  },
  AGREEMENT_SIGNING_REMINDER: {
    name: 'Internship Agreement Signing Reminder',
    subject: 'Action Required | Sign Your Internship Agreement',
    body: '<p>Hello {{candidateName}},</p><p>Your Internship Agreement is ready for review and electronic signature in Heal Bharat WorkDesk.</p>',
  },
  FINAL_DECLARATION_REMINDER: {
    name: 'Final Declaration Reminder',
    subject: 'Action Required | Submit Final Candidate Declaration (DP09)',
    body: '<p>Hello {{candidateName}},</p><p>Please review and submit your Final Candidate Declaration (DP09) in Heal Bharat WorkDesk.</p>',
  },
  FINAL_ONBOARDING_APPROVAL: {
    name: 'Final Onboarding Approval',
    subject: 'Welcome to Heal Bharat Services LLP | Onboarding Approved',
    body: '<p>Hello {{candidateName}},</p><p>Congratulations! Your onboarding has received Final HR Approval. You can now view and download your completion acknowledgement in Heal Bharat WorkDesk.</p>',
  },
  JOINING_CONFIRMATION: {
    name: 'Joining Confirmation',
    subject: 'Joining Confirmation — {{designation}} ({{joiningDate}})',
    body: '<p>Hello {{candidateName}},</p><p>Your joining is confirmed for <strong>{{joiningDate}}</strong> in <strong>{{department}}</strong>. Welcome to Heal Bharat Services LLP!</p>',
  },
  WITHDRAWAL_REQUEST_ACK: {
    name: 'Withdrawal Request Acknowledgement',
    subject: 'Withdrawal Request Received | Heal Bharat WorkDesk',
    body: '<p>Hello {{candidateName}},</p><p>Your formal withdrawal request has been recorded and is under HR review.</p>',
  },
  EXIT_CLEARANCE_UPDATE: {
    name: 'Exit Clearance Update',
    subject: 'Exit & Clearance Status Updated | Heal Bharat WorkDesk',
    body: '<p>Hello {{candidateName}},</p><p>There is an update on your exit and clearance record in Heal Bharat WorkDesk.</p>',
  },
  SUPPORT_TICKET_RESPONSE: {
    name: 'Support Ticket Response',
    subject: 'Support Ticket Update | Heal Bharat WorkDesk',
    body: '<p>Hello {{candidateName}},</p><p>An HR administrator has replied to your support ticket. Please sign in to view the response.</p>',
  },
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function getPortalBaseUrl(): string {
  const configured = (env.appBaseUrl || '').replace(/\/+$/, '');
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured;
  }
  return 'https://heal-bharat-workdesk.web.app';
}

/**
 * Validates and normalizes destination URLs so transactional email CTA links
 * only ever point to our verified portal origin (prevents open redirects).
 */
export function resolveSafePortalUrl(target?: string | null): string {
  const base = getPortalBaseUrl();
  if (!target || !target.trim()) {
    return `${base}/student/dashboard`;
  }
  const raw = target.trim();
  if (raw.startsWith('/') && !raw.startsWith('//')) {
    return `${base}${raw}`;
  }
  try {
    const baseParsed = new URL(base);
    const targetParsed = new URL(raw);
    const allowedOrigins = new Set([
      baseParsed.origin,
      'https://heal-bharat-workdesk.web.app',
      'https://heal-bharat-workdesk.firebaseapp.com',
    ]);
    if (allowedOrigins.has(targetParsed.origin)) {
      return `${targetParsed.origin}${targetParsed.pathname}${targetParsed.search}`;
    }
  } catch {
    // Fall back to safe dashboard URL
  }
  return `${base}/student/dashboard`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function wrapBrandedEmailHtml(params: {
  subject: string;
  bodyHtml: string;
  actionUrl: string;
  actionLabel: string;
  candidateName?: string | null;
  candidateId?: string | null;
  metaRows?: Array<{ label: string; value: string }>;
}): string {
  const safeUrl = escapeHtml(resolveSafePortalUrl(params.actionUrl));
  const safeLabel = escapeHtml(params.actionLabel || 'Open Heal Bharat WorkDesk');
  const safeSubject = escapeHtml(params.subject);

  const infoRows: Array<{ label: string; value: string }> = [];
  if (params.candidateName) infoRows.push({ label: 'Candidate Name', value: params.candidateName });
  if (params.candidateId) infoRows.push({ label: 'Candidate ID', value: params.candidateId });
  if (params.metaRows) {
    for (const r of params.metaRows) {
      if (r.value) infoRows.push(r);
    }
  }

  const infoTable =
    infoRows.length > 0
      ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0;border:1px solid #E2E8F0;border-radius:6px;background-color:#F8FAFC;">
          ${infoRows
            .map(
              (r) =>
                `<tr>
                  <td style="padding:8px 14px;font-size:12px;font-weight:600;color:#475569;border-bottom:1px solid #E2E8F0;width:38%;">${escapeHtml(r.label)}</td>
                  <td style="padding:8px 14px;font-size:12px;color:#0F172A;border-bottom:1px solid #E2E8F0;">${escapeHtml(r.value)}</td>
                </tr>`
            )
            .join('')}
        </table>`
      : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeSubject}</title>
</head>
<body style="margin:0;padding:0;background-color:#F1F5F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F1F5F9;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:8px;overflow:hidden;">
          <tr>
            <td style="background-color:#10243B;padding:20px 26px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td>
                    <span style="display:inline-block;background-color:#2563EB;color:#FFFFFF;font-weight:700;font-size:13px;padding:6px 10px;border-radius:5px;letter-spacing:0.5px;">HB</span>
                    <span style="margin-left:10px;color:#FFFFFF;font-size:16px;font-weight:700;vertical-align:middle;">Heal Bharat Services LLP</span>
                  </td>
                  <td align="right" style="color:#CBD5E1;font-size:11px;font-weight:600;">WorkDesk Portal</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:26px;font-size:14px;line-height:1.6;color:#1E293B;">
              ${params.bodyHtml}
              ${infoTable}
              <div style="margin:24px 0 12px 0;">
                <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:#2563EB;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:600;padding:12px 22px;border-radius:6px;">
                  ${safeLabel}
                </a>
              </div>
              <p style="margin:12px 0 0 0;font-size:11px;color:#64748B;">
                If you are not signed in, you will be asked to authenticate with your student account before viewing your secure record.
              </p>
            </td>
          </tr>
          <tr>
            <td style="background-color:#F8FAFC;border-top:1px solid #E2E8F0;padding:16px 26px;font-size:11px;color:#64748B;line-height:1.5;">
              <strong>Heal Bharat Services LLP</strong> · Official Onboarding Portal<br />
              Website: <a href="${escapeHtml(getPortalBaseUrl())}" style="color:#2563EB;text-decoration:none;">${escapeHtml(getPortalBaseUrl())}</a> ·
              Support: <a href="mailto:support.careerpluse@gmail.com" style="color:#2563EB;text-decoration:none;">support.careerpluse@gmail.com</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function createTransporter(overrides?: { port?: number; secure?: boolean }) {
  const port = overrides?.port ?? env.smtpPort;
  const secure = overrides?.secure ?? env.smtpSecure;
  return nodemailer.createTransport({
    host: env.smtpHost,
    port,
    secure,
    ...(secure ? {} : { requireTLS: true }),
    // Force IPv4 so cloud containers without IPv6 egress don't time out on smtp.gmail.com
    family: 4,
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 10000,
    auth: {
      user: env.smtpUser,
      pass: env.smtpPass,
    },
  } as TransportOptions);
}

async function sendViaHttpsEmailProvider(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<{ messageId?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    if (env.emailProvider === 'BREVO_API') {
      const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-key': env.brevoApiKey,
        },
        body: JSON.stringify({
          sender: { name: env.emailFromName, email: env.emailFrom },
          to: [{ email: params.to }],
          replyTo: { email: env.emailFrom },
          subject: params.subject,
          htmlContent: params.html,
          textContent: params.text,
        }),
        signal: controller.signal,
      });
      const data = (await resp.json().catch(() => ({}))) as { messageId?: string; message?: string };
      if (!resp.ok) {
        throw new Error(data.message || `Brevo API error (${resp.status})`);
      }
      return { messageId: data.messageId || `brevo_${Date.now()}` };
    }

    if (env.emailProvider === 'RESEND') {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.resendApiKey}`,
        },
        body: JSON.stringify({
          from: `${env.emailFromName} <${env.emailFrom}>`,
          to: [params.to],
          reply_to: env.emailFrom,
          subject: params.subject,
          html: params.html,
          text: params.text,
        }),
        signal: controller.signal,
      });
      const data = (await resp.json().catch(() => ({}))) as { id?: string; message?: string };
      if (!resp.ok) {
        throw new Error(data.message || `Resend API error (${resp.status})`);
      }
      return { messageId: data.id || `resend_${Date.now()}` };
    }

    // GMAIL_WEBHOOK (Google Apps Script Web App deployed under support.careerpluse@gmail.com)
    const resp = await fetch(env.gmailWebhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(env.gmailWebhookSecret ? { 'x-webhook-secret': env.gmailWebhookSecret } : {}),
      },
      body: JSON.stringify({
        secret: env.gmailWebhookSecret || undefined,
        to: params.to,
        subject: params.subject,
        htmlBody: params.html,
        textBody: params.text,
        fromName: env.emailFromName,
        replyTo: env.emailFrom,
      }),
      signal: controller.signal,
    });
    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      messageId?: string;
      error?: string;
    };
    if (!resp.ok || data.ok === false) {
      throw new Error(data.error || `Gmail HTTPS bridge error (${resp.status})`);
    }
    return { messageId: data.messageId || `gmail_https_${Date.now()}` };
  } finally {
    clearTimeout(timer);
  }
}

async function sendViaSmtpWithFallback(mailOptions: SendMailOptions) {
  if (['BREVO_API', 'RESEND', 'GMAIL_WEBHOOK'].includes(env.emailProvider)) {
    return sendViaHttpsEmailProvider({
      to: String(mailOptions.to || ''),
      subject: String(mailOptions.subject || ''),
      html: String(mailOptions.html || ''),
      text: String(mailOptions.text || ''),
    });
  }
  try {
    const primary = createTransporter();
    return await primary.sendMail(mailOptions);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const isTimeoutOrConn = /timeout|ETIMEDOUT|ECONNREFUSED|ENETUNREACH/i.test(msg);
    // If Gmail port 465 timed out, automatically retry STARTTLS on port 587 (IPv4)
    if (isTimeoutOrConn && env.emailProvider === 'GMAIL' && env.smtpPort === 465) {
      try {
        const fallback = createTransporter({ port: 587, secure: false });
        return await fallback.sendMail(mailOptions);
      } catch (err2) {
        const msg2 = err2 instanceof Error ? err2.message : String(err2);
        if (/timeout|ETIMEDOUT/i.test(msg2)) {
          throw new Error(
            'SMTP connection timed out on ports 465 and 587. Render Free instances block outbound SMTP ports; use an HTTPS email API or upgrade Render.'
          );
        }
        throw err2;
      }
    }
    throw err;
  }
}

export async function ensureDefaultEmailTemplates(actorUid = 'SYSTEM'): Promise<EmailTemplateRecord[]> {
  const snap = await adminDb.collection('emailTemplates').get();
  if (!snap.empty) {
    return snap.docs.map((d) => d.data() as EmailTemplateRecord);
  }

  const now = new Date().toISOString();
  const batch = adminDb.batch();
  const created: EmailTemplateRecord[] = [];
  for (const eventKey of EMAIL_TEMPLATE_EVENTS) {
    const def = DEFAULT_TEMPLATES[eventKey];
    const id = eventKey;
    const rec: EmailTemplateRecord = {
      id,
      eventKey,
      name: def.name,
      subject: def.subject,
      htmlBody: def.body,
      textBody: def.body.replace(/<[^>]+>/g, ''),
      active: true,
      isDefault: true,
      updatedBy: actorUid,
      updatedAt: now,
    };
    batch.set(adminDb.collection('emailTemplates').doc(id), rec);
    created.push(rec);
  }
  await batch.commit();
  return created;
}

export interface NotificationSettingsRecord {
  id: 'default';
  enabledEvents: Record<string, boolean>;
  updatedBy: string;
  updatedAt: string;
}

export async function getNotificationSettings(): Promise<NotificationSettingsRecord> {
  const ref = adminDb.collection('notificationSettings').doc('default');
  const snap = await ref.get();
  if (snap.exists) {
    return snap.data() as NotificationSettingsRecord;
  }
  const enabledEvents: Record<string, boolean> = {};
  for (const key of EMAIL_TEMPLATE_EVENTS) {
    enabledEvents[key] = true;
  }
  return {
    id: 'default',
    enabledEvents,
    updatedBy: 'SYSTEM',
    updatedAt: new Date().toISOString(),
  };
}

export async function updateNotificationSettings(params: {
  enabledEvents: Record<string, boolean>;
  actorUid: string;
}): Promise<NotificationSettingsRecord> {
  const current = await getNotificationSettings();
  const next: NotificationSettingsRecord = {
    id: 'default',
    enabledEvents: { ...current.enabledEvents, ...params.enabledEvents },
    updatedBy: params.actorUid,
    updatedAt: new Date().toISOString(),
  };
  await adminDb.collection('notificationSettings').doc('default').set(next);
  return next;
}

export async function sendEmail(payload: EmailPayload): Promise<EmailSendResult> {
  const recipient = (payload.to || '').trim();
  if (!EMAIL_REGEX.test(recipient)) {
    return {
      configured: isEmailProviderConfigured(),
      sent: false,
      message: 'Invalid recipient email address; notification skipped.',
    };
  }

  if (payload.eventKey && payload.eventKey !== 'CUSTOM') {
    const settings = await getNotificationSettings();
    if (settings.enabledEvents[payload.eventKey] === false) {
      return {
        configured: isEmailProviderConfigured(),
        sent: false,
        message: `Email event ${payload.eventKey} is disabled in Admin Notification Settings.`,
      };
    }
  }

  // Idempotency guard to prevent duplicate emails for the same transaction/event
  if (payload.idempotencyKey) {
    const existingSnap = await adminDb
      .collection('emailLogs')
      .where('idempotencyKey', '==', payload.idempotencyKey)
      .limit(1)
      .get();
    if (!existingSnap.empty) {
      const existing = existingSnap.docs[0]!.data() as EmailDeliveryLogRecord;
      if (['PROVIDER_ACCEPTED', 'DELIVERED', 'QUEUED', 'PROCESSING'].includes(existing.status)) {
        return {
          configured: isEmailProviderConfigured(),
          sent: existing.status === 'PROVIDER_ACCEPTED' || existing.status === 'DELIVERED',
          deduplicated: true,
          logId: existing.id,
          providerReference: existing.providerReference,
          message: 'Duplicate email prevented by idempotency key.',
        };
      }
    }
  }

  const logId = crypto.randomUUID();
  const now = new Date().toISOString();
  const provider = (env.emailProvider || 'NONE') as EmailProviderType;
  const safeActionUrl = resolveSafePortalUrl(payload.actionUrl);
  const fullHtml = payload.skipBrandWrapper
    ? payload.html
    : wrapBrandedEmailHtml({
        subject: payload.subject,
        bodyHtml: payload.html,
        actionUrl: safeActionUrl,
        actionLabel: payload.actionLabel || 'Open Heal Bharat WorkDesk',
        candidateName: payload.candidateName,
        candidateId: payload.candidateId,
        metaRows: payload.metaRows,
      });
  const fullText = payload.skipBrandWrapper
    ? payload.text
    : `${payload.text}\n\nOpen: ${safeActionUrl}\nSupport: support.careerpluse@gmail.com`;
  const redactTokens = (s: string) => s.replace(/oobCode=[^&\s"'<>]+/gi, 'oobCode=[REDACTED]');

  const logRecord: EmailDeliveryLogRecord = {
    id: logId,
    recipientEmail: recipient,
    templateId: payload.templateId || 'CUSTOM',
    eventKey: payload.eventKey || 'CUSTOM',
    subject: payload.subject,
    provider,
    providerReference: null,
    status: 'QUEUED',
    retryCount: 0,
    failureReason: null,
    candidateUid: payload.candidateUid ?? null,
    candidateId: payload.candidateId ?? null,
    candidateName: payload.candidateName ?? null,
    idempotencyKey: payload.idempotencyKey ?? null,
    htmlBody: redactTokens(fullHtml),
    textBody: redactTokens(fullText),
    actionUrl: safeActionUrl,
    nextRetryAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    lastAttemptAt: null,
    createdAt: now,
    updatedAt: now,
  };

  await adminDb.collection('emailLogs').doc(logId).set(logRecord);

  if (!isEmailProviderConfigured()) {
    logRecord.status = 'QUEUED';
    logRecord.failureReason =
      'SMTP credentials are not configured; email queued in outbox without blocking.';
    await adminDb.collection('emailLogs').doc(logId).update({
      failureReason: logRecord.failureReason,
    });
    return {
      configured: false,
      sent: false,
      logId,
      message:
        'Email provider is not configured. Email queued safely in outbox without blocking.',
    };
  }

  try {
    const info = await sendViaSmtpWithFallback({
      from: `"${env.emailFromName}" <${env.emailFrom}>`,
      replyTo: 'support.careerpluse@gmail.com',
      to: recipient,
      subject: payload.subject,
      html: fullHtml,
      text: fullText,
    });

    const finishedAt = new Date().toISOString();
    logRecord.status = 'PROVIDER_ACCEPTED';
    logRecord.providerReference = info.messageId || null;
    logRecord.lastAttemptAt = finishedAt;
    logRecord.nextRetryAt = null;
    logRecord.updatedAt = finishedAt;
    await adminDb.collection('emailLogs').doc(logId).update({
      status: 'PROVIDER_ACCEPTED',
      providerReference: logRecord.providerReference,
      lastAttemptAt: finishedAt,
      nextRetryAt: null,
      updatedAt: finishedAt,
    });

    return {
      configured: true,
      sent: true,
      logId,
      providerReference: logRecord.providerReference,
      message: 'Email accepted by configured SMTP provider (pending final inbox delivery).',
    };
  } catch (err) {
    const failedAt = new Date().toISOString();
    logRecord.status = 'FAILED';
    logRecord.failureReason = err instanceof Error ? err.message : 'SMTP transport error';
    logRecord.lastAttemptAt = failedAt;
    logRecord.nextRetryAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    logRecord.updatedAt = failedAt;
    await adminDb.collection('emailLogs').doc(logId).update({
      status: 'FAILED',
      failureReason: logRecord.failureReason,
      lastAttemptAt: failedAt,
      nextRetryAt: logRecord.nextRetryAt,
      updatedAt: failedAt,
    });

    return {
      configured: true,
      sent: false,
      logId,
      message: logRecord.failureReason,
    };
  }
}

export async function retryEmailLogById(logId: string): Promise<EmailSendResult> {
  const ref = adminDb.collection('emailLogs').doc(logId);
  const snap = await ref.get();
  if (!snap.exists) {
    return { configured: isEmailProviderConfigured(), sent: false, message: 'Email log not found.' };
  }
  const log = snap.data() as EmailDeliveryLogRecord;
  if (log.status === 'PROVIDER_ACCEPTED' || log.status === 'DELIVERED') {
    return {
      configured: isEmailProviderConfigured(),
      sent: true,
      logId,
      providerReference: log.providerReference,
      message: 'Email was already accepted by provider.',
    };
  }

  if (!isEmailProviderConfigured()) {
    return {
      configured: false,
      sent: false,
      logId,
      message: 'SMTP credentials are not configured yet; email remains queued.',
    };
  }

  const now = new Date().toISOString();
  const nextRetryCount = (log.retryCount || 0) + 1;

  try {
    const info = await sendViaSmtpWithFallback({
      from: `"${env.emailFromName}" <${env.emailFrom}>`,
      replyTo: 'support.careerpluse@gmail.com',
      to: log.recipientEmail,
      subject: log.subject,
      html: log.htmlBody || `<p>${escapeHtml(log.subject)}</p>`,
      text: log.textBody || log.subject,
    });

    await ref.update({
      status: 'PROVIDER_ACCEPTED',
      provider: env.emailProvider as EmailProviderType,
      providerReference: info.messageId || null,
      failureReason: null,
      retryCount: nextRetryCount,
      lastAttemptAt: now,
      nextRetryAt: null,
      updatedAt: now,
    });

    return {
      configured: true,
      sent: true,
      logId,
      providerReference: info.messageId || null,
      message: 'Retry accepted by configured SMTP provider.',
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'SMTP retry failed';
    const backoffMinutes = Math.min(60, 5 * Math.pow(2, nextRetryCount));
    await ref.update({
      status: 'FAILED',
      failureReason: reason,
      retryCount: nextRetryCount,
      lastAttemptAt: now,
      nextRetryAt: new Date(Date.now() + backoffMinutes * 60 * 1000).toISOString(),
      updatedAt: now,
    });
    return {
      configured: true,
      sent: false,
      logId,
      message: reason,
    };
  }
}

export async function processPendingEmailOutbox(maxItems = 20): Promise<{
  processed: number;
  accepted: number;
  failed: number;
}> {
  if (!isEmailProviderConfigured()) {
    return { processed: 0, accepted: 0, failed: 0 };
  }

  const snap = await adminDb.collection('emailLogs').orderBy('createdAt', 'desc').limit(100).get();
  const nowIso = new Date().toISOString();
  const candidates = snap.docs
    .map((d) => d.data() as EmailDeliveryLogRecord)
    .filter(
      (l) =>
        (l.status === 'QUEUED' || l.status === 'FAILED') &&
        (l.retryCount || 0) < 5 &&
        (!l.nextRetryAt || l.nextRetryAt <= nowIso)
    )
    .slice(0, maxItems);

  let accepted = 0;
  let failed = 0;
  for (const item of candidates) {
    const res = await retryEmailLogById(item.id);
    if (res.sent) accepted += 1;
    else failed += 1;
  }

  return { processed: candidates.length, accepted, failed };
}

export async function sendTemplatedEmail(params: {
  eventKey: EmailTemplateEvent;
  to: string;
  variables: Record<string, string>;
  candidateUid?: string | null;
  candidateId?: string | null;
  candidateName?: string | null;
  actionUrl?: string | null;
  actionLabel?: string | null;
  idempotencyKey?: string | null;
  metaRows?: Array<{ label: string; value: string }>;
}): Promise<EmailSendResult> {
  await ensureDefaultEmailTemplates();
  const snap = await adminDb.collection('emailTemplates').doc(params.eventKey).get();
  if (!snap.exists) {
    return { configured: isEmailProviderConfigured(), sent: false, message: 'Template not found' };
  }
  const tpl = snap.data() as EmailTemplateRecord;
  if (!tpl.active) {
    return { configured: isEmailProviderConfigured(), sent: false, message: 'Template is inactive' };
  }

  const portalUrl = resolveSafePortalUrl(params.actionUrl);
  const safeVars = {
    companyName: 'Heal Bharat Services LLP',
    portalUrl,
    ...params.variables,
  };

  const subject = renderSafeEmailTemplate(tpl.subject, safeVars, false);
  const html = renderSafeEmailTemplate(tpl.htmlBody, safeVars, true);
  const text = renderSafeEmailTemplate(tpl.textBody || tpl.htmlBody.replace(/<[^>]+>/g, ''), safeVars, false);

  return sendEmail({
    to: params.to,
    subject,
    html,
    text,
    templateId: tpl.id,
    eventKey: tpl.eventKey,
    candidateUid: params.candidateUid ?? null,
    candidateId: params.candidateId ?? params.variables.candidateId ?? null,
    candidateName: params.candidateName ?? params.variables.candidateName ?? null,
    actionUrl: portalUrl,
    actionLabel: params.actionLabel ?? null,
    idempotencyKey: params.idempotencyKey ?? null,
    metaRows: params.metaRows,
  });
}

export function buildWelcomeOnboardingGuideEmail(params: {
  candidateFullName: string;
  candidateId: string;
  candidateEmail: string;
  activationUrl: string;
}): { subject: string; html: string; text: string; safeActivationUrl: string; safeGuideUrl: string } {
  const safeName = escapeHtml(params.candidateFullName || 'Candidate');
  const safeCid = escapeHtml(params.candidateId);
  const safeEmail = escapeHtml(params.candidateEmail);
  const safeActivationUrl = resolveSafePortalUrl(params.activationUrl);
  const safeGuideUrl = resolveSafePortalUrl('/student/onboarding');
  const supportEmail = env.emailFrom || 'support.careerpluse@gmail.com';
  const subject = 'Welcome to Heal Bharat Services LLP | Your WorkDesk Account Is Ready';

  const dpSteps: Array<[string, string, boolean]> = [
    ['DP01', 'Review and Accept Your Offer Letter.', false],
    ['DP02', 'Read and Acknowledge Company Guidelines.', false],
    ['DP03', 'Review and Accept Terms & Conditions.', false],
    ['DP04', 'Upload Your Passport Photo and Masked Aadhaar or Accepted Alternative ID.', false],
    ['DP05', 'HR Document Verification. Wait for Admin approval.', true],
    ['DP06', 'Review and Sign the Confidentiality/NDA Agreement.', false],
    ['DP07', 'Review and Sign the Internship Agreement.', false],
    ['DP08', 'Read and Acknowledge Internship Completion & Exit Policies.', false],
    ['DP09', 'Review and Submit the Final Candidate Declaration.', false],
    ['DP10', 'Final HR Approval and Joining Confirmation.', true],
  ];

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F1F5F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F1F5F9;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:8px;overflow:hidden;">
          <tr>
            <td style="background-color:#10243B;padding:22px 26px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td>
                    <span style="display:inline-block;background-color:#2563EB;color:#FFFFFF;font-weight:700;font-size:13px;padding:6px 10px;border-radius:5px;letter-spacing:0.5px;">HB</span>
                    <span style="margin-left:10px;color:#FFFFFF;font-size:16px;font-weight:700;vertical-align:middle;">Heal Bharat Services LLP</span>
                  </td>
                  <td align="right" style="color:#CBD5E1;font-size:11px;font-weight:600;">Heal Bharat WorkDesk</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:26px;font-size:14px;line-height:1.6;color:#1E293B;">
              <p style="margin:0 0 12px 0;">Hello ${safeName},</p>
              <p style="margin:0 0 12px 0;">Welcome to <strong>Heal Bharat Services LLP</strong>!</p>
              <p style="margin:0 0 16px 0;">Your official candidate account has been created on <strong>Heal Bharat WorkDesk</strong>, our secure onboarding and document management platform.</p>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:16px 0;border:1px solid #E2E8F0;border-radius:6px;background-color:#F8FAFC;">
                <tr>
                  <td style="padding:9px 14px;font-size:12px;font-weight:600;color:#475569;border-bottom:1px solid #E2E8F0;width:38%;">Your Candidate ID</td>
                  <td style="padding:9px 14px;font-size:12px;font-weight:700;color:#10243B;border-bottom:1px solid #E2E8F0;">${safeCid}</td>
                </tr>
                <tr>
                  <td style="padding:9px 14px;font-size:12px;font-weight:600;color:#475569;">Registered Email</td>
                  <td style="padding:9px 14px;font-size:12px;color:#0F172A;">${safeEmail}</td>
                </tr>
              </table>

              <div style="margin:22px 0;">
                <a href="${escapeHtml(safeActivationUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:#2563EB;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:600;padding:12px 22px;border-radius:6px;margin-right:10px;margin-bottom:8px;">
                  Activate My WorkDesk Account
                </a>
                <a href="${escapeHtml(safeGuideUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:#FFFFFF;color:#10243B;text-decoration:none;font-size:13px;font-weight:600;padding:11px 18px;border:1px solid #CBD5E1;border-radius:6px;margin-bottom:8px;">
                  View Onboarding Guide
                </a>
              </div>

              <h3 style="margin:20px 0 6px 0;font-size:14px;color:#10243B;">STEP 1 — Activate Your Account</h3>
              <p style="margin:0 0 12px 0;font-size:13px;">Click the secure activation link in this email and set your password. Never share your password with anyone.</p>

              <h3 style="margin:16px 0 6px 0;font-size:14px;color:#10243B;">STEP 2 — Complete Your Profile</h3>
              <p style="margin:0 0 12px 0;font-size:13px;">Log in to Heal Bharat WorkDesk and fill in all mandatory personal, educational, and contact details.</p>

              <h3 style="margin:16px 0 6px 0;font-size:14px;color:#10243B;">STEP 3 — Wait for Your Offer Letter</h3>
              <p style="margin:0 0 12px 0;font-size:13px;">Once your profile is reviewed, HR will issue your official Offer Letter. You will receive an email notification when it is available.</p>

              <h3 style="margin:16px 0 8px 0;font-size:14px;color:#10243B;">STEP 4 — Follow DP01–DP10 in Order</h3>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:8px 0 14px 0;border:1px solid #E2E8F0;border-radius:6px;">
                ${dpSteps
                  .map(
                    ([code, desc, isHr]) =>
                      `<tr>
                        <td style="padding:8px 12px;font-size:12px;border-bottom:1px solid #E2E8F0;background-color:${isHr ? '#FFFBEB' : '#FFFFFF'};">
                          <strong style="color:#10243B;">${code}</strong> — ${escapeHtml(desc)}
                          ${isHr ? '<span style="display:inline-block;margin-left:6px;background-color:#FEF3C7;color:#92400E;font-size:10px;font-weight:700;padding:2px 6px;border-radius:4px;">HR APPROVAL</span>' : ''}
                        </td>
                      </tr>`
                  )
                  .join('')}
              </table>

              <div style="margin:14px 0;padding:12px 14px;border-left:4px solid #2563EB;background-color:#EFF6FF;border-radius:4px;font-size:12px;color:#1E3A8A;">
                <strong>IMPORTANT:</strong><br />
                Each step is unlocked only after the preceding step is successfully completed. You cannot skip ahead.<br />
                For <strong>DP05</strong> and <strong>DP10</strong>, no student action is needed while HR approval is pending.
              </div>

              <h3 style="margin:16px 0 6px 0;font-size:14px;color:#10243B;">STEP 5 — Monitor Your Dashboard</h3>
              <p style="margin:0 0 12px 0;font-size:13px;">Visit the &ldquo;My Onboarding&rdquo; page to see your current task, completed stages, locked steps, required actions and progress. You will receive new email notifications whenever HR issues, approves, rejects or requests an action from you.</p>

              <h3 style="margin:16px 0 6px 0;font-size:14px;color:#10243B;">STEP 6 — Get Support</h3>
              <p style="margin:0 0 6px 0;font-size:13px;">For help, use the Help &amp; Support section in WorkDesk or reply to <a href="mailto:${escapeHtml(supportEmail)}" style="color:#2563EB;text-decoration:none;">${escapeHtml(supportEmail)}</a>.</p>
            </td>
          </tr>
          <tr>
            <td style="background-color:#F8FAFC;border-top:1px solid #E2E8F0;padding:16px 26px;font-size:11px;color:#64748B;line-height:1.6;">
              <strong>Heal Bharat Services LLP</strong><br />
              <a href="https://healbharatservices.com" style="color:#2563EB;text-decoration:none;">https://healbharatservices.com</a> ·
              Portal: <a href="${escapeHtml(getPortalBaseUrl())}" style="color:#2563EB;text-decoration:none;">${escapeHtml(getPortalBaseUrl())}</a> ·
              Support: <a href="mailto:${escapeHtml(supportEmail)}" style="color:#2563EB;text-decoration:none;">${escapeHtml(supportEmail)}</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    `Hello ${params.candidateFullName || 'Candidate'},`,
    '',
    'Welcome to Heal Bharat Services LLP!',
    'Your official candidate account has been created on Heal Bharat WorkDesk, our secure onboarding and document management platform.',
    '',
    `Your Candidate ID: ${params.candidateId}`,
    `Registered Email: ${params.candidateEmail}`,
    '',
    `Activate My WorkDesk Account: ${safeActivationUrl}`,
    `View Onboarding Guide: ${safeGuideUrl}`,
    '',
    'STEP 1 — Activate Your Account',
    'Click the secure activation link in this email and set your password. Never share your password with anyone.',
    '',
    'STEP 2 — Complete Your Profile',
    'Log in to Heal Bharat WorkDesk and fill in all mandatory personal, educational, and contact details.',
    '',
    'STEP 3 — Wait for Your Offer Letter',
    'Once your profile is reviewed, HR will issue your official Offer Letter. You will receive an email notification when it is available.',
    '',
    'STEP 4 — Follow DP01–DP10 in Order',
    ...dpSteps.map(([code, desc]) => `${code} — ${desc}`),
    '',
    'IMPORTANT:',
    'Each step is unlocked only after the preceding step is successfully completed. You cannot skip ahead.',
    'For DP05 and DP10, no student action is needed while HR approval is pending.',
    '',
    'STEP 5 — Monitor Your Dashboard',
    'Visit the "My Onboarding" page to see your current task, completed stages, locked steps, required actions and progress.',
    '',
    'STEP 6 — Get Support',
    `For help, use the Help & Support section in WorkDesk or reply to ${supportEmail}.`,
    '',
    'Heal Bharat Services LLP',
    'https://healbharatservices.com',
  ].join('\n');

  return { subject, html, text, safeActivationUrl, safeGuideUrl };
}

export async function sendWelcomeOnboardingEmail(params: {
  candidateUid: string;
  candidateId: string;
  candidateEmail: string;
  candidateFullName?: string;
  activationUrl: string;
  idempotencyKey: string;
}): Promise<EmailSendResult> {
  const built = buildWelcomeOnboardingGuideEmail({
    candidateFullName: params.candidateFullName || params.candidateId,
    candidateId: params.candidateId,
    candidateEmail: params.candidateEmail,
    activationUrl: params.activationUrl,
  });

  return sendEmail({
    to: params.candidateEmail,
    subject: built.subject,
    html: built.html,
    text: built.text,
    templateId: 'STUDENT_ACCOUNT_INVITATION',
    eventKey: 'STUDENT_ACCOUNT_INVITATION',
    candidateUid: params.candidateUid,
    candidateId: params.candidateId,
    candidateName: params.candidateFullName || params.candidateId,
    actionUrl: '/student/login',
    idempotencyKey: params.idempotencyKey,
    skipBrandWrapper: true,
  });
}
