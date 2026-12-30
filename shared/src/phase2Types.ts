import type {
  AgreementType,
  DocumentStatus,
  OfferStatus,
  PolicyCategory,
  PolicyStatus,
  ResponsibleParty,
  SignatureMethod,
  TaskStatus,
  TaskType,
  WithdrawalStatus,
  WorkflowStatus,
} from './phase2Constants.js';

export interface WorkflowTaskDefinition {
  id: string;
  processCode: string; // e.g., DP01..DP10
  title: string;
  description: string;
  instructions: string;
  taskType: TaskType;
  order: number;
  isMandatory: boolean;
  responsibleParty: ResponsibleParty;
  dependsOn: string[]; // processCodes
  requiresApproval: boolean;
  dueDaysFromAssignment?: number | null;
  linkedPolicyIds?: string[];
  linkedAgreementIds?: string[];
  linkedRequirementIds?: string[];
}

export interface WorkflowRecord {
  id: string;
  name: string;
  code: string;
  description: string;
  status: WorkflowStatus;
  currentVersion: number;
  isDefault: boolean;
  tasks: WorkflowTaskDefinition[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
}

export interface WorkflowVersionRecord {
  id: string;
  workflowId: string;
  version: number;
  name: string;
  tasks: WorkflowTaskDefinition[];
  publishedBy: string;
  publishedAt: string;
}

export interface WorkflowAssignmentRecord {
  id: string;
  candidateUid: string;
  candidateId: string;
  workflowId: string;
  workflowName: string;
  workflowVersion: number;
  status: 'ACTIVE' | 'ON_HOLD' | 'COMPLETED' | 'WITHDRAWN' | 'DECLINED' | 'SUPERSEDED';
  assignedBy: string;
  assignedAt: string;
  dueDate: string | null;
  completedAt: string | null;
  progressPercentage: number;
  currentProcessCode: string | null;
}

export interface CandidateTaskItem {
  id: string;
  assignmentId: string;
  candidateUid: string;
  workflowId: string;
  workflowVersion: number;
  processCode: string;
  title: string;
  description: string;
  instructions: string;
  taskType: TaskType;
  order: number;
  isMandatory: boolean;
  responsibleParty: ResponsibleParty;
  dependsOn: string[];
  requiresApproval: boolean;
  status: TaskStatus;
  assignedAt: string;
  dueDate: string | null;
  startedAt: string | null;
  submittedAt: string | null;
  completedAt: string | null;
  adminRemarks: string;
  studentRemarks: string;
  waiverReason?: string;
  waivedBy?: string;
  linkedPolicyIds?: string[];
  linkedAgreementIds?: string[];
  linkedRequirementIds?: string[];
  evidenceRef?: string | null;
  updatedAt: string;
}

export interface OfferLetterData {
  id: string;
  offerReferenceNumber: string;
  candidateUid: string;
  candidateId: string;
  candidateFullName: string;
  candidateEmail: string;
  designation: string;
  departmentName: string;
  batchName: string;
  internshipType: string;
  internshipMode: string;
  reportingManager: string;
  internshipStartDate: string;
  internshipEndDate: string;
  duration: string;
  workingHours: string;
  stipendType: string;
  stipendAmount: number | null;
  issueDate: string;
  expiryDate: string;
  joiningInstructions: string;
  specialConditions: string;
  authorizedSignatoryName: string;
  authorizedSignatoryDesignation: string;
  companyLegalName: string;
  companyAddress: string;
  companyLogoUrl: string;
  status: OfferStatus;
  currentVersion: number;
  storagePath: string | null;
  documentSha256: string | null;
  pdfTemplateVersion?: string | null;
  approvedByAdminUid: string | null;
  approvedAt: string | null;
  viewedAt: string | null;
  respondedAt: string | null;
  declineReason?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface OfferAcceptanceRecord {
  id: string;
  candidateUid: string;
  candidateId: string;
  offerId: string;
  offerVersion: number;
  offerReferenceNumber: string;
  documentSha256: string;
  acceptanceDeclaration: string;
  candidateNameSnapshot: string;
  acceptedAt: string;
  authConfirmationRef: string;
  requestId: string;
  status: 'ACCEPTED' | 'DECLINED';
  acknowledgementStoragePath: string | null;
}

export interface PolicyRecord {
  id: string;
  title: string;
  category: PolicyCategory;
  description: string;
  content: string;
  sourceUrl: string;
  effectiveDate: string;
  currentVersion: number;
  status: PolicyStatus;
  mandatoryAcknowledgement: boolean;
  clauses: string[];
  storagePath: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
}

export interface PolicyAcceptanceRecord {
  id: string;
  policyId: string;
  policyVersion: number;
  policyTitle: string;
  category: PolicyCategory;
  contentHash: string;
  acceptedClauses: string[];
  candidateUid: string;
  candidateId: string;
  candidateNameSnapshot: string;
  acceptedAt: string;
  authConfirmationRef: string;
  requestId: string;
}

export interface DocumentRequirementRecord {
  id: string;
  documentType: string;
  title: string;
  description: string;
  instructions: string;
  isMandatory: boolean;
  acceptedMimeTypes: string[];
  maxFileSizeBytes: number;
  maxFiles: number;
  requiresVerification: boolean;
  alternativeDocuments: string[];
  requiresExpiryDate: boolean;
  scopeType: 'GLOBAL' | 'DEPARTMENT' | 'BATCH' | 'WORKFLOW' | 'CANDIDATE';
  scopeId: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface CandidateDocumentRecord {
  id: string;
  candidateUid: string;
  candidateId: string;
  requirementId: string;
  documentType: string;
  title: string;
  isMandatory: boolean;
  status: DocumentStatus;
  currentVersion: number;
  latestVersionId: string | null;
  latestFileName: string | null;
  latestMimeType: string | null;
  latestFileSizeBytes: number | null;
  latestSha256: string | null;
  latestStoragePath: string | null;
  scanStatus: 'PENDING' | 'CLEAN' | 'IMAGE_SANITIZED' | 'FAILED';
  rejectionReason: string;
  adminRemarks: string;
  expiryDate: string | null;
  uploadedAt: string | null;
  verifiedAt: string | null;
  verifiedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentVersionRecord {
  id: string;
  documentId: string;
  candidateUid: string;
  requirementId: string;
  version: number;
  fileName: string;
  sanitizedFileName: string;
  mimeType: string;
  fileSizeBytes: number;
  sha256: string;
  storagePath: string;
  scanStatus: 'PENDING' | 'CLEAN' | 'IMAGE_SANITIZED' | 'FAILED';
  status: DocumentStatus;
  uploadedAt: string;
}

export interface DocumentVerificationRecord {
  id: string;
  candidateUid: string;
  documentId: string;
  documentVersionId: string;
  reviewerUid: string;
  decision: 'VERIFIED' | 'REJECTED' | 'REUPLOAD_REQUIRED' | 'WAIVED';
  remarks: string;
  previousStatus: DocumentStatus;
  newStatus: DocumentStatus;
  requestId: string;
  verifiedAt: string;
}

export interface AgreementTemplateRecord {
  id: string;
  title: string;
  agreementType: AgreementType;
  referencePrefix: string;
  content: string; // Supports {{candidateFullName}}, {{candidateId}}, etc.
  clauses: string[];
  currentVersion: number;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  storagePath: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
}

export interface CandidateAgreementRecord {
  id: string;
  templateId: string;
  templateVersion: number;
  agreementType: AgreementType;
  agreementReference: string;
  title: string;
  renderedContent: string;
  clauses: string[];
  candidateUid: string;
  candidateId: string;
  status: 'PENDING' | 'SIGNED' | 'VOIDED' | 'SUPERSEDED';
  originalHash: string;
  signedPdfStoragePath: string | null;
  signedDocumentHash: string | null;
  signatureId: string | null;
  assignedBy: string;
  assignedAt: string;
  signedAt: string | null;
}

export interface SignatureEvidenceRecord {
  id: string;
  agreementId: string;
  agreementVersion: number;
  agreementReference: string;
  candidateUid: string;
  candidateId: string;
  candidateNameSnapshot: string;
  signatureMethod: SignatureMethod;
  signatureValue: string; // Typed name or dataURL for drawn canvas
  signingDeclaration: string;
  acceptedClauses: string[];
  originalDocumentHash: string;
  signedDocumentHash: string;
  authConfirmationRef: string;
  requestId: string;
  signedAt: string;
}

export interface FinalDeclarationRecord {
  id: string;
  candidateUid: string;
  candidateId: string;
  assignmentId: string;
  candidateNameSnapshot: string;
  declarationText: string;
  confirmedItems: string[];
  signatureMethod: SignatureMethod;
  signatureValue: string;
  authConfirmationRef: string;
  pdfStoragePath: string | null;
  documentSha256: string | null;
  submittedAt: string;
  requestId: string;
}

export interface OnboardingApprovalRecord {
  id: string;
  candidateUid: string;
  candidateId: string;
  assignmentId: string;
  approvalReference: string;
  approvedByUid: string;
  approvedAt: string;
  remarks: string;
  completionPdfStoragePath: string | null;
  documentSha256: string | null;
  requestId: string;
}

export interface ExitWithdrawalRequest {
  id: string;
  candidateUid: string;
  candidateId: string;
  reason: string;
  requestedDate: string;
  explanation: string;
  status: WithdrawalStatus;
  adminResponse: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
