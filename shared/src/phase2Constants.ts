export const WORKFLOW_STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const;
export type WorkflowStatus = (typeof WORKFLOW_STATUSES)[number];

export const TASK_TYPES = [
  'READ_AND_ACKNOWLEDGE',
  'OFFER_ACCEPTANCE',
  'FORM_SUBMISSION',
  'DOCUMENT_UPLOAD',
  'DOCUMENT_VERIFICATION',
  'AGREEMENT_SIGNATURE',
  'DECLARATION',
  'ADMIN_APPROVAL',
  'CUSTOM_TASK',
] as const;
export type TaskType = (typeof TASK_TYPES)[number];

export const TASK_STATUSES = [
  'LOCKED',
  'NOT_STARTED',
  'IN_PROGRESS',
  'SUBMITTED',
  'UNDER_REVIEW',
  'ACTION_REQUIRED',
  'REJECTED',
  'COMPLETED',
  'WAIVED',
  'CANCELLED',
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const RESPONSIBLE_PARTIES = ['STUDENT', 'ADMIN'] as const;
export type ResponsibleParty = (typeof RESPONSIBLE_PARTIES)[number];

export const OFFER_STATUSES = [
  'DRAFT',
  'ISSUED',
  'VIEWED',
  'ACCEPTED',
  'DECLINED',
  'EXPIRED',
  'REVOKED',
  'SUPERSEDED',
] as const;
export type OfferStatus = (typeof OFFER_STATUSES)[number];

export const POLICY_CATEGORIES = [
  'INTERNSHIP_GUIDELINES',
  'CODE_OF_CONDUCT',
  'ATTENDANCE_LEAVE',
  'TASK_COMPLETION',
  'CONFIDENTIALITY',
  'INFORMATION_SECURITY',
  'INTELLECTUAL_PROPERTY',
  'PRIVACY_DATA_PROTECTION',
  'EXIT_POLICY',
  'CERTIFICATE_ELIGIBILITY',
  'TERMS_AND_CONDITIONS',
] as const;
export type PolicyCategory = (typeof POLICY_CATEGORIES)[number];

export const POLICY_STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const;
export type PolicyStatus = (typeof POLICY_STATUSES)[number];

export const DOCUMENT_STATUSES = [
  'NOT_UPLOADED',
  'UPLOADING',
  'PENDING_SCAN',
  'SCAN_FAILED',
  'UPLOADED',
  'UNDER_REVIEW',
  'VERIFIED',
  'REJECTED',
  'REUPLOAD_REQUIRED',
  'WAIVED',
  'SUPERSEDED',
] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

export const AGREEMENT_TYPES = [
  'INTERNSHIP_AGREEMENT',
  'NDA',
  'CONFIDENTIALITY_AGREEMENT',
  'IP_AGREEMENT',
  'CODE_OF_CONDUCT',
  'OTHER',
] as const;
export type AgreementType = (typeof AGREEMENT_TYPES)[number];

export const SIGNATURE_METHODS = ['TYPED_NAME', 'DRAWN_CANVAS'] as const;
export type SignatureMethod = (typeof SIGNATURE_METHODS)[number];

export const WITHDRAWAL_STATUSES = ['REQUESTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED'] as const;
export type WithdrawalStatus = (typeof WITHDRAWAL_STATUSES)[number];

export const PHASE2_AUDIT_EVENT_TYPES = [
  'WORKFLOW_CREATED',
  'WORKFLOW_PUBLISHED',
  'WORKFLOW_ARCHIVED',
  'WORKFLOW_ASSIGNED',
  'TASK_STARTED',
  'TASK_SUBMITTED',
  'TASK_COMPLETED',
  'TASK_WAIVED',
  'TASK_RETURNED',
  'OFFER_CREATED',
  'OFFER_ISSUED',
  'OFFER_ACCEPTED',
  'OFFER_DECLINED',
  'OFFER_REVOKED',
  'OFFER_REVISED',
  'OFFER_PDF_REGENERATED',
  'POLICY_PUBLISHED',
  'POLICY_ACKNOWLEDGED',
  'TERMS_ACCEPTED',
  'DOCUMENT_UPLOADED',
  'DOCUMENT_SCAN_PASSED',
  'DOCUMENT_SCAN_FAILED',
  'DOCUMENT_VERIFIED',
  'DOCUMENT_REJECTED',
  'DOCUMENT_REUPLOAD_REQUESTED',
  'DOCUMENT_WAIVED',
  'AGREEMENT_PUBLISHED',
  'AGREEMENT_ASSIGNED',
  'AGREEMENT_SIGNED',
  'FINAL_DECLARATION_SUBMITTED',
  'ONBOARDING_APPROVED',
  'ONBOARDING_CORRECTION_REQUESTED',
  'ONBOARDING_ON_HOLD',
  'WITHDRAWAL_REQUESTED',
  'REVERIFICATION_TRIGGERED',
] as const;
export type Phase2AuditEventType = (typeof PHASE2_AUDIT_EVENT_TYPES)[number];

export const DEFAULT_DP_TASKS = [
  {
    processCode: 'DP01',
    title: 'Offer Letter Review & Acceptance',
    description: 'Review your official internship offer letter, terms, and accept or decline the offer.',
    instructions: 'Open your issued offer letter, verify internship dates and terms, acknowledge contents, and submit your response.',
    taskType: 'OFFER_ACCEPTANCE' as TaskType,
    order: 1,
    isMandatory: true,
    responsibleParty: 'STUDENT' as ResponsibleParty,
    dependsOn: [],
    requiresApproval: false,
  },
  {
    processCode: 'DP02',
    title: 'Company Guidelines Acknowledgement',
    description: 'Read and acknowledge Heal Bharat Services LLP internship and workplace guidelines.',
    instructions: 'Review all assigned company guidelines and confirm your acknowledgement.',
    taskType: 'READ_AND_ACKNOWLEDGE' as TaskType,
    order: 2,
    isMandatory: true,
    responsibleParty: 'STUDENT' as ResponsibleParty,
    dependsOn: ['DP01'],
    requiresApproval: false,
  },
  {
    processCode: 'DP03',
    title: 'Terms & Conditions Acceptance',
    description: 'Review and accept the applicable onboarding Terms & Conditions.',
    instructions: 'Read every section, check each required clause acknowledgement, and confirm acceptance.',
    taskType: 'READ_AND_ACKNOWLEDGE' as TaskType,
    order: 3,
    isMandatory: true,
    responsibleParty: 'STUDENT' as ResponsibleParty,
    dependsOn: ['DP02'],
    requiresApproval: false,
  },
  {
    processCode: 'DP04',
    title: 'Mandatory Document Upload',
    description:
      'Upload your 2 required JPG/JPEG documents: Passport-Size Photograph and Identity Proof (Masked Aadhaar or accepted alternative ID).',
    instructions:
      'Upload clear JPG/JPEG images (max 50 KB each; auto-compressed) for both mandatory requirements and submit for verification.',
    taskType: 'DOCUMENT_UPLOAD' as TaskType,
    order: 4,
    isMandatory: true,
    responsibleParty: 'STUDENT' as ResponsibleParty,
    dependsOn: ['DP03'],
    requiresApproval: false,
  },
  {
    processCode: 'DP05',
    title: 'Document Verification',
    description: 'HR administrator reviews and verifies all uploaded candidate documents.',
    instructions: 'Awaiting HR document verification. You will be notified if any re-upload is needed.',
    taskType: 'DOCUMENT_VERIFICATION' as TaskType,
    order: 5,
    isMandatory: true,
    responsibleParty: 'ADMIN' as ResponsibleParty,
    dependsOn: ['DP04'],
    requiresApproval: true,
  },
  {
    processCode: 'DP06',
    title: 'Confidentiality & NDA Agreement',
    description: 'Review and electronically sign the Non-Disclosure & Confidentiality Agreement.',
    instructions: 'Read the NDA carefully, acknowledge clauses, provide your electronic signature, and submit.',
    taskType: 'AGREEMENT_SIGNATURE' as TaskType,
    order: 6,
    isMandatory: true,
    responsibleParty: 'STUDENT' as ResponsibleParty,
    dependsOn: ['DP05'],
    requiresApproval: false,
  },
  {
    processCode: 'DP07',
    title: 'Internship Agreement Signing',
    description: 'Review and electronically sign the formal Internship Agreement.',
    instructions: 'Review your internship terms, acknowledge clauses, and complete electronic signing.',
    taskType: 'AGREEMENT_SIGNATURE' as TaskType,
    order: 7,
    isMandatory: true,
    responsibleParty: 'STUDENT' as ResponsibleParty,
    dependsOn: ['DP06'],
    requiresApproval: false,
  },
  {
    processCode: 'DP08',
    title: 'Internship Completion & Exit Policy',
    description: 'Review and acknowledge internship completion, handover, and formal withdrawal policies.',
    instructions: 'Read the completion, certificate eligibility, and exit policy and confirm acknowledgement.',
    taskType: 'READ_AND_ACKNOWLEDGE' as TaskType,
    order: 8,
    isMandatory: true,
    responsibleParty: 'STUDENT' as ResponsibleParty,
    dependsOn: ['DP07'],
    requiresApproval: false,
  },
  {
    processCode: 'DP09',
    title: 'Final Candidate Declaration',
    description: 'Review your entire onboarding summary and submit the final accuracy declaration.',
    instructions: 'Verify all completed onboarding records and electronically sign the final candidate declaration.',
    taskType: 'DECLARATION' as TaskType,
    order: 9,
    isMandatory: true,
    responsibleParty: 'STUDENT' as ResponsibleParty,
    dependsOn: ['DP08'],
    requiresApproval: false,
  },
  {
    processCode: 'DP10',
    title: 'Final HR Approval & Joining Confirmation',
    description: 'Final HR review and approval to confirm onboarding completion.',
    instructions: 'Awaiting final HR review and approval.',
    taskType: 'ADMIN_APPROVAL' as TaskType,
    order: 10,
    isMandatory: true,
    responsibleParty: 'ADMIN' as ResponsibleParty,
    dependsOn: ['DP09'],
    requiresApproval: true,
  },
] as const;

export const DEFAULT_ALLOWED_FILE_TYPES = ['image/jpeg'] as const;
export const DEFAULT_MAX_FILE_SIZE_BYTES = 50 * 1024; // 50 KB
