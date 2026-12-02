export const EMAIL_PROVIDERS = [
  'NONE',
  'GMAIL',
  'GMAIL_WEBHOOK',
  'BREVO_API',
  'RESEND',
  'SMTP',
  'BREVO',
  'ZOHO_SMTP',
] as const;
export type EmailProviderType = (typeof EMAIL_PROVIDERS)[number];

export const EMAIL_DELIVERY_STATUSES = [
  'QUEUED',
  'PROCESSING',
  'PROVIDER_ACCEPTED',
  'DELIVERED',
  'FAILED',
  'BOUNCED',
  'CANCELLED',
] as const;
export type EmailDeliveryStatus = (typeof EMAIL_DELIVERY_STATUSES)[number];

export const EMAIL_TEMPLATE_EVENTS = [
  'STUDENT_ACCOUNT_INVITATION',
  'EMAIL_VERIFICATION',
  'PASSWORD_RESET',
  'PROFILE_COMPLETION_REMINDER',
  'PROFILE_SUBMISSION_CONFIRMATION',
  'WORKFLOW_ASSIGNED',
  'OFFER_LETTER_ISSUED',
  'OFFER_ACCEPTANCE_CONFIRMATION',
  'OFFER_EXPIRY_REMINDER',
  'PENDING_TASK_REMINDER',
  'DOCUMENT_UPLOAD_CONFIRMATION',
  'DOCUMENT_REJECTED',
  'DOCUMENT_REUPLOAD_REQUEST',
  'DOCUMENT_VERIFICATION_COMPLETED',
  'NDA_SIGNING_REMINDER',
  'AGREEMENT_SIGNING_REMINDER',
  'FINAL_DECLARATION_REMINDER',
  'FINAL_ONBOARDING_APPROVAL',
  'JOINING_CONFIRMATION',
  'WITHDRAWAL_REQUEST_ACK',
  'EXIT_CLEARANCE_UPDATE',
  'SUPPORT_TICKET_RESPONSE',
] as const;
export type EmailTemplateEvent = (typeof EMAIL_TEMPLATE_EVENTS)[number];

export const REMINDER_TYPES = [
  'YET_TO_LOGIN',
  'EMAIL_VERIFICATION_PENDING',
  'PASSWORD_CHANGE_PENDING',
  'PROFILE_INCOMPLETE',
  'OFFER_ACCEPTANCE_PENDING',
  'OFFER_EXPIRY_APPROACHING',
  'DOCUMENTS_NOT_UPLOADED',
  'DOCUMENT_REUPLOAD_REQUIRED',
  'DOCUMENT_VERIFICATION_PENDING_HR',
  'NDA_SIGNING_PENDING',
  'AGREEMENT_SIGNING_PENDING',
  'FINAL_DECLARATION_PENDING',
  'FINAL_HR_APPROVAL_PENDING',
  'JOINING_DATE_APPROACHING',
] as const;
export type ReminderType = (typeof REMINDER_TYPES)[number];

export const EXIT_STATUSES = [
  'REQUESTED',
  'UNDER_REVIEW',
  'HANDOVER_PENDING',
  'CLEARANCE_PENDING',
  'CLOSED',
  'WITHDRAWN_BY_CANDIDATE',
] as const;
export type ExitStatus = (typeof EXIT_STATUSES)[number];

export const TICKET_CATEGORIES = [
  'LOGIN_PROBLEM',
  'PASSWORD_PROBLEM',
  'PROFILE_CORRECTION',
  'OFFER_LETTER_ISSUE',
  'DOCUMENT_UPLOAD_ISSUE',
  'DOCUMENT_VERIFICATION_ISSUE',
  'AGREEMENT_SIGNING_ISSUE',
  'ONBOARDING_ISSUE',
  'INTERNSHIP_WITHDRAWAL',
  'GENERAL_HR_QUERY',
  'PRIVACY_DATA_REQUEST',
] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

export const TICKET_STATUSES = [
  'OPEN',
  'IN_PROGRESS',
  'WAITING_FOR_STUDENT',
  'RESOLVED',
  'CLOSED',
  'REOPENED',
] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const TICKET_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

export const PRIVACY_REQUEST_TYPES = [
  'DATA_ACCESS',
  'PROFILE_CORRECTION',
  'DATA_DELETION',
  'ACCOUNT_CLOSURE',
] as const;
export type PrivacyRequestType = (typeof PRIVACY_REQUEST_TYPES)[number];

export const PRIVACY_REQUEST_STATUSES = [
  'REQUESTED',
  'UNDER_REVIEW',
  'LEGAL_HOLD',
  'APPROVED',
  'COMPLETED',
  'REJECTED',
] as const;
export type PrivacyRequestStatus = (typeof PRIVACY_REQUEST_STATUSES)[number];

export const DEFAULT_CLEARANCE_CHECKLIST = [
  { key: 'project_handover', label: 'Project handover completed' },
  { key: 'source_code_handover', label: 'Source code & documentation handover' },
  { key: 'company_account_removal', label: 'Company account access removed' },
  { key: 'github_access_removal', label: 'GitHub repository access removed' },
  { key: 'software_access_removal', label: 'Internal software access removed' },
  { key: 'property_return', label: 'Company property returned (if applicable)' },
  { key: 'pending_documentation', label: 'Pending administrative documentation settled' },
  { key: 'final_hr_ack', label: 'Final HR acknowledgement issued' },
] as const;

export const PHASE3_AUDIT_EVENT_TYPES = [
  'RECORD_EXPORT_CREATED',
  'RECORD_EXPORT_DOWNLOADED',
  'QR_TOKEN_REVOKED',
  'EMAIL_SENT',
  'EMAIL_FAILED',
  'EMAIL_TEMPLATE_UPDATED',
  'REMINDER_RULE_UPDATED',
  'REMINDER_DISPATCHED',
  'EXIT_CLEARANCE_UPDATED',
  'EXIT_COMPLETED',
  'TICKET_CREATED',
  'TICKET_REPLIED',
  'TICKET_STATUS_UPDATED',
  'PRIVACY_REQUEST_CREATED',
  'PRIVACY_REQUEST_PROCESSED',
  'DATA_ANONYMIZED',
  'SYSTEM_SETTINGS_UPDATED',
  'ROLES_PERMISSIONS_UPDATED',
  'ONBOARDING_TEMPLATE_DRAFT_SAVED',
  'ONBOARDING_TEMPLATE_APPROVED',
  'ONBOARDING_SETUP_ACTIVATED',
  'ONBOARDING_MIGRATION_COMPLETED',
] as const;
export type Phase3AuditEventType = (typeof PHASE3_AUDIT_EVENT_TYPES)[number];
