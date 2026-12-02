import { z } from 'zod';
import {
  ACCOUNT_STATUSES,
  BATCH_STATUSES,
  DEPARTMENT_STATUSES,
  INDIAN_STATES_AND_UTS,
  INTERNSHIP_MODES,
  INTERNSHIP_TYPES,
  PASSWORD_POLICY,
  STIPEND_TYPES,
} from './constants.js';

const indianMobileRegex = /^(?:\+91[\s-]?)?[6-9]\d{9}$/;
const indianPinRegex = /^[1-9][0-9]{5}$/;
const urlOptionalSchema = z
  .string()
  .trim()
  .refine((val) => val === '' || /^https?:\/\/.+/.test(val), {
    message: 'Must be a valid URL starting with http:// or https://',
  })
  .optional()
  .default('');

export const passwordSchema = z
  .string()
  .min(PASSWORD_POLICY.minLength, `Password must be at least ${PASSWORD_POLICY.minLength} characters`)
  .refine((val) => !PASSWORD_POLICY.requireUppercase || /[A-Z]/.test(val), {
    message: 'Password must contain at least one uppercase letter',
  })
  .refine((val) => !PASSWORD_POLICY.requireLowercase || /[a-z]/.test(val), {
    message: 'Password must contain at least one lowercase letter',
  })
  .refine((val) => !PASSWORD_POLICY.requireNumber || /[0-9]/.test(val), {
    message: 'Password must contain at least one number',
  })
  .refine((val) => !PASSWORD_POLICY.requireSpecialChar || /[^A-Za-z0-9]/.test(val), {
    message: 'Password must contain at least one special character',
  });

export const createCandidateSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please enter a valid email address'),
  temporaryPassword: passwordSchema,
  requirePasswordChange: z.boolean().default(true),
  sendInvitation: z.boolean().default(false),
  accountStatus: z.enum(['ACTIVE', 'DISABLED']).default('ACTIVE'),
});

export const personalInfoSchema = z.object({
  profilePhotoUrl: z.string().trim().optional().default(''),
  firstName: z.string().trim().min(2, 'First name must be at least 2 characters').max(80),
  middleName: z.string().trim().max(80).optional().default(''),
  lastName: z.string().trim().min(1, 'Last name is required').max(80),
  fullLegalName: z.string().trim().min(2, 'Full legal name is required').max(180),
  dateOfBirth: z.string().trim().optional().default(''),
  gender: z
    .enum(['MALE', 'FEMALE', 'NON_BINARY', 'PREFER_NOT_TO_SAY', ''])
    .optional()
    .default(''),
  mobileNumber: z
    .string()
    .trim()
    .regex(indianMobileRegex, 'Enter a valid 10-digit Indian mobile number'),
  alternateMobileNumber: z
    .string()
    .trim()
    .refine((val) => val === '' || indianMobileRegex.test(val), {
      message: 'Enter a valid 10-digit Indian mobile number',
    })
    .optional()
    .default(''),
  registeredEmail: z.string().trim().email().optional(),
  alternateEmail: z
    .string()
    .trim()
    .refine((val) => val === '' || z.string().email().safeParse(val).success, {
      message: 'Enter a valid alternate email address',
    })
    .optional()
    .default(''),
});

export const addressInfoSchema = z.object({
  addressLine1: z.string().trim().min(3, 'Address Line 1 is required').max(200),
  addressLine2: z.string().trim().max(200).optional().default(''),
  city: z.string().trim().min(2, 'City is required').max(100),
  district: z.string().trim().min(2, 'District is required').max(100),
  state: z.enum(INDIAN_STATES_AND_UTS, {
    errorMap: () => ({ message: 'Select a valid Indian State or Union Territory' }),
  }),
  country: z.string().trim().min(2).max(80).default('India'),
  pinCode: z.string().trim().regex(indianPinRegex, 'Enter a valid 6-digit Indian PIN code'),
});

export const educationalInfoSchema = z.object({
  collegeName: z.string().trim().min(2, 'College / University name is required').max(200),
  degree: z.string().trim().min(2, 'Degree / Qualification is required').max(120),
  branch: z.string().trim().min(2, 'Branch / Specialization is required').max(120),
  currentAcademicYear: z.string().trim().min(1, 'Current academic year is required').max(40),
  semester: z.string().trim().min(1, 'Semester is required').max(40),
  admissionYear: z.coerce
    .number()
    .int()
    .min(2000, 'Invalid admission year')
    .max(2035, 'Invalid admission year'),
  expectedGraduationYear: z.coerce
    .number()
    .int()
    .min(2020, 'Invalid graduation year')
    .max(2040, 'Invalid graduation year'),
  enrollmentNumber: z.string().trim().min(2, 'College enrollment number is required').max(80),
  collegeEmail: z
    .string()
    .trim()
    .refine((val) => val === '' || z.string().email().safeParse(val).success, {
      message: 'Enter a valid college email address',
    })
    .optional()
    .default(''),
  cgpaOrPercentage: z.string().trim().max(20).optional().default(''),
});

export const professionalInfoSchema = z.object({
  technicalSkills: z.array(z.string().trim().min(1)).min(1, 'Add at least one technical skill'),
  nonTechnicalSkills: z.array(z.string().trim().min(1)).optional().default([]),
  careerInterests: z.array(z.string().trim().min(1)).optional().default([]),
  previousInternshipExperience: z.string().trim().max(1500).optional().default(''),
  linkedInUrl: urlOptionalSchema,
  githubUrl: urlOptionalSchema,
  portfolioUrl: urlOptionalSchema,
  professionalIntro: z
    .string()
    .trim()
    .min(20, 'Professional introduction must be at least 20 characters')
    .max(1000),
});

export const emergencyContactSchema = z.object({
  contactPersonName: z.string().trim().max(120).optional().default(''),
  relationship: z.string().trim().max(60).optional().default(''),
  contactNumber: z
    .string()
    .trim()
    .refine((val) => val === '' || indianMobileRegex.test(val), {
      message: 'Enter a valid 10-digit mobile number',
    })
    .optional()
    .default(''),
});

export const studentProfileDraftSchema = z.object({
  personalInformation: personalInfoSchema.partial().optional(),
  addressInformation: addressInfoSchema.partial().optional(),
  educationalInformation: educationalInfoSchema.partial().optional(),
  professionalInformation: professionalInfoSchema.partial().optional(),
  emergencyContact: emergencyContactSchema.partial().optional(),
});

export const studentProfileSubmitSchema = z.object({
  personalInformation: personalInfoSchema,
  addressInformation: addressInfoSchema,
  educationalInformation: educationalInfoSchema,
  professionalInformation: professionalInfoSchema,
  emergencyContact: emergencyContactSchema.optional().default({}),
  declarationAccepted: z.literal(true, {
    errorMap: () => ({ message: 'You must accept the accuracy declaration to submit' }),
  }),
});

export const studentProfileUpdateSchema = z.object({
  personalInformation: personalInfoSchema.partial().optional(),
  addressInformation: addressInfoSchema.partial().optional(),
  educationalInformation: educationalInfoSchema.partial().optional(),
  professionalInformation: professionalInfoSchema.partial().optional(),
  emergencyContact: emergencyContactSchema.partial().optional(),
});

export const adminCandidateUpdateSchema = z.object({
  designation: z.string().trim().max(120).optional().default(''),
  departmentId: z.string().trim().nullable().optional(),
  batchId: z.string().trim().nullable().optional(),
  reportingManager: z.string().trim().max(120).optional().default(''),
  internshipType: z.enum([...INTERNSHIP_TYPES, '']).optional().default(''),
  internshipMode: z.enum([...INTERNSHIP_MODES, '']).optional().default(''),
  internshipStartDate: z.string().trim().max(30).optional().default(''),
  internshipEndDate: z.string().trim().max(30).optional().default(''),
  internshipDuration: z.string().trim().max(60).optional().default(''),
  stipendType: z.enum([...STIPEND_TYPES, '']).optional().default(''),
  stipendAmount: z.number().nonnegative().nullable().optional(),
  internalNotes: z.string().trim().max(2000).optional().default(''),
});

export const departmentSchema = z.object({
  name: z.string().trim().min(2, 'Department name is required').max(120),
  code: z
    .string()
    .trim()
    .min(2, 'Department code is required')
    .max(20)
    .transform((v) => v.toUpperCase()),
  description: z.string().trim().max(500).optional().default(''),
  departmentHead: z.string().trim().max(120).optional().default(''),
  status: z.enum(DEPARTMENT_STATUSES).default('ACTIVE'),
});

export const batchSchema = z.object({
  name: z.string().trim().min(2, 'Batch name is required').max(120),
  code: z
    .string()
    .trim()
    .min(2, 'Batch code is required')
    .max(30)
    .transform((v) => v.toUpperCase()),
  departmentId: z.string().trim().min(1, 'Department is required'),
  startDate: z.string().trim().min(1, 'Start date is required'),
  endDate: z.string().trim().min(1, 'End date is required'),
  maxCandidates: z.coerce.number().int().positive().nullable().optional().default(null),
  coordinator: z.string().trim().max(120).optional().default(''),
  description: z.string().trim().max(500).optional().default(''),
  status: z.enum(BATCH_STATUSES).default('ACTIVE'),
});

export const companySettingsUpdateSchema = z.object({
  companyLegalName: z.string().trim().min(2).max(200),
  displayName: z.string().trim().min(2).max(120),
  llpin: z.string().trim().max(60).optional().default(''),
  logoUrl: urlOptionalSchema,
  companyWebsite: urlOptionalSchema,
  officialEmail: z.string().trim().email().or(z.literal('')).default(''),
  supportEmail: z.string().trim().email().or(z.literal('')).default(''),
  hrEmail: z.string().trim().email().or(z.literal('')).default(''),
  contactNumber: z.string().trim().max(30).optional().default(''),
  registeredOfficeAddress: z.string().trim().max(500).optional().default(''),
  companyDescription: z.string().trim().max(1000).optional().default(''),
  primaryBrandColor: z.string().trim().regex(/^#[0-9A-Fa-f]{6}$/).default('#10243B'),
  secondaryBrandColor: z.string().trim().regex(/^#[0-9A-Fa-f]{6}$/).default('#2563EB'),
  footerCopyright: z.string().trim().max(200).optional().default(''),
  privacyPolicyUrl: urlOptionalSchema,
  termsConditionsUrl: urlOptionalSchema,
  companyGuidelinesUrl: urlOptionalSchema,
  internshipPolicyUrl: urlOptionalSchema,
  supportUrl: urlOptionalSchema,
  requireDateOfBirth: z.boolean().default(true),
  requireAddress: z.boolean().default(true),
  requireEmergencyContact: z.boolean().default(false),
});

export const candidateListQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional().default(''),
  accountStatus: z.enum(ACCOUNT_STATUSES).optional(),
  emailVerified: z.enum(['true', 'false']).optional(),
  profileStatus: z.string().trim().optional(),
  firstLoginCompleted: z.enum(['true', 'false']).optional(),
  departmentId: z.string().trim().optional(),
  batchId: z.string().trim().optional(),
  onboardingStatus: z.string().trim().optional(),
  dateFrom: z.string().trim().optional(),
  dateTo: z.string().trim().optional(),
  sortBy: z.enum(['createdAt', 'candidateId', 'profileCompletionPercentage', 'updatedAt']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});
