import { z } from 'zod';
import {
  INTERVIEW_PERMISSIONS,
  INTERVIEW_RECOMMENDATIONS,
  INTERVIEW_TYPES,
} from './interviewConstants.js';

const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;
const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
const meetCodeRegex = /^\/[a-z]{3}-[a-z]{4}-[a-z]{3}\/?$/i;

export function isValidGoogleMeetUrl(raw: string): boolean {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'https:') return false;
    if (url.hostname.toLowerCase() !== 'meet.google.com') return false;
    if (url.username || url.password || url.port) return false;
    return meetCodeRegex.test(url.pathname);
  } catch {
    return false;
  }
}

export const googleMeetLinkSchema = z
  .string()
  .trim()
  .refine(
    isValidGoogleMeetUrl,
    'Enter a valid HTTPS Google Meet link (e.g., https://meet.google.com/abc-defg-hij).'
  );

export const scheduleInterviewSchema = z.object({
  candidateName: z.string().trim().min(2, 'Candidate full name is required').max(120),
  candidateEmail: z.string().trim().toLowerCase().email('Valid candidate email is required'),
  candidatePhone: z.string().trim().max(25).optional().nullable(),
  position: z.string().trim().min(2, 'Position / Internship role is required').max(120),
  department: z.string().trim().max(100).optional().nullable(),
  interviewType: z.enum(INTERVIEW_TYPES),
  interviewRound: z.string().trim().max(60).optional().nullable(),
  interviewDate: z.string().trim().regex(dateRegex, 'Date must be in YYYY-MM-DD format'),
  interviewStartTime: z.string().trim().regex(timeRegex, 'Start time must be in HH:mm format'),
  durationMinutes: z.coerce
    .number()
    .int()
    .refine((v) => [15, 30, 45, 60].includes(v), 'Duration must be 15, 30, 45, or 60 minutes'),
  timeZone: z.string().trim().min(2).max(60).default('Asia/Kolkata'),
  interviewerName: z.string().trim().min(2, 'Interviewer name is required').max(120),
  interviewerEmail: z
    .union([
      z.string().trim().toLowerCase().email('Valid interviewer email is required'),
      z.literal(''),
      z.null(),
    ])
    .optional()
    .transform((v) => (v ? v : null)),
  assignedHrUid: z.string().trim().max(128).optional().nullable(),
  googleMeetLink: googleMeetLinkSchema,
  additionalInstructions: z.string().trim().max(2000).optional().nullable(),
  internalNotes: z.string().trim().max(2000).optional().nullable(),
  idempotencyKey: z.string().trim().max(120).optional(),
});

export const rescheduleInterviewSchema = z.object({
  interviewDate: z.string().trim().regex(dateRegex, 'Date must be in YYYY-MM-DD format'),
  interviewStartTime: z.string().trim().regex(timeRegex, 'Start time must be in HH:mm format'),
  durationMinutes: z.coerce
    .number()
    .int()
    .refine((v) => [15, 30, 45, 60].includes(v), 'Duration must be 15, 30, 45, or 60 minutes'),
  timeZone: z.string().trim().min(2).max(60).default('Asia/Kolkata'),
  googleMeetLink: googleMeetLinkSchema.optional(),
  reason: z.string().trim().max(500).optional().nullable(),
});

export const cancelInterviewSchema = z.object({
  reason: z.string().trim().min(3, 'Cancellation reason is required').max(500),
});

export const completeInterviewSchema = z.object({
  outcome: z.enum(['INTERVIEW_COMPLETED', 'NO_SHOW']).default('INTERVIEW_COMPLETED'),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const interviewFeedbackSchema = z.object({
  technicalKnowledge: z.coerce.number().int().min(1).max(5),
  communicationSkills: z.coerce.number().int().min(1).max(5),
  problemSolving: z.coerce.number().int().min(1).max(5),
  projectKnowledge: z.coerce.number().int().min(1).max(5),
  overallRating: z.coerce.number().int().min(1).max(5),
  interviewerFeedback: z.string().trim().min(3, 'Interviewer feedback is required').max(3000),
  internalRemarks: z.string().trim().max(2000).optional().nullable(),
  recommendation: z.enum(INTERVIEW_RECOMMENDATIONS),
});

export const interviewDecisionSchema = z.object({
  decision: z.enum(['SELECTED', 'REJECTED', 'ON_HOLD']),
  sendEmail: z.boolean().default(true),
  overrideBeforeCompletion: z.boolean().default(false),
  overrideReason: z.string().trim().max(500).optional().nullable(),
});

export const createOnboardingFromInterviewSchema = z.object({
  confirmCreateAccount: z.literal(true, {
    errorMap: () => ({ message: 'Explicit Admin confirmation is required to create an onboarding account.' }),
  }),
  temporaryPassword: z
    .string()
    .min(10, 'Temporary password must be at least 10 characters')
    .max(128),
  requirePasswordChange: z.boolean().default(true),
});

export const createHrStaffSchema = z.object({
  fullName: z.string().trim().min(2, 'HR full name is required').max(120),
  email: z.string().trim().toLowerCase().email('Valid official email is required'),
  designation: z.string().trim().min(2, 'Designation is required').max(100),
  permissions: z
    .array(z.enum(INTERVIEW_PERMISSIONS))
    .min(1, 'Select at least one interview permission'),
});

export const updateHrStaffSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  designation: z.string().trim().min(2).max(100).optional(),
  permissions: z.array(z.enum(INTERVIEW_PERMISSIONS)).min(1).optional(),
});
