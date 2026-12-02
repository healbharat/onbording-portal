import crypto from 'node:crypto';
import {
  formatCandidateDisplayName,
  renderAgreementTemplate,
  type AgreementTemplateRecord,
  type CandidateAgreementRecord,
  type CandidateRecord,
  type CandidateTaskItem,
  type OfferAcceptanceRecord,
  type OfferLetterData,
  type PolicyCategory,
  type PolicyRecord,
  type WorkflowAssignmentRecord,
} from '@workdesk/shared';
import { adminDb } from '../config/firebase.js';
import { Errors } from '../utils/errors.js';
import { recordAuditLog } from './auditService.js';
import { getCompanySettings } from './companySettingsService.js';
import {
  createNotification,
  sendCandidateEventEmailSafe,
} from './notificationService.js';
import { computeSha256 } from './pdfService.js';
import { ensureDefaultRequirements } from '../routes/documentRoutes.js';
import {
  assignWorkflowToCandidate,
  completeTaskByProcessCode,
  ensureDefaultDpWorkflow,
  recalculateAndUnlockWorkflow,
} from './workflowEngineService.js';

export const ONBOARDING_SETUP_TEMPLATE_KEYS = [
  'DP02',
  'DP03',
  'DP04',
  'DP06',
  'DP07',
  'DP08',
  'DP09',
  'DP10',
] as const;

export type OnboardingSetupTemplateKey = (typeof ONBOARDING_SETUP_TEMPLATE_KEYS)[number];

export type OnboardingSetupTemplateKind =
  | 'POLICY'
  | 'DOCUMENT_REQUIREMENTS'
  | 'AGREEMENT'
  | 'DECLARATION'
  | 'HR_CHECKLIST';

export interface OnboardingSetupTemplateItem {
  key: OnboardingSetupTemplateKey;
  processCode: OnboardingSetupTemplateKey;
  title: string;
  description: string;
  kind: OnboardingSetupTemplateKind;
  policyCategory?: PolicyCategory;
  agreementType?: 'NDA' | 'INTERNSHIP_AGREEMENT';
  status: 'DRAFT' | 'APPROVED';
  version: number;
  content: string;
  clauses: string[];
  linkedPolicyId?: string | null;
  linkedAgreementTemplateId?: string | null;
  approvedBy?: string | null;
  approvedAt?: string | null;
  updatedBy?: string | null;
  updatedAt: string;
}

export interface OnboardingSetupState {
  id: 'default';
  activated: boolean;
  activatedAt: string | null;
  activatedBy: string | null;
  standardWorkflowId: string | null;
  standardWorkflowVersion: number | null;
  templates: Record<OnboardingSetupTemplateKey, OnboardingSetupTemplateItem>;
  updatedAt: string;
}

function buildDefaultTemplates(now: string): Record<OnboardingSetupTemplateKey, OnboardingSetupTemplateItem> {
  return {
    DP02: {
      key: 'DP02',
      processCode: 'DP02',
      title: 'Heal Bharat Services LLP — Company Internship Guidelines',
      description: 'Workplace conduct, attendance, communication, and internship expectations.',
      kind: 'POLICY',
      policyCategory: 'INTERNSHIP_GUIDELINES',
      status: 'DRAFT',
      version: 1,
      content:
        'Heal Bharat Services LLP expects all interns and trainees to uphold professional ethics, punctuality, respectful collaboration, and timely reporting to their designated mentor or reporting manager throughout the internship tenure.',
      clauses: [
        'I will adhere to assigned working hours, mentor check-ins, and project deadlines.',
        'I will maintain professional communication and ethical conduct across all Heal Bharat WorkDesk channels.',
        'I understand that official company policies and updates will be communicated via Heal Bharat WorkDesk.',
      ],
      linkedPolicyId: null,
      approvedBy: null,
      approvedAt: null,
      updatedBy: 'SYSTEM',
      updatedAt: now,
    },
    DP03: {
      key: 'DP03',
      processCode: 'DP03',
      title: 'Heal Bharat Services LLP — Onboarding Terms & Conditions',
      description: 'Standard onboarding terms, verification consent, and compliance obligations.',
      kind: 'POLICY',
      policyCategory: 'TERMS_AND_CONDITIONS',
      status: 'DRAFT',
      version: 1,
      content:
        'By accepting these Onboarding Terms & Conditions, the candidate confirms that all personal, academic, and identity details submitted in Heal Bharat WorkDesk are accurate and verifiable, and agrees to complete all required onboarding stages within the stipulated timeline.',
      clauses: [
        'All information and documents submitted by me are genuine, accurate, and belong to me.',
        'I consent to verification of my submitted identity and onboarding records by authorized Heal Bharat HR personnel.',
        'I understand that misrepresentation or falsification of records may result in revocation of my internship offer.',
      ],
      linkedPolicyId: null,
      approvedBy: null,
      approvedAt: null,
      updatedBy: 'SYSTEM',
      updatedAt: now,
    },
    DP04: {
      key: 'DP04',
      processCode: 'DP04',
      title: 'Standard Mandatory Document Requirements (DP04)',
      description: 'Two mandatory JPEG documents (max 50 KB each): Passport-Size Photograph and Masked Aadhaar / Accepted ID.',
      kind: 'DOCUMENT_REQUIREMENTS',
      status: 'DRAFT',
      version: 1,
      content:
        'Candidates must upload two clear JPEG/JPG documents (maximum 50 KB each): (1) Passport-Size Photograph and (2) Identity Proof (Masked Aadhaar showing only last 4 digits, or accepted government/college ID). Files are image-sanitized and stored privately.',
      clauses: [
        'Passport-Size Photograph — JPG/JPEG only, max 50 KB, mandatory & HR verified.',
        'Identity Proof (Masked Aadhaar / Accepted ID) — JPG/JPEG only, max 50 KB, mandatory & HR verified.',
      ],
      approvedBy: null,
      approvedAt: null,
      updatedBy: 'SYSTEM',
      updatedAt: now,
    },
    DP06: {
      key: 'DP06',
      processCode: 'DP06',
      title: 'Confidentiality & Non-Disclosure Agreement (NDA)',
      description: 'Protects proprietary, client, technical, and operational information during and after the internship.',
      kind: 'AGREEMENT',
      agreementType: 'NDA',
      status: 'DRAFT',
      version: 1,
      content:
        'This Confidentiality and Non-Disclosure Agreement ("Agreement") is entered into on {{agreementDate}} (Ref: {{agreementReference}}) between {{companyLegalName}} and {{candidateFullName}} (Candidate ID: {{candidateId}}, Designation: {{designation}}, Department: {{department}}).\n\nThe Candidate agrees to hold in strict confidence all proprietary software, business processes, partner records, user data, and non-public information accessed during the internship period ({{internshipStartDate}} to {{internshipEndDate}}), and not to disclose, copy, or use such information outside authorized company duties.',
      clauses: [
        'I will not disclose confidential company, client, or technical data to any unauthorized third party.',
        'I will use company systems and data solely for assigned internship responsibilities.',
        'My confidentiality obligations continue even after completion or exit from the internship.',
      ],
      linkedAgreementTemplateId: null,
      approvedBy: null,
      approvedAt: null,
      updatedBy: 'SYSTEM',
      updatedAt: now,
    },
    DP07: {
      key: 'DP07',
      processCode: 'DP07',
      title: 'Heal Bharat Internship Agreement',
      description: 'Defines internship engagement terms, role scope, deliverables, and supervision.',
      kind: 'AGREEMENT',
      agreementType: 'INTERNSHIP_AGREEMENT',
      status: 'DRAFT',
      version: 1,
      content:
        'This Internship Agreement (Ref: {{agreementReference}}, Date: {{agreementDate}}) is executed between {{companyLegalName}} and {{candidateFullName}} (Candidate ID: {{candidateId}}) for the role of {{designation}} in {{department}} from {{internshipStartDate}} to {{internshipEndDate}}.\n\nThe Intern shall perform assigned learning and project tasks under supervisor guidance, follow Heal Bharat Services LLP workplace policies, and submit required exit deliverables upon completion.',
      clauses: [
        'I agree to fulfill the duties and learning objectives of my internship role diligently.',
        'I acknowledge the internship duration, reporting structure, and evaluation guidelines.',
        'I understand that intellectual property created within the scope of the internship belongs to the company as per policy.',
      ],
      linkedAgreementTemplateId: null,
      approvedBy: null,
      approvedAt: null,
      updatedBy: 'SYSTEM',
      updatedAt: now,
    },
    DP08: {
      key: 'DP08',
      processCode: 'DP08',
      title: 'Internship Completion & Exit Policy',
      description: 'Outlines exit clearance, knowledge transfer, asset/access return, and certificate eligibility.',
      kind: 'POLICY',
      policyCategory: 'EXIT_POLICY',
      status: 'DRAFT',
      version: 1,
      content:
        'To successfully complete the internship and receive an official completion certificate from Heal Bharat Services LLP, candidates must complete project handover, return any company materials or credentials, and submit formal exit clearance if concluding early or at tenure end.',
      clauses: [
        'I will complete proper project handover and return any company assets or access credentials upon exit.',
        'I understand that internship completion certificates are issued after HR verification of tenure and clearance.',
      ],
      linkedPolicyId: null,
      approvedBy: null,
      approvedAt: null,
      updatedBy: 'SYSTEM',
      updatedAt: now,
    },
    DP09: {
      key: 'DP09',
      processCode: 'DP09',
      title: 'Final Candidate Declaration',
      description: 'Candidate’s final attestation confirming all onboarding submissions and agreements are complete and accurate.',
      kind: 'DECLARATION',
      status: 'DRAFT',
      version: 1,
      content:
        'I hereby declare that I have reviewed my Offer Letter, acknowledged all Heal Bharat Services LLP policies and terms, uploaded genuine identity documents, and executed all required onboarding agreements truthfully.',
      clauses: [
        'I confirm all submitted profile details and identity documents are true and authentic.',
        'I confirm I have read and executed the Confidentiality/NDA and Internship Agreement.',
        'I authorize Heal Bharat Services LLP HR to conduct final onboarding review and activation.',
      ],
      approvedBy: null,
      approvedAt: null,
      updatedBy: 'SYSTEM',
      updatedAt: now,
    },
    DP10: {
      key: 'DP10',
      processCode: 'DP10',
      title: 'Final HR Approval Checklist',
      description: 'Standard HR checklist verified before granting Final Onboarding Approval (DP10).',
      kind: 'HR_CHECKLIST',
      status: 'DRAFT',
      version: 1,
      content:
        'Before granting Final HR Approval (DP10), the reviewing Administrator confirms all mandatory onboarding steps (DP01–DP09), verified identity documents, signed NDA & Internship Agreement, and Final Candidate Declaration are complete.',
      clauses: [
        'Offer Letter accepted and recorded (DP01).',
        'Company Guidelines & Onboarding Terms acknowledged (DP02, DP03).',
        'Mandatory documents verified with clean/sanitized status (DP04, DP05).',
        'Signed NDA, Internship Agreement, Exit Policy, and Final Declaration verified (DP06–DP09).',
      ],
      approvedBy: null,
      approvedAt: null,
      updatedBy: 'SYSTEM',
      updatedAt: now,
    },
  };
}

export async function getOrInitOnboardingSetup(): Promise<OnboardingSetupState> {
  const docRef = adminDb.collection('onboardingSetup').doc('default');
  const snap = await docRef.get();
  if (snap.exists) {
    return snap.data() as OnboardingSetupState;
  }

  const now = new Date().toISOString();
  const templates = buildDefaultTemplates(now);

  // Prefill DP02/DP03/DP08 drafts from any existing published policies (remains DRAFT until Admin explicitly approves)
  const [policiesSnap, agrSnap] = await Promise.all([
    adminDb.collection('policies').where('status', '==', 'PUBLISHED').get(),
    adminDb.collection('agreementTemplates').where('status', '==', 'PUBLISHED').get(),
  ]);

  const policies = policiesSnap.docs.map((d) => d.data() as PolicyRecord);
  for (const key of ['DP02', 'DP03', 'DP08'] as const) {
    const cat = templates[key].policyCategory;
    const match = policies.find((p) => p.category === cat);
    if (match) {
      templates[key] = {
        ...templates[key],
        title: match.title,
        description: match.description || templates[key].description,
        content: match.content,
        clauses: match.clauses?.length ? match.clauses : templates[key].clauses,
        linkedPolicyId: match.id,
      };
    }
  }

  const agreements = agrSnap.docs.map((d) => d.data() as AgreementTemplateRecord);
  for (const key of ['DP06', 'DP07'] as const) {
    const type = templates[key].agreementType;
    const match = agreements.find((a) => a.agreementType === type);
    if (match) {
      templates[key] = {
        ...templates[key],
        title: match.title,
        content: match.content,
        clauses: match.clauses?.length ? match.clauses : templates[key].clauses,
        linkedAgreementTemplateId: match.id,
      };
    }
  }

  const state: OnboardingSetupState = {
    id: 'default',
    activated: false,
    activatedAt: null,
    activatedBy: null,
    standardWorkflowId: null,
    standardWorkflowVersion: null,
    templates,
    updatedAt: now,
  };

  await docRef.set(state);
  return state;
}

export async function saveOnboardingSetupTemplateDraft(params: {
  key: OnboardingSetupTemplateKey;
  title: string;
  description?: string;
  content: string;
  clauses: string[];
  actorUid: string;
  requestId: string;
}): Promise<OnboardingSetupState> {
  const { key, title, description, content, clauses, actorUid, requestId } = params;
  const setup = await getOrInitOnboardingSetup();
  const current = setup.templates[key];
  if (!current) throw Errors.notFound(`Unknown onboarding setup template key: ${key}`);

  const cleanClauses = clauses.map((c) => c.trim()).filter(Boolean);
  if (!title.trim() || !content.trim()) {
    throw Errors.badRequest('Template title and content cannot be empty.');
  }

  const now = new Date().toISOString();
  // Editing an already-approved template creates a new DRAFT version without mutating historical approved versions
  const nextVersion = current.status === 'APPROVED' ? current.version + 1 : current.version;

  setup.templates[key] = {
    ...current,
    title: title.trim(),
    description: description?.trim() || current.description,
    content: content.trim(),
    clauses: cleanClauses.length > 0 ? cleanClauses : current.clauses,
    status: 'DRAFT',
    version: nextVersion,
    approvedBy: null,
    approvedAt: null,
    updatedBy: actorUid,
    updatedAt: now,
  };
  setup.updatedAt = now;

  await adminDb.collection('onboardingSetup').doc('default').set(setup);

  await recordAuditLog({
    eventType: 'ONBOARDING_TEMPLATE_DRAFT_SAVED',
    actorUid,
    actorRole: 'ADMIN',
    action: `Saved draft v${nextVersion} for onboarding setup template ${key}`,
    requestId,
    metadata: { key, version: nextVersion },
  });

  return setup;
}

export async function approveOnboardingSetupTemplate(params: {
  key: OnboardingSetupTemplateKey;
  actorUid: string;
  requestId: string;
}): Promise<OnboardingSetupState> {
  const { key, actorUid, requestId } = params;
  const setup = await getOrInitOnboardingSetup();
  const item = setup.templates[key];
  if (!item) throw Errors.notFound(`Unknown onboarding setup template key: ${key}`);

  if (!item.title.trim() || !item.content.trim()) {
    throw Errors.badRequest('Template title and content must be populated before approval.');
  }

  const now = new Date().toISOString();
  let linkedPolicyId = item.linkedPolicyId || null;
  let linkedAgreementTemplateId = item.linkedAgreementTemplateId || null;

  if (item.kind === 'POLICY' && item.policyCategory) {
    // Archive any previously published policy in the same category (preserve acceptance records)
    const existingSnap = await adminDb
      .collection('policies')
      .where('category', '==', item.policyCategory)
      .where('status', '==', 'PUBLISHED')
      .get();

    const policyId = crypto.randomUUID();
    const policyRecord: PolicyRecord = {
      id: policyId,
      title: item.title,
      category: item.policyCategory,
      description: item.description,
      content: item.content,
      sourceUrl: '',
      effectiveDate: now.slice(0, 10),
      currentVersion: item.version,
      status: 'PUBLISHED',
      mandatoryAcknowledgement: true,
      clauses: item.clauses,
      storagePath: null,
      createdBy: actorUid,
      createdAt: now,
      updatedAt: now,
      publishedAt: now,
    };

    const batch = adminDb.batch();
    existingSnap.docs.forEach((doc) => {
      batch.update(doc.ref, { status: 'ARCHIVED', updatedAt: now });
    });
    batch.set(adminDb.collection('policies').doc(policyId), policyRecord);
    await batch.commit();
    linkedPolicyId = policyId;
  } else if (item.kind === 'AGREEMENT' && item.agreementType) {
    const existingSnap = await adminDb
      .collection('agreementTemplates')
      .where('agreementType', '==', item.agreementType)
      .where('status', '==', 'PUBLISHED')
      .get();

    const tplId = crypto.randomUUID();
    const agrTemplate: AgreementTemplateRecord = {
      id: tplId,
      title: item.title,
      agreementType: item.agreementType,
      referencePrefix: item.agreementType === 'NDA' ? 'HB-NDA' : 'HB-INT',
      content: item.content,
      clauses: item.clauses,
      currentVersion: item.version,
      status: 'PUBLISHED',
      storagePath: null,
      createdBy: actorUid,
      createdAt: now,
      updatedAt: now,
      publishedAt: now,
    };

    const batch = adminDb.batch();
    existingSnap.docs.forEach((doc) => {
      batch.update(doc.ref, { status: 'ARCHIVED', updatedAt: now });
    });
    batch.set(adminDb.collection('agreementTemplates').doc(tplId), agrTemplate);
    await batch.commit();
    linkedAgreementTemplateId = tplId;
  } else if (item.kind === 'DOCUMENT_REQUIREMENTS') {
    await ensureDefaultRequirements();
  }

  setup.templates[key] = {
    ...item,
    status: 'APPROVED',
    linkedPolicyId,
    linkedAgreementTemplateId,
    approvedBy: actorUid,
    approvedAt: now,
    updatedBy: actorUid,
    updatedAt: now,
  };
  setup.updatedAt = now;

  await adminDb.collection('onboardingSetup').doc('default').set(setup);

  await recordAuditLog({
    eventType: 'ONBOARDING_TEMPLATE_APPROVED',
    actorUid,
    actorRole: 'ADMIN',
    action: `Approved company onboarding template ${key} v${item.version}`,
    requestId,
    metadata: { key, version: item.version, linkedPolicyId, linkedAgreementTemplateId },
  });

  return setup;
}

export async function activateStandardOnboardingWorkflow(params: {
  actorUid: string;
  requestId: string;
}): Promise<OnboardingSetupState> {
  const { actorUid, requestId } = params;
  const setup = await getOrInitOnboardingSetup();

  const unapproved = ONBOARDING_SETUP_TEMPLATE_KEYS.filter(
    (k) => setup.templates[k]?.status !== 'APPROVED'
  );
  if (unapproved.length > 0) {
    throw Errors.badRequest(
      `Approve all required company templates before activating standard onboarding: ${unapproved.join(', ')}`
    );
  }

  const workflow = await ensureDefaultDpWorkflow(actorUid);
  const now = new Date().toISOString();

  setup.activated = true;
  setup.activatedAt = now;
  setup.activatedBy = actorUid;
  setup.standardWorkflowId = workflow.id;
  setup.standardWorkflowVersion = workflow.currentVersion;
  setup.updatedAt = now;

  await adminDb.collection('onboardingSetup').doc('default').set(setup);

  await recordAuditLog({
    eventType: 'ONBOARDING_SETUP_ACTIVATED',
    actorUid,
    actorRole: 'ADMIN',
    action: `Activated standard onboarding workflow (${workflow.code} v${workflow.currentVersion})`,
    requestId,
    metadata: { workflowId: workflow.id, workflowVersion: workflow.currentVersion },
  });

  return setup;
}

async function assignApprovedAgreementToCandidateIfMissing(params: {
  candidate: CandidateRecord;
  agreementType: 'NDA' | 'INTERNSHIP_AGREEMENT';
  actorUid: string;
  companyLegalName: string;
}): Promise<CandidateAgreementRecord | null> {
  const { candidate, agreementType, actorUid, companyLegalName } = params;
  const existingSnap = await adminDb
    .collection('candidateAgreements')
    .where('candidateUid', '==', candidate.uid)
    .get();

  const existing = existingSnap.docs
    .map((d) => d.data() as CandidateAgreementRecord)
    .find((a) => a.agreementType === agreementType && (a.status === 'SIGNED' || a.status === 'PENDING'));
  if (existing) {
    return null;
  }

  const tplSnap = await adminDb
    .collection('agreementTemplates')
    .where('agreementType', '==', agreementType)
    .where('status', '==', 'PUBLISHED')
    .limit(1)
    .get();
  if (tplSnap.empty) {
    throw Errors.badRequest(
      `Cannot assign ${agreementType}: approved published agreement template is missing.`
    );
  }

  const tpl = tplSnap.docs[0]!.data() as AgreementTemplateRecord;
  const now = new Date().toISOString();
  const agrId = crypto.randomUUID();
  const agrRefNum = `${tpl.referencePrefix}-${candidate.candidateId}-${Date.now().toString().slice(-4)}`;

  const rendered = renderAgreementTemplate(tpl.content, {
    candidateFullName: formatCandidateDisplayName(candidate),
    candidateId: candidate.candidateId,
    designation: candidate.administrativeInformation?.designation || 'Intern',
    department: candidate.administrativeInformation?.departmentName || 'Assigned Department',
    internshipStartDate: candidate.administrativeInformation?.internshipStartDate || 'TBD',
    internshipEndDate: candidate.administrativeInformation?.internshipEndDate || 'TBD',
    companyLegalName,
    agreementReference: agrRefNum,
    agreementDate: now.slice(0, 10),
  });

  const record: CandidateAgreementRecord = {
    id: agrId,
    templateId: tpl.id,
    templateVersion: tpl.currentVersion,
    agreementType: tpl.agreementType,
    agreementReference: agrRefNum,
    title: tpl.title,
    renderedContent: rendered,
    clauses: tpl.clauses,
    candidateUid: candidate.uid,
    candidateId: candidate.candidateId,
    status: 'PENDING',
    originalHash: computeSha256(rendered),
    signedPdfStoragePath: null,
    signedDocumentHash: null,
    signatureId: null,
    assignedBy: actorUid,
    assignedAt: now,
    signedAt: null,
  };

  await adminDb.collection('candidateAgreements').doc(agrId).set(record);
  await sendCandidateEventEmailSafe({
    candidateUid: candidate.uid,
    eventKey: agreementType === 'NDA' ? 'NDA_SIGNING_REMINDER' : 'AGREEMENT_SIGNING_REMINDER',
    actionUrl: '/student/agreements',
    actionLabel: 'Review & Sign Agreement',
    idempotencyKey: `agr_assigned:${record.id}`,
    metaRows: [
      { label: 'Agreement', value: tpl.title },
      { label: 'Reference', value: agrRefNum },
    ],
  });
  return record;
}

export async function autoAssignStandardOnboardingForCandidate(params: {
  candidateUid: string;
  actorUid: string;
  requestId: string;
}): Promise<{ workflowAssigned: boolean; agreementsAssigned: number }> {
  const { candidateUid, actorUid, requestId } = params;
  const setup = await getOrInitOnboardingSetup();

  const [candSnap, activeAssignSnap, company, pubPoliciesSnap, pubAgrSnap] = await Promise.all([
    adminDb.collection('candidates').doc(candidateUid).get(),
    adminDb
      .collection('workflowAssignments')
      .where('candidateUid', '==', candidateUid)
      .where('status', '==', 'ACTIVE')
      .limit(1)
      .get(),
    getCompanySettings(),
    adminDb.collection('policies').where('status', '==', 'PUBLISHED').get(),
    adminDb.collection('agreementTemplates').where('status', '==', 'PUBLISHED').get(),
  ]);

  if (!setup.activated) {
    const pubPolicies = pubPoliciesSnap.docs.map((d) => d.data() as PolicyRecord);
    const pubAgrs = pubAgrSnap.docs.map((d) => d.data() as AgreementTemplateRecord);
    const hasTerms = pubPolicies.some((p) => p.category === 'TERMS_AND_CONDITIONS');
    const hasNda = pubAgrs.some((a) => a.agreementType === 'NDA');
    const hasInternshipAgr = pubAgrs.some((a) => a.agreementType === 'INTERNSHIP_AGREEMENT');

    if (activeAssignSnap.empty && !(hasTerms && hasNda && hasInternshipAgr)) {
      throw Errors.badRequest(
        'Standard onboarding setup is not activated yet. Complete and activate the Onboarding Setup Center before issuing offers or assigning onboarding.'
      );
    }
  }

  if (!candSnap.exists) throw Errors.notFound('Candidate not found');
  const candidate = candSnap.data() as CandidateRecord;

  let workflowAssigned = false;
  if (activeAssignSnap.empty) {
    const workflow = await ensureDefaultDpWorkflow(actorUid);
    await assignWorkflowToCandidate({
      candidateUid,
      workflow,
      actorUid,
      dueDate: null,
      requestId,
    });
    workflowAssigned = true;

    await sendCandidateEventEmailSafe({
      candidateUid,
      eventKey: 'WORKFLOW_ASSIGNED',
    });
  }

  let agreementsAssigned = 0;
  const pubAgrs = pubAgrSnap.docs.map((d) => d.data() as AgreementTemplateRecord);
  for (const agrType of ['NDA', 'INTERNSHIP_AGREEMENT'] as const) {
    if (!setup.activated && !pubAgrs.some((a) => a.agreementType === agrType)) {
      continue;
    }
    const created = await assignApprovedAgreementToCandidateIfMissing({
      candidate,
      agreementType: agrType,
      actorUid,
      companyLegalName: company.companyLegalName,
    });
    if (created) agreementsAssigned += 1;
  }

  await ensureDefaultRequirements();
  return { workflowAssigned, agreementsAssigned };
}

export async function migrateUnfinishedCandidatesOnboarding(params: {
  actorUid: string;
  requestId: string;
}): Promise<{
  migratedCount: number;
  details: Array<{
    candidateUid: string;
    candidateId: string;
    workflowAssigned: boolean;
    unlockedCount: number;
    agreementsAssigned: number;
  }>;
}> {
  const { actorUid, requestId } = params;
  const setup = await getOrInitOnboardingSetup();
  if (!setup.activated) {
    throw Errors.badRequest(
      'Activate the Standard Onboarding Workflow in Onboarding Setup Center before migrating unfinished candidates.'
    );
  }

  const [candsSnap, assignSnap, offersSnap, accSnap, company] = await Promise.all([
    adminDb.collection('candidates').get(),
    adminDb.collection('workflowAssignments').where('status', '==', 'ACTIVE').get(),
    adminDb.collection('offerLetters').get(),
    adminDb.collection('offerAcceptances').get(),
    getCompanySettings(),
  ]);

  const activeAssignByUid = new Map(
    assignSnap.docs.map((d) => {
      const a = d.data() as WorkflowAssignmentRecord;
      return [a.candidateUid, a];
    })
  );
  const offers = offersSnap.docs.map((d) => d.data() as OfferLetterData);
  const acceptances = accSnap.docs.map((d) => d.data() as OfferAcceptanceRecord);

  const details: Array<{
    candidateUid: string;
    candidateId: string;
    workflowAssigned: boolean;
    unlockedCount: number;
    agreementsAssigned: number;
  }> = [];

  for (const doc of candsSnap.docs) {
    const candidate = doc.data() as CandidateRecord;
    if (
      candidate.profileStatus !== 'COMPLETED' ||
      ['COMPLETED', 'DECLINED', 'WITHDRAWN'].includes(candidate.onboardingStatus)
    ) {
      continue;
    }

    let workflowAssigned = false;
    let unlockedCount = 0;
    let assignment = activeAssignByUid.get(candidate.uid);

    if (!assignment) {
      const hasOffer = offers.some(
        (o) =>
          o.candidateUid === candidate.uid &&
          ['ISSUED', 'VIEWED', 'ACCEPTED'].includes(o.status)
      );
      if (hasOffer) {
        const workflow = await ensureDefaultDpWorkflow(actorUid);
        const created = await assignWorkflowToCandidate({
          candidateUid: candidate.uid,
          workflow,
          actorUid,
          dueDate: null,
          requestId,
        });
        assignment = created.assignment;
        workflowAssigned = true;

        const acceptedRecord = acceptances.find(
          (a) => a.candidateUid === candidate.uid && a.status === 'ACCEPTED'
        );
        if (acceptedRecord) {
          await completeTaskByProcessCode({
            candidateUid: candidate.uid,
            processCode: 'DP01',
            evidenceRef: acceptedRecord.id,
            actorUid,
            actorRole: 'ADMIN',
            requestId,
          }).catch(() => null);
        }
      }
    } else {
      const tasksBeforeSnap = await adminDb
        .collection('candidateTasks')
        .where('assignmentId', '==', assignment.id)
        .get();
      const lockedBefore = tasksBeforeSnap.docs.filter(
        (t) => (t.data() as CandidateTaskItem).status === 'LOCKED'
      ).length;

      await recalculateAndUnlockWorkflow(candidate.uid, assignment.id);

      const tasksAfterSnap = await adminDb
        .collection('candidateTasks')
        .where('assignmentId', '==', assignment.id)
        .get();
      const lockedAfter = tasksAfterSnap.docs.filter(
        (t) => (t.data() as CandidateTaskItem).status === 'LOCKED'
      ).length;
      unlockedCount = Math.max(0, lockedBefore - lockedAfter);
    }

    let agreementsAssigned = 0;
    for (const agrType of ['NDA', 'INTERNSHIP_AGREEMENT'] as const) {
      const created = await assignApprovedAgreementToCandidateIfMissing({
        candidate,
        agreementType: agrType,
        actorUid,
        companyLegalName: company.companyLegalName,
      });
      if (created) agreementsAssigned += 1;
    }

    if (workflowAssigned || unlockedCount > 0 || agreementsAssigned > 0) {
      await createNotification({
        recipientUid: candidate.uid,
        type: 'GENERAL',
        title: 'Onboarding Ready to Continue',
        message:
          'Your onboarding templates and workflow steps have been updated. You can now continue your next onboarding step.',
        actionUrl: '/student/dashboard',
      });
    }

    details.push({
      candidateUid: candidate.uid,
      candidateId: candidate.candidateId,
      workflowAssigned,
      unlockedCount,
      agreementsAssigned,
    });
  }

  await recordAuditLog({
    eventType: 'ONBOARDING_MIGRATION_COMPLETED',
    actorUid,
    actorRole: 'ADMIN',
    action: `Migrated ${details.length} unfinished candidate onboarding records safely`,
    requestId,
    metadata: { migratedCount: details.length },
  });

  return { migratedCount: details.length, details };
}
