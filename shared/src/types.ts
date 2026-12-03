import type {
  AccountSetupStatus,
  AccountStatus,
  AppRole,
  AuditEventType,
  BatchStatus,
  DepartmentStatus,
  InternshipMode,
  InternshipType,
  NotificationType,
  OnboardingStatus,
  ProfileStatus,
  SetupStep,
  StipendType,
} from './constants.js';
import type { Phase2AuditEventType } from './phase2Constants.js';
import type { Phase3AuditEventType } from './phase3Constants.js';
import type { InterviewAuditEventType } from './interviewConstants.js';

export interface UserRecord {
  uid: string;
  email: string;
  role: AppRole;
  accountStatus: AccountStatus;
  accountSetupStatus: AccountSetupStatus;
  emailVerified: boolean;
  firstLoginCompleted: boolean;
  mustChangePassword: boolean;
  profileCompleted: boolean;
  permissions?: string[]; // Extensible granular permissions for Phase 2/3 & INTERVIEW_HR
  isSuperAdmin?: boolean;
  hrEmployeeId?: string;
  fullName?: string;
  designation?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  firstLoginAt: string | null;
  lastLoginAt: string | null;
  passwordChangedAt: string | null;
  profileCompletedAt: string | null;
}

export interface PersonalInformation {
  profilePhotoUrl: string;
  firstName: string;
  middleName?: string;
  lastName: string;
  fullLegalName: string;
  dateOfBirth?: string;
  gender?: 'MALE' | 'FEMALE' | 'NON_BINARY' | 'PREFER_NOT_TO_SAY' | '';
  mobileNumber: string;
  alternateMobileNumber?: string;
  registeredEmail: string;
  alternateEmail?: string;
}

export interface AddressInformation {
  addressLine1: string;
  addressLine2?: string;
  city: string;
  district: string;
  state: string;
  country: string;
  pinCode: string;
}

export interface EducationalInformation {
  collegeName: string;
  degree: string;
  branch: string;
  currentAcademicYear: string;
  semester: string;
  admissionYear: number;
  expectedGraduationYear: number;
  enrollmentNumber: string;
  collegeEmail?: string;
  cgpaOrPercentage?: string;
}

export interface ProfessionalInformation {
  technicalSkills: string[];
  nonTechnicalSkills: string[];
  careerInterests: string[];
  previousInternshipExperience?: string;
  linkedInUrl?: string;
  githubUrl?: string;
  portfolioUrl?: string;
  professionalIntro: string;
}

export interface EmergencyContact {
  contactPersonName?: string;
  relationship?: string;
  contactNumber?: string;
}

export interface AdministrativeInformation {
  designation?: string;
  departmentId?: string | null;
  departmentName?: string | null;
  batchId?: string | null;
  batchName?: string | null;
  reportingManager?: string;
  internshipType?: InternshipType | '';
  internshipMode?: InternshipMode | '';
  internshipStartDate?: string;
  internshipEndDate?: string;
  internshipDuration?: string;
  stipendType?: StipendType | '';
  stipendAmount?: number | null;
  internalNotes?: string; // Never exposed to students
}

export interface CandidateRecord {
  uid: string;
  candidateId: string; // HB-CAN-YYYY-000001
  personalInformation: Partial<PersonalInformation>;
  addressInformation: Partial<AddressInformation>;
  educationalInformation: Partial<EducationalInformation>;
  professionalInformation: Partial<ProfessionalInformation>;
  emergencyContact: Partial<EmergencyContact>;
  administrativeInformation: AdministrativeInformation;
  profileCompletionPercentage: number;
  profileStatus: ProfileStatus;
  onboardingStatus: OnboardingStatus;
  currentSetupStep: SetupStep;
  declarationAccepted: boolean;
  declarationAcceptedAt: string | null;
  departmentId: string | null;
  batchId: string | null;
  reverificationRequired?: boolean; // Phase 2 hook
  createdAt: string;
  updatedAt: string;
  submittedAt: string | null;
}

export interface DepartmentRecord {
  id: string;
  name: string;
  code: string;
  description: string;
  departmentHead: string;
  status: DepartmentStatus;
  activeCandidateCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface BatchRecord {
  id: string;
  name: string;
  code: string;
  departmentId: string;
  departmentName?: string;
  startDate: string;
  endDate: string;
  maxCandidates: number | null;
  coordinator: string;
  description: string;
  status: BatchStatus;
  defaultWorkflowId?: string | null; // Phase 2 hook
  candidateCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface CompanySettings {
  id: string;
  companyLegalName: string;
  displayName: string;
  llpin: string;
  logoUrl: string;
  companyWebsite: string;
  officialEmail: string;
  supportEmail: string;
  hrEmail: string;
  contactNumber: string;
  registeredOfficeAddress: string;
  companyDescription: string;
  primaryBrandColor: string;
  secondaryBrandColor: string;
  footerCopyright: string;
  privacyPolicyUrl: string;
  termsConditionsUrl: string;
  companyGuidelinesUrl: string;
  internshipPolicyUrl: string;
  supportUrl: string;
  requireDateOfBirth: boolean;
  requireAddress: boolean;
  requireEmergencyContact: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface NotificationRecord {
  id: string;
  recipientUid: string;
  type: NotificationType;
  title: string;
  message: string;
  read: boolean;
  actionUrl?: string;
  createdAt: string;
  readAt: string | null;
}

export interface AuditLogRecord {
  id: string;
  eventType:
    | AuditEventType
    | Phase2AuditEventType
    | Phase3AuditEventType
    | InterviewAuditEventType;
  actorUid: string;
  actorRole: AppRole | 'SYSTEM';
  targetUid: string | null;
  action: string;
  result: 'SUCCESS' | 'FAILURE';
  requestId: string;
  metadata: Record<string, unknown>;
  timestamp: string;
}

export interface AccountInvitation {
  id: string;
  uid: string;
  email: string;
  candidateId: string;
  status: 'PENDING' | 'SENT' | 'ACCEPTED' | 'EXPIRED' | 'NOT_CONFIGURED';
  deliveryConfigured: boolean;
  expiresAt: string;
  createdBy: string;
  createdAt: string;
  sentAt: string | null;
}

export interface SystemSettings {
  id: string;
  tempPasswordExpiryHours: number;
  requireMfaForAdminsInProd: boolean;
  emailProviderConfigured: boolean;
  updatedAt: string;
}

// ============================================================================
// Phase 2 & Phase 3 Extensible Schema Interfaces (Types Only - Not Populated)
// ============================================================================

export interface WorkflowDefinition {
  id: string;
  name: string;
  description: string;
  departmentId?: string | null;
  steps: Array<{ order: number; taskId: string; required: boolean }>;
  status: 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
  createdAt: string;
  updatedAt: string;
}

export interface OnboardingTaskTemplate {
  id: string;
  code: string; // e.g., DP01 - DP10
  title: string;
  description: string;
  category: string;
  isMandatory: boolean;
  createdAt: string;
}

export interface CandidateTaskRecord {
  id: string;
  candidateUid: string;
  workflowId: string;
  taskTemplateId: string;
  status: 'PENDING' | 'IN_PROGRESS' | 'SUBMITTED' | 'APPROVED' | 'REJECTED';
  dueDate: string | null;
  completedAt: string | null;
}

export interface OfferLetterRecord {
  id: string;
  candidateUid: string;
  templateId: string;
  status: 'DRAFT' | 'ISSUED' | 'ACCEPTED' | 'DECLINED';
  issuedAt: string | null;
  respondedAt: string | null;
}

export interface DocumentRecord {
  id: string;
  candidateUid: string;
  documentType: string;
  storagePath: string;
  status: 'PENDING' | 'VERIFIED' | 'REJECTED';
  uploadedAt: string;
}

// Phase 2 DocumentVerificationRecord, PolicyRecord, and PolicyAcceptanceRecord
// are defined in ./phase2Types.ts

export interface AgreementRecord {
  id: string;
  candidateUid: string;
  agreementType: 'INTERNSHIP_AGREEMENT' | 'NDA' | 'POLICY_ACKNOWLEDGEMENT';
  version: string;
  status: 'PENDING' | 'SIGNED' | 'VOIDED';
  createdAt: string;
}

export interface SignatureRecord {
  id: string;
  agreementId: string;
  signerUid: string;
  signedAt: string;
  ipHash: string;
}

// PolicyRecord and PolicyAcceptanceRecord moved to ./phase2Types.ts

export interface EmailLogRecord {
  id: string;
  recipientEmail: string;
  template: string;
  status: 'QUEUED' | 'SENT' | 'FAILED' | 'SKIPPED_NOT_CONFIGURED';
  createdAt: string;
}

// SupportTicketRecord moved to ./phase3Types.ts

export interface ExitRequestRecord {
  id: string;
  candidateUid: string;
  reason: string;
  requestedLastDay: string;
  status: 'REQUESTED' | 'CLEARANCE_IN_PROGRESS' | 'COMPLETED';
  createdAt: string;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
  meta?: {
    page?: number;
    limit?: number;
    total?: number;
    totalPages?: number;
    requestId?: string;
  };
}
