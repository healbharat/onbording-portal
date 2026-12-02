import { z } from 'zod';
import {
  AGREEMENT_TYPES,
  POLICY_CATEGORIES,
  RESPONSIBLE_PARTIES,
  SIGNATURE_METHODS,
  TASK_TYPES,
} from './phase2Constants.js';

export const workflowTaskInputSchema = z.object({
  id: z.string().trim().min(1).optional(),
  processCode: z.string().trim().min(2).max(20),
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(1000).default(''),
  instructions: z.string().trim().max(2000).default(''),
  taskType: z.enum(TASK_TYPES),
  order: z.coerce.number().int().min(1),
  isMandatory: z.boolean().default(true),
  responsibleParty: z.enum(RESPONSIBLE_PARTIES),
  dependsOn: z.array(z.string().trim()).default([]),
  requiresApproval: z.boolean().default(false),
  dueDaysFromAssignment: z.coerce.number().int().positive().nullable().optional().default(null),
  linkedPolicyIds: z.array(z.string().trim()).optional().default([]),
  linkedAgreementIds: z.array(z.string().trim()).optional().default([]),
  linkedRequirementIds: z.array(z.string().trim()).optional().default([]),
});

export const createWorkflowSchema = z.object({
  name: z.string().trim().min(2, 'Workflow name is required').max(160),
  code: z.string().trim().min(2).max(40).transform((v) => v.toUpperCase()),
  description: z.string().trim().max(1000).default(''),
  isDefault: z.boolean().default(false),
  tasks: z.array(workflowTaskInputSchema).min(1, 'At least one task is required'),
});

export const assignWorkflowSchema = z.object({
  targetType: z.enum(['CANDIDATE', 'DEPARTMENT', 'BATCH']),
  targetIds: z.array(z.string().trim().min(1)).min(1, 'Select at least one target'),
  dueDate: z.string().trim().nullable().optional().default(null),
  migrateExisting: z.boolean().default(false),
});

export const waiveTaskSchema = z.object({
  reason: z.string().trim().min(5, 'Waiver reason must be at least 5 characters').max(500),
});

export const createOfferSchema = z.object({
  candidateUid: z.string().trim().min(1),
  designation: z.string().trim().min(2).max(160),
  departmentName: z.string().trim().max(160).optional().default(''),
  batchName: z.string().trim().max(160).optional().default(''),
  internshipType: z.string().trim().min(1).max(60),
  internshipMode: z.string().trim().min(1).max(60),
  reportingManager: z.string().trim().max(160).default(''),
  internshipStartDate: z.string().trim().min(1),
  internshipEndDate: z.string().trim().min(1),
  duration: z.string().trim().min(1).max(80),
  workingHours: z.string().trim().max(120).default('Standard Business Hours'),
  stipendType: z.string().trim().min(1).max(60),
  stipendAmount: z.coerce.number().nonnegative().nullable().optional().default(null),
  expiryDate: z.string().trim().min(1),
  joiningInstructions: z.string().trim().max(2000).default(''),
  specialConditions: z.string().trim().max(2000).default(''),
  authorizedSignatoryName: z.string().trim().min(2).max(160),
  authorizedSignatoryDesignation: z.string().trim().min(2).max(160),
  approveBeforeIssue: z.boolean().default(true),
});

export const respondOfferSchema = z.object({
  decision: z.enum(['ACCEPTED', 'DECLINED']),
  acknowledgedContents: z.boolean().optional(),
  acceptanceDeclaration: z.string().trim().optional(),
  declineReason: z.string().trim().max(1000).optional().default(''),
});

export const createPolicySchema = z.object({
  title: z.string().trim().min(2).max(200),
  category: z.enum(POLICY_CATEGORIES),
  description: z.string().trim().max(1000).default(''),
  content: z.string().trim().min(10, 'Policy content is required').max(50000),
  sourceUrl: z.string().trim().optional().default(''),
  effectiveDate: z.string().trim().min(1),
  mandatoryAcknowledgement: z.boolean().default(true),
  clauses: z.array(z.string().trim().min(1)).default([]),
});

export const acknowledgePolicySchema = z.object({
  acceptedClauses: z.array(z.string().trim()).default([]),
  confirmed: z.literal(true, {
    errorMap: () => ({ message: 'Explicit acknowledgement is required' }),
  }),
});

export const documentRequirementSchema = z.object({
  documentType: z.string().trim().min(2).max(80).transform((v) => v.toUpperCase()),
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(1000).default(''),
  instructions: z.string().trim().max(1000).default(''),
  isMandatory: z.boolean().default(true),
  acceptedMimeTypes: z.array(z.string().trim()).min(1).default(['application/pdf', 'image/jpeg', 'image/png']),
  maxFileSizeBytes: z.coerce.number().int().positive().max(20 * 1024 * 1024).default(5 * 1024 * 1024),
  maxFiles: z.coerce.number().int().min(1).max(5).default(1),
  requiresVerification: z.boolean().default(true),
  alternativeDocuments: z.array(z.string().trim()).default([]),
  requiresExpiryDate: z.boolean().default(false),
  scopeType: z.enum(['GLOBAL', 'DEPARTMENT', 'BATCH', 'WORKFLOW', 'CANDIDATE']).default('GLOBAL'),
  scopeId: z.string().trim().nullable().optional().default(null),
});

export const verifyDocumentSchema = z.object({
  decision: z.enum(['VERIFIED', 'REJECTED', 'REUPLOAD_REQUIRED', 'WAIVED']),
  remarks: z.string().trim().max(1000).default(''),
});

export const agreementTemplateSchema = z.object({
  title: z.string().trim().min(2).max(200),
  agreementType: z.enum(AGREEMENT_TYPES),
  referencePrefix: z.string().trim().min(2).max(20).default('HB-AGR'),
  content: z.string().trim().min(20, 'Agreement content is required').max(60000),
  clauses: z.array(z.string().trim().min(1)).default([]),
});

export const signAgreementSchema = z.object({
  signatureMethod: z.enum(SIGNATURE_METHODS),
  signatureValue: z.string().trim().min(2, 'Signature is required'),
  acceptedClauses: z.array(z.string().trim()).default([]),
  signingDeclaration: z.string().trim().min(10),
  confirmed: z.literal(true, {
    errorMap: () => ({ message: 'Explicit signing confirmation is required' }),
  }),
});

export const finalDeclarationSchema = z.object({
  confirmedItems: z.array(z.string().trim()).min(1),
  signatureMethod: z.enum(SIGNATURE_METHODS),
  signatureValue: z.string().trim().min(2),
  confirmed: z.literal(true, {
    errorMap: () => ({ message: 'You must confirm the final declaration' }),
  }),
});

export const adminOnboardingActionSchema = z.object({
  remarks: z.string().trim().max(1000).default(''),
  returnProcessCode: z.string().trim().optional(),
});

export const withdrawalRequestSchema = z.object({
  reason: z.string().trim().min(3).max(200),
  requestedDate: z.string().trim().min(1),
  explanation: z.string().trim().max(2000).default(''),
});
