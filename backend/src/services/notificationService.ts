import crypto from 'node:crypto';
import type { NotificationRecord, NotificationType } from '@workdesk/shared';
import { adminDb } from '../config/firebase.js';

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
