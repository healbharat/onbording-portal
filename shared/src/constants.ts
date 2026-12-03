export const APP_ROLES = ['ADMIN', 'INTERVIEW_HR', 'STUDENT'] as const;
export type AppRole = (typeof APP_ROLES)[number];

export const ACCOUNT_STATUSES = ['ACTIVE', 'DISABLED', 'ARCHIVED'] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const ACCOUNT_SETUP_STATUSES = [
  'ACCOUNT_CREATED',
  'EMAIL_VERIFICATION_PENDING',
  'PASSWORD_CHANGE_PENDING',
  'PROFILE_INCOMPLETE',
  'PROFILE_COMPLETED',
] as const;
export type AccountSetupStatus = (typeof ACCOUNT_SETUP_STATUSES)[number];

export const PROFILE_STATUSES = [
  'NOT_STARTED',
  'DRAFT',
  'SUBMITTED',
  'COMPLETED',
  'UPDATE_REQUIRED',
] as const;
export type ProfileStatus = (typeof PROFILE_STATUSES)[number];

export const ONBOARDING_STATUSES = [
  'LOCKED',
  'AWAITING_ASSIGNMENT',
  'NOT_STARTED',
  'IN_PROGRESS',
  'UNDER_REVIEW',
  'ACTION_REQUIRED',
  'COMPLETED',
  'WITHDRAWN',
  'DECLINED',
] as const;
export type OnboardingStatus = (typeof ONBOARDING_STATUSES)[number];

export const SETUP_STEPS = [
  'VERIFY_EMAIL',
  'CHANGE_PASSWORD',
  'CREATE_PROFILE',
  'REVIEW_SUBMIT',
  'COMPLETED',
] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

export const DEPARTMENT_STATUSES = ['ACTIVE', 'ARCHIVED'] as const;
export type DepartmentStatus = (typeof DEPARTMENT_STATUSES)[number];

export const BATCH_STATUSES = ['UPCOMING', 'ACTIVE', 'COMPLETED', 'ARCHIVED'] as const;
export type BatchStatus = (typeof BATCH_STATUSES)[number];

export const INTERNSHIP_TYPES = ['FULL_TIME', 'PART_TIME', 'REMOTE', 'HYBRID', 'PROJECT_BASED'] as const;
export type InternshipType = (typeof INTERNSHIP_TYPES)[number];

export const INTERNSHIP_MODES = ['ONSITE', 'REMOTE', 'HYBRID'] as const;
export type InternshipMode = (typeof INTERNSHIP_MODES)[number];

export const STIPEND_TYPES = ['PAID', 'UNPAID', 'PERFORMANCE_BASED'] as const;
export type StipendType = (typeof STIPEND_TYPES)[number];

export const INDIAN_STATES_AND_UTS = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Andaman and Nicobar Islands',
  'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Jammu and Kashmir',
  'Ladakh',
  'Lakshadweep',
  'Puducherry',
] as const;

export const SUGGESTED_DEPARTMENTS = [
  { name: 'Software Development', code: 'ENG-SD' },
  { name: 'Artificial Intelligence', code: 'ENG-AI' },
  { name: 'Cybersecurity', code: 'SEC-CS' },
  { name: 'UI/UX Design', code: 'DES-UX' },
  { name: 'Digital Marketing', code: 'MKT-DM' },
  { name: 'Human Resources', code: 'OPS-HR' },
  { name: 'Business Development', code: 'BIZ-BD' },
  { name: 'Operations', code: 'OPS-GEN' },
  { name: 'Quality Assurance', code: 'ENG-QA' },
  { name: 'Research & Development', code: 'RND-CORE' },
] as const;

export const PASSWORD_POLICY = {
  minLength: 10,
  requireUppercase: true,
  requireLowercase: true,
  requireNumber: true,
  requireSpecialChar: true,
} as const;

export const DEFAULT_COMPANY_SETTINGS = {
  companyLegalName: 'Heal Bharat Services LLP',
  displayName: 'Heal Bharat WorkDesk',
  llpin: 'ACR-1569',
  logoUrl: '',
  companyWebsite: 'https://healbharatservices.com',
  officialEmail: 'healbharatofficial@gmail.com',
  supportEmail: 'healbharatofficial@gmail.com',
  hrEmail: 'healbharatofficial@gmail.com',
  contactNumber: '',
  registeredOfficeAddress: 'Gat No 21 Karab Road, Ram Krishna Nagar, Bhadgaon, Jalgaon - 424105, Maharashtra, India',
  companyDescription:
    'Heal Bharat Services LLP is a technology collaboration and custom software development company delivering scalable digital products, enterprise solutions, and practical engineering internships.',
  primaryBrandColor: '#10243B',
  secondaryBrandColor: '#2563EB',
  footerCopyright: '© 2026 Heal Bharat Services LLP. All rights reserved.',
  privacyPolicyUrl: 'https://healbharatservices.com',
  termsConditionsUrl: 'https://healbharatservices.com',
  companyGuidelinesUrl: '',
  internshipPolicyUrl: '',
  supportUrl: 'https://healbharatservices.com',
  requireDateOfBirth: true,
  requireAddress: true,
  requireEmergencyContact: false,
} as const;

export const NOTIFICATION_TYPES = [
  'ACCOUNT_CREATED',
  'WELCOME',
  'EMAIL_VERIFICATION_REMINDER',
  'PASSWORD_CHANGE_REMINDER',
  'PROFILE_COMPLETION_REMINDER',
  'PROFILE_SUBMITTED',
  'DEPARTMENT_ASSIGNED',
  'BATCH_ASSIGNED',
  'ACCOUNT_STATUS_UPDATED',
  'GENERAL',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const AUDIT_EVENT_TYPES = [
  'ADMIN_ACCOUNT_PROVISIONED',
  'CANDIDATE_ACCOUNT_CREATED',
  'STUDENT_FIRST_LOGIN',
  'EMAIL_VERIFIED',
  'PASSWORD_CHANGED',
  'PASSWORD_RESET_REQUESTED',
  'ADMIN_PASSWORD_RESET',
  'PROFILE_DRAFT_SAVED',
  'PROFILE_SUBMITTED',
  'PROFILE_UPDATED',
  'EMAIL_UPDATED',
  'DEPARTMENT_CREATED',
  'DEPARTMENT_UPDATED',
  'DEPARTMENT_ARCHIVED',
  'DEPARTMENT_ASSIGNED',
  'BATCH_CREATED',
  'BATCH_UPDATED',
  'BATCH_ARCHIVED',
  'BATCH_ASSIGNED',
  'CANDIDATE_ADMIN_INFO_UPDATED',
  'ACCOUNT_ACTIVATED',
  'ACCOUNT_DEACTIVATED',
  'SESSIONS_REVOKED',
  'INVITATION_CREATED',
  'COMPANY_SETTINGS_UPDATED',
] as const;
export type AuditEventType = (typeof AUDIT_EVENT_TYPES)[number];
