import type {
  InterviewPermission,
  InterviewRecommendation,
  InterviewResult,
  InterviewStatus,
  InterviewType,
} from './interviewConstants.js';

export interface HrStaffRecord {
  uid: string;
  hrEmployeeId: string; // e.g. HB-HR-2026-0001
  fullName: string;
  email: string;
  designation: string;
  role: 'INTERVIEW_HR';
  permissions: InterviewPermission[];
  accountStatus: 'ACTIVE' | 'DISABLED' | 'ARCHIVED';
  lastLoginAt: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface InterviewCandidateRecord {
  id: string;
  fullName: string;
  email: string;
  phoneNumber: string | null;
  latestInterviewId: string;
  createdAt: string;
  updatedAt: string;
}

export interface InterviewRecord {
  id: string;
  interviewId: string; // e.g. HB-INT-2026-000001
  applicantId: string;
  candidateName: string;
  candidateEmail: string;
  candidatePhone: string | null;
  position: string;
  department: string | null;
  interviewType: InterviewType;
  interviewRound: string | null;
  interviewDate: string; // YYYY-MM-DD
  interviewStartTime: string; // HH:mm
  durationMinutes: number;
  timeZone: string; // default Asia/Kolkata
  startIso: string;
  endIso: string;
  interviewerName: string;
  interviewerEmail: string | null;
  assignedHrUid?: string | null;
  assignedHrName?: string | null;
  additionalInstructions: string | null;
  internalNotes: string | null;
  googleCalendarEventId: string | null;
  googleMeetLink: string | null;
  googleOrganizerEmail: string | null;
  conferenceRequestId: string | null;
  status: InterviewStatus;
  finalResult: InterviewResult;
  emailStatus: string; // QUEUED | PROVIDER_ACCEPTED | DELIVERED | FAILED | NOT_SENT
  lastEmailLogId: string | null;
  lastEmailEvent: string | null;
  rescheduleCount: number;
  cancellationReason: string | null;
  overrideReason: string | null;
  resultFinalizedAt: string | null;
  resultFinalizedBy: string | null;
  convertedCandidateUid: string | null;
  convertedAt: string | null;
  idempotencyKey: string | null;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface InterviewFeedbackRecord {
  id: string;
  interviewDocId: string;
  interviewId: string;
  technicalKnowledge: number;
  communicationSkills: number;
  problemSolving: number;
  projectKnowledge: number;
  overallRating: number;
  interviewerFeedback: string;
  internalRemarks: string | null;
  recommendation: InterviewRecommendation;
  recordedBy: string;
  recordedAt: string;
  updatedAt: string;
}

export interface InterviewEventRecord {
  id: string;
  interviewDocId: string;
  interviewId: string;
  eventType: string;
  description: string;
  actorUid: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface GoogleCalendarConnectionStatus {
  oauthConfigured: boolean;
  connected: boolean;
  organizerEmail: string | null;
  connectedAt: string | null;
  connectedBy: string | null;
  scope: string | null;
}

export interface InterviewDashboardStats {
  total: number;
  scheduled: number;
  today: number;
  upcoming: number;
  completed: number;
  selected: number;
  rejected: number;
  onHold: number;
  cancelled: number;
}
