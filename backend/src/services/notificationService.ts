import crypto from 'node:crypto';
import type { EmailTemplateEvent, NotificationRecord, NotificationType } from '@workdesk/shared';
import { adminDb } from '../config/firebase.js';
import { sendEmail, sendTemplatedEmail } from './emailService.js';

export interface CreateNotificationInput {
  recipientUid: string;
  type: NotificationType;
  title: string;
  message: string;
  actionUrl?: string;
}

export async function createNotification(
  input: CreateNotificationInput
): Promise<NotificationRecord> {
  const id = crypto.randomUUID();
  const notification: NotificationRecord = {
    id,
    recipientUid: input.recipientUid,
    type: input.type,
    title: input.title,
    message: input.message,
    read: false,
    ...(input.actionUrl ? { actionUrl: input.actionUrl } : {}),
    createdAt: new Date().toISOString(),
    readAt: null,
  };

  await adminDb.collection('notifications').doc(id).set(notification);
  return notification;
}

export async function notifyAdmins(input: Omit<CreateNotificationInput, 'recipientUid'>): Promise<void> {
  try {
    const adminUsersSnap = await adminDb.collection('users').where('role', '==', 'ADMIN').get();
    await Promise.all(
      adminUsersSnap.docs.map((doc) =>
        createNotification({
          recipientUid: doc.id,
          type: input.type,
          title: input.title,
          message: input.message,
          ...(input.actionUrl ? { actionUrl: input.actionUrl } : {}),
        })
      )
    );
  } catch (err) {
    console.warn('Failed to create admin in-app notifications:', err);
  }
}

export async function sendCandidateEventEmailSafe(params: {
  candidateUid: string;
  eventKey: EmailTemplateEvent;
  variables?: Record<string, string>;
  actionUrl?: string | null;
  actionLabel?: string | null;
  idempotencyKey?: string | null;
  metaRows?: Array<{ label: string; value: string }>;
}): Promise<void> {
  try {
    const [userDoc, candDoc] = await Promise.all([
      adminDb.collection('users').doc(params.candidateUid).get(),
      adminDb.collection('candidates').doc(params.candidateUid).get(),
    ]);
    const userData = userDoc.data() || {};
    const candData = candDoc.data() || {};
    const email = (userData.email || candData.email || '') as string;
    if (!email) return;

    const candidateName = (candData.fullName ||
      (candData.personalInformation as { fullLegalName?: string } | undefined)?.fullLegalName ||
      userData.displayName ||
      'Candidate') as string;
    const candidateId = (candData.candidateId || '') as string;

    await sendTemplatedEmail({
      eventKey: params.eventKey,
      to: email,
      candidateUid: params.candidateUid,
      candidateId,
      candidateName,
      actionUrl: params.actionUrl,
      actionLabel: params.actionLabel,
      idempotencyKey: params.idempotencyKey,
      metaRows: params.metaRows,
      variables: {
        candidateName,
        candidateId,
        ...params.variables,
      },
    });
  } catch (err) {
    console.warn(`Non-blocking candidate email failure (${params.eventKey}):`, err);
  }
}

export async function sendAdminEventEmailSafe(params: {
  subject: string;
  html: string;
  text: string;
  eventKey: string;
  candidateUid?: string | null;
}): Promise<void> {
  try {
    const adminUsersSnap = await adminDb.collection('users').where('role', '==', 'ADMIN').get();
    const adminEmails = adminUsersSnap.docs
      .map((d) => String(d.data()?.email || '').trim())
      .filter(Boolean);
    const recipients = adminEmails.length > 0 ? adminEmails : ['support.careerpluse@gmail.com'];

    await Promise.all(
      recipients.map((to) =>
        sendEmail({
          to,
          subject: params.subject,
          html: params.html,
          text: params.text,
          eventKey: params.eventKey,
          candidateUid: params.candidateUid ?? null,
        })
      )
    );
  } catch (err) {
    console.warn(`Non-blocking admin email failure (${params.eventKey}):`, err);
  }
}
