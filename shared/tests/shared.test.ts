import { describe, expect, it } from 'vitest';
import {
  addressInfoSchema,
  calculateProfileCompletion,
  canTransitionOnboardingStatus,
  evaluatePasswordStrength,
  personalInfoSchema,
  resolveSetupStep,
} from '../src/index.js';

describe('Shared Domain Logic & Validation', () => {
  it('calculates profile completion using required fields only', () => {
    expect(calculateProfileCompletion({})).toBe(0);

    const completeRequiredOnly = {
      personalInformation: {
        firstName: 'Aarav',
        lastName: 'Sharma',
        fullLegalName: 'Aarav Sharma',
        mobileNumber: '9876543210',
      },
      addressInformation: {
        addressLine1: '12 MG Road',
        city: 'Pune',
        district: 'Pune',
        state: 'Maharashtra',
        country: 'India',
        pinCode: '411001',
      },
      educationalInformation: {
        collegeName: 'COEP Technological University',
        degree: 'B.Tech',
        branch: 'Computer Engineering',
        currentAcademicYear: '3rd Year',
        semester: 'Semester 6',
        admissionYear: 2023,
        expectedGraduationYear: 2027,
        enrollmentNumber: 'COEP2023001',
      },
      professionalInformation: {
        technicalSkills: ['TypeScript', 'React'],
        professionalIntro: 'Passionate full stack engineering student building enterprise web apps.',
      },
    };

    expect(calculateProfileCompletion(completeRequiredOnly)).toBe(100);
  });

  it('validates Indian PIN codes and mobile numbers', () => {
    const validAddr = addressInfoSchema.safeParse({
      addressLine1: 'Gat No 21 Karab Road',
      city: 'Bhadgaon',
      district: 'Jalgaon',
      state: 'Maharashtra',
      country: 'India',
      pinCode: '424105',
    });
    expect(validAddr.success).toBe(true);

    const invalidPin = addressInfoSchema.safeParse({
      addressLine1: 'Gat No 21 Karab Road',
      city: 'Bhadgaon',
      district: 'Jalgaon',
      state: 'Maharashtra',
      country: 'India',
      pinCode: '01234',
    });
    expect(invalidPin.success).toBe(false);

    const invalidMobile = personalInfoSchema.safeParse({
      firstName: 'Aarav',
      lastName: 'Sharma',
      fullLegalName: 'Aarav Sharma',
      mobileNumber: '12345',
    });
    expect(invalidMobile.success).toBe(false);
  });

  it('enforces controlled onboarding status transitions', () => {
    expect(canTransitionOnboardingStatus('LOCKED', 'AWAITING_ASSIGNMENT')).toBe(true);
    expect(canTransitionOnboardingStatus('LOCKED', 'COMPLETED')).toBe(false);
    expect(canTransitionOnboardingStatus('AWAITING_ASSIGNMENT', 'IN_PROGRESS')).toBe(true);
    expect(canTransitionOnboardingStatus('COMPLETED', 'IN_PROGRESS')).toBe(false);
  });

  it('resolves mandatory setup steps in strict order', () => {
    expect(
      resolveSetupStep({ emailVerified: false, mustChangePassword: true, profileCompleted: false })
    ).toBe('VERIFY_EMAIL');
    expect(
      resolveSetupStep({ emailVerified: true, mustChangePassword: true, profileCompleted: false })
    ).toBe('CHANGE_PASSWORD');
    expect(
      resolveSetupStep({ emailVerified: true, mustChangePassword: false, profileCompleted: false })
    ).toBe('CREATE_PROFILE');
    expect(
      resolveSetupStep({ emailVerified: true, mustChangePassword: false, profileCompleted: true })
    ).toBe('COMPLETED');
  });

  it('evaluates password strength accurately', () => {
    expect(evaluatePasswordStrength('weak').label).toBe('Weak');
    expect(evaluatePasswordStrength('StrongPass@2026').label).toBe('Strong');
  });
});
