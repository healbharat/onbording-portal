import crypto from 'node:crypto';
import type {
  AppRole,
  AuditEventType,
  AuditLogRecord,
  InterviewAuditEventType,
  Phase2AuditEventType,
  Phase3AuditEventType,
} from '@workdesk/shared';
import { adminDb } from '../config/firebase.js';

const SENSITIVE_KEYS = new Set([
  'password',
  'temporarypassword',
  'newpassword',
  'currentpassword',
  'token',
  'idtoken',
  'refreshtoken',
  'secret',
  'privatekey',
  'apikey',
]);

function sanitizeMetadata(input: Record<string, unknown>): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (SENSITIVE_KEYS.has(key.toLowerCase())) {
      sanitized[key] = '[REDACTED]';
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      sanitized[key] = sanitizeMetadata(value as Record<string, unknown>);
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
}

export interface CreateAuditLogInput {
  eventType:
    | AuditEventType
    | Phase2AuditEventType
    | Phase3AuditEventType
    | InterviewAuditEventType;
  actorUid: string;
  actorRole: AppRole | 'SYSTEM';
  targetUid?: string | null;
  action: string;
  result?: 'SUCCESS' | 'FAILURE';
  requestId: string;
  metadata?: Record<string, unknown>;
}

export async function recordAuditLog(input: CreateAuditLogInput): Promise<AuditLogRecord> {
  const id = crypto.randomUUID();
  const record: AuditLogRecord = {
    id,
    eventType: input.eventType,
    actorUid: input.actorUid,
    actorRole: input.actorRole,
    targetUid: input.targetUid ?? null,
    action: input.action,
    result: input.result ?? 'SUCCESS',
    requestId: input.requestId,
    metadata: sanitizeMetadata(input.metadata ?? {}),
    timestamp: new Date().toISOString(),
  };

  await adminDb.collection('auditLogs').doc(id).set(record);
  return record;
}
