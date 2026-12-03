export const INTERVIEW_TYPES = ['TECHNICAL', 'HR', 'GENERAL', 'FINAL'] as const;
export type InterviewType = (typeof INTERVIEW_TYPES)[number];

export const INTERVIEW_DURATIONS = [15, 30, 45, 60] as const;
export type InterviewDuration = (typeof INTERVIEW_DURATIONS)[number];

export const INTERVIEW_STATUSES = [
  'DRAFT',
  'SCHEDULED',
  'RESCHEDULED',
  'INTERVIEW_COMPLETED',
  'RESULT_PENDING',
  'SELECTED',
  'REJECTED',
  'ON_HOLD',
  'CANCELLED',
  'NO_SHOW',
] as const;
export type InterviewStatus = (typeof INTERVIEW_STATUSES)[number];

export const INTERVIEW_RESULTS = ['PENDING', 'SELECTED', 'REJECTED', 'ON_HOLD'] as const;
export type InterviewResult = (typeof INTERVIEW_RESULTS)[number];

export const INTERVIEW_RECOMMENDATIONS = ['STRONG_HIRE', 'HIRE', 'HOLD', 'NO_HIRE'] as const;
export type InterviewRecommendation = (typeof INTERVIEW_RECOMMENDATIONS)[number];

export const INTERVIEW_EMAIL_EVENTS = [
  'INTERVIEW_INVITATION',
  'INTERVIEW_RESCHEDULED',
  'INTERVIEW_CANCELLED',
  'INTERVIEW_REMINDER',
  'INTERVIEW_SELECTED',
  'INTERVIEW_REJECTED',
  'INTERVIEW_ON_HOLD',
] as const;
export type InterviewEmailEvent = (typeof INTERVIEW_EMAIL_EVENTS)[number];

export const INTERVIEW_PERMISSIONS = [
  'interviews.view',
  'interviews.create',
  'interviews.edit',
  'interviews.reschedule',
  'interviews.cancel',
  'interviews.feedback',
  'interviews.finalize_result',
  'interviews.email_history.view',
  'interviews.email_resend',
] as const;
export type InterviewPermission = (typeof INTERVIEW_PERMISSIONS)[number];

export const INTERVIEW_PERMISSION_PRESETS: Record<
  'HR_RECRUITER' | 'SENIOR_HR' | 'HR_MANAGER',
  { label: string; permissions: InterviewPermission[] }
> = {
  HR_RECRUITER: {
    label: 'HR Recruiter',
    permissions: [
      'interviews.view',
      'interviews.create',
      'interviews.edit',
      'interviews.reschedule',
    ],
  },
  SENIOR_HR: {
    label: 'Senior HR',
    permissions: [
      'interviews.view',
      'interviews.create',
      'interviews.edit',
      'interviews.feedback',
      'interviews.finalize_result',
    ],
  },
  HR_MANAGER: {
    label: 'HR Manager',
    permissions: [...INTERVIEW_PERMISSIONS],
  },
};

export const INTERVIEW_AUDIT_EVENT_TYPES = [
  'GOOGLE_CALENDAR_CONNECTED',
  'GOOGLE_CALENDAR_DISCONNECTED',
  'INTERVIEW_SCHEDULED',
  'INTERVIEW_INVITATION_RESENT',
  'INTERVIEW_RESCHEDULED',
  'INTERVIEW_CANCELLED',
  'INTERVIEW_COMPLETED',
  'INTERVIEW_MARKED_NO_SHOW',
  'INTERVIEW_FEEDBACK_RECORDED',
  'INTERVIEW_DECISION_SELECTED',
  'INTERVIEW_DECISION_REJECTED',
  'INTERVIEW_DECISION_ON_HOLD',
  'INTERVIEW_CONVERTED_TO_ONBOARDING',
  'HR_STAFF_CREATED',
  'HR_STAFF_UPDATED',
  'HR_STAFF_PERMISSIONS_UPDATED',
  'HR_STAFF_ACTIVATED',
  'HR_STAFF_SUSPENDED',
  'HR_STAFF_ACCESS_REVOKED',
  'HR_STAFF_PASSWORD_RESET_SENT',
] as const;
export type InterviewAuditEventType = (typeof INTERVIEW_AUDIT_EVENT_TYPES)[number];
