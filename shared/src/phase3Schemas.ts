import { z } from 'zod';
import {
  EMAIL_PROVIDERS,
  EXIT_STATUSES,
  PRIVACY_REQUEST_TYPES,
  REMINDER_TYPES,
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
} from './phase3Constants.js';

export const createExportJobSchema = z.object({
  candidateUids: z.array(z.string().trim().min(1)).min(1).max(100),
});

export const emailTemplateUpdateSchema = z.object({
  subject: z.string().trim().min(2).max(200),
  htmlBody: z.string().trim().min(5).max(50000),
  textBody: z.string().trim().max(50000).optional().default(''),
  active: z.boolean().default(true),
});

export const testEmailSchema = z.object({
  recipientEmail: z.string().trim().email(),
  eventKey: z.string().trim().min(1),
});

export const reminderRuleUpdateSchema = z.object({
  reminderType: z.enum(REMINDER_TYPES),
  active: z.boolean(),
  delayHours: z.coerce.number().int().min(1).max(720),
  frequencyHours: z.coerce.number().int().min(1).max(720),
  maxReminders: z.coerce.number().int().min(1).max(20),
  sendEmail: z.boolean(),
  sendInApp: z.boolean(),
  escalateToAdmin: z.boolean(),
});

export const studentExitRequestSchema = z.object({
  reason: z.string().trim().min(3).max(200),
  requestedExitDate: z.string().trim().min(1),
  explanation: z.string().trim().max(2000).optional().default(''),
  pendingResponsibilities: z.string().trim().max(2000).optional().default(''),
  handoverDetails: z.string().trim().max(2000).optional().default(''),
  declarationAccepted: z.literal(true, {
    errorMap: () => ({ message: 'Declaration confirmation is required' }),
  }),
});

export const adminExitUpdateSchema = z.object({
  status: z.enum(EXIT_STATUSES).optional(),
  effectiveExitDate: z.string().trim().nullable().optional(),
  adminRemarks: z.string().trim().max(2000).optional(),
  checklistUpdates: z
    .array(
      z.object({
        key: z.string().trim().min(1),
        completed: z.boolean(),
        notes: z.string().trim().max(500).optional().default(''),
      })
    )
    .optional(),
});

export const createSupportTicketSchema = z.object({
  subject: z.string().trim().min(3).max(200),
  category: z.enum(TICKET_CATEGORIES),
  description: z.string().trim().min(10).max(5000),
  priority: z.enum(TICKET_PRIORITIES).default('MEDIUM'),
});

export const replySupportTicketSchema = z.object({
  body: z.string().trim().min(1).max(5000),
  isInternalNote: z.boolean().default(false),
});

export const updateSupportTicketSchema = z.object({
  status: z.enum(TICKET_STATUSES).optional(),
  priority: z.enum(TICKET_PRIORITIES).optional(),
  assignedAdminUid: z.string().trim().nullable().optional(),
});

export const createPrivacyRequestSchema = z.object({
  requestType: z.enum(PRIVACY_REQUEST_TYPES),
  details: z.string().trim().min(10).max(3000),
});

export const processPrivacyRequestSchema = z.object({
  status: z.enum(['UNDER_REVIEW', 'LEGAL_HOLD', 'APPROVED', 'COMPLETED', 'REJECTED']),
  legalHold: z.boolean().optional(),
  retentionNotes: z.string().trim().max(2000).optional(),
  adminRemarks: z.string().trim().max(2000).optional(),
  confirmDeletion: z.boolean().optional(),
});

export const systemSettingsFullSchema = z.object({
  defaultTimezone: z.string().trim().min(2).default('Asia/Kolkata'),
  dateFormat: z.string().trim().min(2).default('DD-MMM-YYYY'),
  defaultOnboardingDeadlineDays: z.coerce.number().int().min(1).max(365).default(14),
  defaultOfferExpiryDays: z.coerce.number().int().min(1).max(90).default(7),
  maxUploadSizeMb: z.coerce.number().int().min(1).max(25).default(5),
  allowedDocumentTypes: z.array(z.string()).min(1).default(['application/pdf', 'image/jpeg', 'image/png']),
  tempPasswordExpiryHours: z.coerce.number().int().min(1).max(720).default(72),
  requireMfaForAdminsInProd: z.boolean().default(true),
  downloadUrlExpiryMinutes: z.coerce.number().int().min(1).max(1440).default(15),
  activeEmailProvider: z.enum(EMAIL_PROVIDERS).default('NONE'),
  emailSenderName: z.string().trim().max(120).default('Heal Bharat WorkDesk'),
  emailSenderAddress: z.string().trim().max(160).default(''),
  emailReplyTo: z.string().trim().max(160).default(''),
  candidateRecordRetentionDays: z.coerce.number().int().min(30).max(3650).default(1095),
  rejectedDocumentRetentionDays: z.coerce.number().int().min(7).max(365).default(90),
  archivedAccountRetentionDays: z.coerce.number().int().min(30).max(3650).default(730),
  exportExpiryHours: z.coerce.number().int().min(1).max(168).default(24),
  auditLogRetentionDays: z.coerce.number().int().min(90).max(3650).default(1825),
  supportAttachmentRetentionDays: z.coerce.number().int().min(30).max(1825).default(365),
  backupRetentionDays: z.coerce.number().int().min(7).max(3650).default(90),
});
