import type {
  EmailDeliveryStatus,
  EmailProviderType,
  EmailTemplateEvent,
  ExitStatus,
  PrivacyRequestStatus,
  PrivacyRequestType,
  ReminderType,
  TicketCategory,
  TicketPriority,
  TicketStatus,
} from './phase3Constants.js';

export interface ExportJobRecord {
  id: string;
  requestedByUid: string;
  candidateUids: string[];
  exportType: 'SINGLE_CANDIDATE_ZIP' | 'BULK_ZIP';
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'EXPIRED';
  progressPercentage: number;
  storagePath: string | null;
  fileSizeBytes: number | null;
  sha256: string | null;
  errorMessage?: string;
  expiresAt: string;
  createdAt: string;
  completedAt: string | null;
}

export interface DocumentVerificationTokenRecord {
  token: string; // Cryptographically random token (never sequential)
  documentReference: string;
  documentType: string;
  documentTitle: string;
  issuingOrganization: string;
  candidateUid: string;
  version: number;
  sha256: string;
  status: 'VALID' | 'REVOKED' | 'SUPERSEDED';
  issuedAt: string;
  revokedAt: string | null;
  revokedBy: string | null;
  revokeReason?: string;
}

export interface EmailTemplateRecord {
  id: string;
  eventKey: EmailTemplateEvent;
  name: string;
  subject: string;
  htmlBody: string;
  textBody: string;
  active: boolean;
  isDefault: boolean;
  updatedBy: string;
  updatedAt: string;
}

export interface EmailDeliveryLogRecord {
  id: string;
  recipientEmail: string;
  templateId: string;
  eventKey: string;
  subject: string;
  provider: EmailProviderType;
  providerReference: string | null;
  status: EmailDeliveryStatus;
  retryCount: number;
  failureReason: string | null;
  candidateUid: string | null;
  candidateId?: string | null;
  candidateName?: string | null;
  idempotencyKey?: string | null;
  htmlBody?: string;
  textBody?: string;
  actionUrl?: string | null;
  nextRetryAt?: string | null;
  lastAttemptAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReminderRuleRecord {
  id: string;
  reminderType: ReminderType;
  title: string;
  description: string;
  active: boolean;
  delayHours: number;
  frequencyHours: number;
  maxReminders: number;
  sendEmail: boolean;
  sendInApp: boolean;
  escalateToAdmin: boolean;
  updatedBy: string;
  updatedAt: string;
}

export interface ReminderJobRecord {
  id: string;
  ruleId: string;
  reminderType: ReminderType;
  candidateUid: string;
  status: 'PENDING' | 'SENT' | 'FAILED' | 'CANCELLED';
  attempts: number;
  lastError: string | null;
  scheduledAt: string;
  sentAt: string | null;
}

export interface ClearanceChecklistItem {
  key: string;
  label: string;
  completed: boolean;
  verifiedByUid: string | null;
  verifiedAt: string | null;
  notes: string;
}

export interface ExitClearanceRecord {
  id: string;
  candidateUid: string;
  candidateId: string;
  candidateName: string;
  designation: string;
  departmentName: string;
  batchName: string;
  reason: string;
  requestedExitDate: string;
  effectiveExitDate: string | null;
  explanation: string;
  pendingResponsibilities: string;
  handoverDetails: string;
  status: ExitStatus;
  assignedAdminUid: string | null;
  adminRemarks: string;
  checklist: ClearanceChecklistItem[];
  acknowledgementPdfPath: string | null;
  acknowledgementSha256: string | null;
  createdAt: string;
  updatedAt: string;
  closedAt: string | null;
}

export interface SupportTicketRecord {
  id: string;
  ticketNumber: string; // HB-TKT-YYYY-000001
  requesterUid: string;
  candidateId: string | null;
  subject: string;
  category: TicketCategory;
  description: string;
  priority: TicketPriority;
  status: TicketStatus;
  assignedAdminUid: string | null;
  attachmentStoragePath: string | null;
  attachmentFileName: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
}

export interface SupportTicketMessage {
  id: string;
  ticketId: string;
  senderUid: string;
  senderRole: 'ADMIN' | 'STUDENT';
  body: string;
  isInternalNote: boolean; // Never exposed to students
  attachmentStoragePath: string | null;
  attachmentFileName: string | null;
  createdAt: string;
}

export interface PrivacyRequestRecord {
  id: string;
  candidateUid: string;
  candidateId: string;
  requestType: PrivacyRequestType;
  details: string;
  status: PrivacyRequestStatus;
  legalHold: boolean;
  retentionNotes: string;
  reviewedByUid: string | null;
  adminRemarks: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface SystemSettingsFullRecord {
  id: string;
  defaultTimezone: string;
  dateFormat: string;
  defaultOnboardingDeadlineDays: number;
  defaultOfferExpiryDays: number;
  maxUploadSizeMb: number;
  allowedDocumentTypes: string[];
  tempPasswordExpiryHours: number;
  requireMfaForAdminsInProd: boolean;
  downloadUrlExpiryMinutes: number;
  activeEmailProvider: EmailProviderType;
  emailSenderName: string;
  emailSenderAddress: string;
  emailReplyTo: string;
  candidateRecordRetentionDays: number;
  rejectedDocumentRetentionDays: number;
  archivedAccountRetentionDays: number;
  exportExpiryHours: number;
  auditLogRetentionDays: number;
  supportAttachmentRetentionDays: number;
  backupRetentionDays: number;
  updatedBy: string;
  updatedAt: string;
}

export interface AdminRolePermissionConfig {
  id: string;
  roleKey: string;
  displayName: string;
  description: string;
  permissions: string[];
  updatedAt: string;
}
