import type {
  AccountSetupStatus,
  OnboardingStatus,
  SetupStep,
} from './constants.js';
import { PASSWORD_POLICY } from './constants.js';
import type { CandidateRecord, UserRecord } from './types.js';

export function calculateProfileCompletion(candidate: Partial<CandidateRecord>): number {
  const p = candidate.personalInformation ?? {};
  const a = candidate.addressInformation ?? {};
  const e = candidate.educationalInformation ?? {};
  const pr = candidate.professionalInformation ?? {};

  const requiredChecks: boolean[] = [
    Boolean(p.firstName?.trim()),
    Boolean(p.lastName?.trim()),
    Boolean(p.fullLegalName?.trim()),
    Boolean(p.mobileNumber?.trim()),
    Boolean(a.addressLine1?.trim()),
    Boolean(a.city?.trim()),
    Boolean(a.district?.trim()),
    Boolean(a.state?.trim()),
    Boolean(a.country?.trim()),
    Boolean(a.pinCode?.trim()),
    Boolean(e.collegeName?.trim()),
    Boolean(e.degree?.trim()),
    Boolean(e.branch?.trim()),
    Boolean(e.currentAcademicYear?.trim()),
    Boolean(e.semester?.trim()),
    Boolean(e.admissionYear),
    Boolean(e.expectedGraduationYear),
    Boolean(e.enrollmentNumber?.trim()),
    Boolean(pr.technicalSkills && pr.technicalSkills.length > 0),
    Boolean(pr.professionalIntro && pr.professionalIntro.trim().length >= 20),
  ];

  const completed = requiredChecks.filter(Boolean).length;
  return Math.round((completed / requiredChecks.length) * 100);
}

export function resolveSetupStep(user: Pick<UserRecord, 'emailVerified' | 'mustChangePassword' | 'profileCompleted'>): SetupStep {
  if (!user.emailVerified) return 'VERIFY_EMAIL';
  if (user.mustChangePassword) return 'CHANGE_PASSWORD';
  if (!user.profileCompleted) return 'CREATE_PROFILE';
  return 'COMPLETED';
}

export function resolveAccountSetupStatus(
  user: Pick<UserRecord, 'firstLoginCompleted' | 'emailVerified' | 'mustChangePassword' | 'profileCompleted'>
): AccountSetupStatus {
  if (!user.firstLoginCompleted && !user.emailVerified) return 'ACCOUNT_CREATED';
  if (!user.emailVerified) return 'EMAIL_VERIFICATION_PENDING';
  if (user.mustChangePassword) return 'PASSWORD_CHANGE_PENDING';
  if (!user.profileCompleted) return 'PROFILE_INCOMPLETE';
  return 'PROFILE_COMPLETED';
}

const ALLOWED_ONBOARDING_TRANSITIONS: Record<OnboardingStatus, OnboardingStatus[]> = {
  LOCKED: ['AWAITING_ASSIGNMENT'],
  AWAITING_ASSIGNMENT: ['NOT_STARTED', 'IN_PROGRESS', 'WITHDRAWN', 'DECLINED'],
  NOT_STARTED: ['IN_PROGRESS', 'WITHDRAWN', 'DECLINED'],
  IN_PROGRESS: ['UNDER_REVIEW', 'ACTION_REQUIRED', 'COMPLETED', 'WITHDRAWN'],
  UNDER_REVIEW: ['ACTION_REQUIRED', 'COMPLETED', 'IN_PROGRESS'],
  ACTION_REQUIRED: ['IN_PROGRESS', 'UNDER_REVIEW', 'WITHDRAWN'],
  COMPLETED: [],
  WITHDRAWN: [],
  DECLINED: [],
};

export function canTransitionOnboardingStatus(
  from: OnboardingStatus,
  to: OnboardingStatus
): boolean {
  if (from === to) return true;
  return ALLOWED_ONBOARDING_TRANSITIONS[from]?.includes(to) ?? false;
}

export function evaluatePasswordStrength(password: string): {
  score: number;
  label: 'Weak' | 'Fair' | 'Good' | 'Strong';
  checks: {
    minLength: boolean;
    uppercase: boolean;
    lowercase: boolean;
    number: boolean;
    specialChar: boolean;
  };
} {
  const checks = {
    minLength: password.length >= PASSWORD_POLICY.minLength,
    uppercase: /[A-Z]/.test(password),
    lowercase: /[a-z]/.test(password),
    number: /[0-9]/.test(password),
    specialChar: /[^A-Za-z0-9]/.test(password),
  };

  const passed = Object.values(checks).filter(Boolean).length;
  let label: 'Weak' | 'Fair' | 'Good' | 'Strong' = 'Weak';
  if (passed >= 5) label = 'Strong';
  else if (passed >= 4) label = 'Good';
  else if (passed >= 3) label = 'Fair';

  return {
    score: passed,
    label,
    checks,
  };
}

export function formatCandidateDisplayName(candidate: Partial<CandidateRecord>): string {
  const p = candidate.personalInformation;
  if (!p) return 'Profile Not Completed';
  if (p.fullLegalName?.trim()) return p.fullLegalName.trim();
  const combined = [p.firstName, p.middleName, p.lastName].filter(Boolean).join(' ').trim();
  return combined || 'Profile Not Completed';
}
