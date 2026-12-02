import crypto from 'node:crypto';
import {
  EMAIL_TEMPLATE_EVENTS,
  renderSafeEmailTemplate,
  type EmailDeliveryLogRecord,
  type EmailProviderType,
  type EmailTemplateEvent,
  type EmailTemplateRecord,
} from '@workdesk/shared';
import nodemailer from 'nodemailer';
import { env, isEmailProviderConfigured } from '../config/env.js';
import { adminDb } from '../config/firebase.js';

export interface EmailSendResult {
  configured: boolean;
  sent: boolean;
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
}

const DEFAULT_TEMPLATES: Record<EmailTemplateEvent, { name: string; subject: string; body: string }> = {
  STUDENT_ACCOUNT_INVITATION: {
    name: 'Student Account Invitation',
    subject: 'Welcome to {{companyName}} — Your WorkDesk Account ({{candidateId}})',
    body: '<p>Hello,</p><p>Your candidate account (<strong>{{candidateId}}</strong>) has been provisioned on Heal Bharat WorkDesk. Sign in at <a href="{{portalUrl}}">{{portalUrl}}</a> using the temporary credentials shared securely by your administrator.</p>',
  },
  EMAIL_VERIFICATION: {
    name: 'Email Verification',
    subject: 'Verify your email address — {{companyName}}',
    body: '<p>Hello {{candidateName}},</p><p>Please verify your registered email address in Heal Bharat WorkDesk to proceed with your account setup.</p>',
  },
  PASSWORD_RESET: {
    name: 'Password Reset',
    subject: 'Password Reset Request — {{companyName}}',
    body: '<p>Hello {{candidateName}},</p><p>A password reset was requested for your WorkDesk account. Visit <a href="{{portalUrl}}">{{portalUrl}}</a> if you initiated this request.</p>',
  },
  PROFILE_COMPLETION_REMINDER: {
    name: 'Profile Completion Reminder',
    subject: 'Action Required: Complete your candidate profile ({{candidateId}})',
    body: '<p>Hello {{candidateName}},</p><p>Please complete and submit your candidate profile at <a href="{{portalUrl}}">{{portalUrl}}</a>.</p>',
  },
  PROFILE_SUBMISSION_CONFIRMATION: {
    name: 'Profile Submission Confirmation',
    subject: 'Profile Submitted Successfully — {{companyName}}',
    body: '<p>Hello {{candidateName}},</p><p>Your candidate profile ({{candidateId}}) has been submitted. Our HR team will assign your onboarding workflow shortly.</p>',
  },
  WORKFLOW_ASSIGNED: {
    name: 'Onboarding Workflow Assigned',
    subject: 'Onboarding Workflow Assigned — {{companyName}}',
    body: '<p>Hello {{candidateName}},</p><p>Your DP01–DP10 onboarding workflow has been assigned. Log in at <a href="{{portalUrl}}">{{portalUrl}}</a> to begin.</p>',
  },
  OFFER_LETTER_ISSUED: {
    name: 'Offer Letter Issued',
    subject: 'Internship Offer Letter Issued — {{designation}}',
    body: '<p>Hello {{candidateName}},</p><p>Your internship offer letter for <strong>{{designation}}</strong> is ready for review at <a href="{{portalUrl}}">{{portalUrl}}</a>.</p>',
  },
  OFFER_ACCEPTANCE_CONFIRMATION: {
    name: 'Offer Acceptance Confirmation',
    subject: 'Offer Letter Accepted — {{companyName}}',
    body: '<p>Hello {{candidateName}},</p><p>Thank you for accepting your internship offer. Please continue with your remaining onboarding steps.</p>',
  },
  OFFER_EXPIRY_REMINDER: {
    name: 'Offer Expiry Reminder',
    subject: 'Reminder: Your Offer Letter expires on {{dueDate}}',
    body: '<p>Hello {{candidateName}},</p><p>Your offer letter is due for response by <strong>{{dueDate}}</strong>.</p>',
  },
  PENDING_TASK_REMINDER: {
    name: 'Pending Onboarding Task Reminder',
    subject: 'Reminder: Pending Onboarding Task ({{taskName}})',
    body: '<p>Hello {{candidateName}},</p><p>Please complete <strong>{{taskName}}</strong> at <a href="{{portalUrl}}">{{portalUrl}}</a>.</p>',
  },
  DOCUMENT_UPLOAD_CONFIRMATION: {
    name: 'Document Upload Confirmation',
    subject: 'Documents Submitted for Verification — {{companyName}}',
    body: '<p>Hello {{candidateName}},</p><p>Your mandatory documents have been submitted and are now queued for HR verification.</p>',
  },
  DOCUMENT_REJECTED: {
    name: 'Document Rejected',
    subject: 'Action Required: Document Rejected ({{taskName}})',
    body: '<p>Hello {{candidateName}},</p><p>Your document could not be verified. Reason: {{rejectionReason}}. Please upload a corrected document at <a href="{{portalUrl}}">{{portalUrl}}</a>.</p>',
  },
  DOCUMENT_REUPLOAD_REQUEST: {
    name: 'Document Re-upload Request',
    subject: 'Re-upload Requested: {{taskName}}',
    body: '<p>Hello {{candidateName}},</p><p>HR requested a re-upload: {{rejectionReason}}.</p>',
  },
  DOCUMENT_VERIFICATION_COMPLETED: {
    name: 'Document Verification Completed',
    subject: 'All Mandatory Documents Verified — {{companyName}}',
    body: '<p>Hello {{candidateName}},</p><p>All your mandatory documents have been verified. You may now proceed to agreement signing.</p>',
  },
  NDA_SIGNING_REMINDER: {
    name: 'NDA Signing Reminder',
    subject: 'Action Required: Sign Confidentiality & NDA Agreement',
    body: '<p>Hello {{candidateName}},</p><p>Please review and electronically sign your NDA at <a href="{{portalUrl}}">{{portalUrl}}</a>.</p>',
  },
  AGREEMENT_SIGNING_REMINDER: {
    name: 'Internship Agreement Signing Reminder',
    subject: 'Action Required: Sign Internship Agreement',
    body: '<p>Hello {{candidateName}},</p><p>Please review and sign your Internship Agreement at <a href="{{portalUrl}}">{{portalUrl}}</a>.</p>',
  },
  FINAL_DECLARATION_REMINDER: {
    name: 'Final Declaration Reminder',
    subject: 'Action Required: Submit Final Candidate Declaration (DP09)',
    body: '<p>Hello {{candidateName}},</p><p>Please submit your Final Candidate Declaration at <a href="{{portalUrl}}">{{portalUrl}}</a>.</p>',
  },
  FINAL_ONBOARDING_APPROVAL: {
    name: 'Final Onboarding Approval',
    subject: 'Congratulations! Your Onboarding Is Complete — {{companyName}}',
    body: '<p>Hello {{candidateName}},</p><p>Your onboarding has been approved by HR. Access your completion acknowledgement at <a href="{{portalUrl}}">{{portalUrl}}</a>.</p>',
  },
  JOINING_CONFIRMATION: {
    name: 'Joining Confirmation',
    subject: 'Joining Confirmation — {{designation}} ({{joiningDate}})',
    body: '<p>Hello {{candidateName}},</p><p>Your joining date is confirmed for <strong>{{joiningDate}}</strong> in {{department}}.</p>',
  },
  WITHDRAWAL_REQUEST_ACK: {
    name: 'Withdrawal Request Acknowledgement',
    subject: 'Withdrawal Request Received — {{companyName}}',
    body: '<p>Hello {{candidateName}},</p><p>Your formal withdrawal request has been recorded and is under HR review.</p>',
  },
  EXIT_CLEARANCE_UPDATE: {
    name: 'Exit Clearance Update',
    subject: 'Exit & Clearance Status Updated — {{companyName}}',
    body: '<p>Hello {{candidateName}},</p><p>There is an update on your exit and clearance record at <a href="{{portalUrl}}">{{portalUrl}}</a>.</p>',
  },
  SUPPORT_TICKET_RESPONSE: {
    name: 'Support Ticket Response',
    subject: 'Update on Support Ticket — {{companyName}}',
    body: '<p>Hello {{candidateName}},</p><p>An administrator has replied to your support ticket. View it at <a href="{{portalUrl}}">{{portalUrl}}</a>.</p>',
  },
};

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

export async function sendEmail(payload: EmailPayload): Promise<EmailSendResult> {
  const logId = crypto.randomUUID();
  const now = new Date().toISOString();
  const provider = (env.emailProvider || 'NONE') as EmailProviderType;

  const logRecord: EmailDeliveryLogRecord = {
    id: logId,
    recipientEmail: payload.to,
    templateId: payload.templateId || 'CUSTOM',
    eventKey: payload.eventKey || 'CUSTOM',
    subject: payload.subject,
    provider,
    providerReference: null,
    status: 'QUEUED',
    retryCount: 0,
    failureReason: null,
    candidateUid: payload.candidateUid ?? null,
    createdAt: now,
    updatedAt: now,
  };

  if (!isEmailProviderConfigured()) {
    logRecord.status = 'CANCELLED';
    logRecord.failureReason = 'Email provider is not configured in environment variables.';
    await adminDb.collection('emailLogs').doc(logId).set(logRecord);
    return {
      configured: false,
      sent: false,
      logId,
      message:
        'Email delivery provider is not configured. Configure EMAIL_PROVIDER and SMTP credentials to send automated emails.',
    };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: env.smtpHost,
      port: env.smtpPort,
      secure: env.smtpSecure,
      auth: {
        user: env.smtpUser,
        pass: env.smtpPass,
      },
    });

    const info = await transporter.sendMail({
      from: `"${env.emailFromName}" <${env.emailFrom}>`,
      to: payload.to,
      subject: payload.subject,
      html: payload.html,
      text: payload.text,
    });

    logRecord.status = 'PROVIDER_ACCEPTED';
    logRecord.providerReference = info.messageId || null;
    logRecord.updatedAt = new Date().toISOString();
    await adminDb.collection('emailLogs').doc(logId).set(logRecord);

    return {
      configured: true,
      sent: true,
      logId,
      providerReference: logRecord.providerReference,
      message: 'Email accepted by configured SMTP provider.',
    };
  } catch (err) {
    logRecord.status = 'FAILED';
    logRecord.failureReason = err instanceof Error ? err.message : 'SMTP transport error';
    logRecord.updatedAt = new Date().toISOString();
    await adminDb.collection('emailLogs').doc(logId).set(logRecord);

    return {
      configured: true,
      sent: false,
      logId,
      message: logRecord.failureReason,
    };
  }
}

export async function sendTemplatedEmail(params: {
  eventKey: EmailTemplateEvent;
  to: string;
  variables: Record<string, string>;
  candidateUid?: string | null;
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

  const safeVars = {
    companyName: 'Heal Bharat Services LLP',
    portalUrl: env.appBaseUrl,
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
  });
}
