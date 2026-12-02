import crypto from 'node:crypto';
import { Router } from 'express';
import {
  adminOnboardingActionSchema,
  assignWorkflowSchema,
  createWorkflowSchema,
  DEFAULT_DP_TASKS,
  finalDeclarationSchema,
  formatCandidateDisplayName,
  validateWorkflowDependencies,
  waiveTaskSchema,
  withdrawalRequestSchema,
  type CandidateAgreementRecord,
  type CandidateDocumentRecord,
  type CandidateRecord,
  type CandidateTaskItem,
  type ExitWithdrawalRequest,
  type FinalDeclarationRecord,
  type OfferAcceptanceRecord,
  type OfferLetterData,
  type OnboardingApprovalRecord,
  type PolicyAcceptanceRecord,
  type PolicyRecord,
  type WorkflowAssignmentRecord,
  type WorkflowRecord,
  type WorkflowVersionRecord,
} from '@workdesk/shared';
import type { z } from 'zod';
import { isStorageConfigured } from '../config/env.js';
import { adminDb } from '../config/firebase.js';
import { authenticate, requireRole, requireSetupComplete } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { recordAuditLog } from '../services/auditService.js';
import { getCompanySettings } from '../services/companySettingsService.js';
import {
  createNotification,
  notifyAdmins,
  sendAdminEventEmailSafe,
  sendCandidateEventEmailSafe,
} from '../services/notificationService.js';
import {
  generateCompletionAcknowledgementPdfBuffer,
  generateDeclarationPdfBuffer,
} from '../services/pdfService.js';
import { readPrivateFile, savePrivateFile } from '../services/storageService.js';
import {
  assertStudentStepUnlocked,
  assignWorkflowToCandidate,
  completeTaskByProcessCode,
  ensureDefaultDpWorkflow,
  getStudentStepRoute,
  recalculateAndUnlockWorkflow,
} from '../services/workflowEngineService.js';
import { Errors } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export const workflowRouter = Router();

// ============================================================================
// ADMIN WORKFLOW BUILDER (/api/v1/admin/workflows)
// ============================================================================

workflowRouter.get(
  '/admin/workflows',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      await ensureDefaultDpWorkflow(req.auth!.uid);
      const snap = await adminDb.collection('workflows').orderBy('createdAt', 'desc').get();
      const workflows = snap.docs.map((d) => d.data() as WorkflowRecord);
      sendSuccess(res, workflows);
    } catch (err) {
      next(err);
    }
  }
);

workflowRouter.get(
  '/admin/workflows/:id',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const snap = await adminDb.collection('workflows').doc(id).get();
      if (!snap.exists) throw Errors.notFound('Workflow not found');
      sendSuccess(res, snap.data());
    } catch (err) {
      next(err);
    }
  }
);

workflowRouter.post(
  '/admin/workflows',
  authenticate,
  requireRole('ADMIN'),
  validateBody(createWorkflowSchema),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof createWorkflowSchema>;
      const depCheck = validateWorkflowDependencies(body.tasks);
      if (!depCheck.valid) {
        throw Errors.badRequest(depCheck.error || 'Invalid task dependencies');
      }

      const existing = await adminDb
        .collection('workflows')
        .where('code', '==', body.code)
        .limit(1)
        .get();
      if (!existing.empty) {
        throw Errors.conflict(`Workflow with code ${body.code} already exists.`);
      }

      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      const workflow: WorkflowRecord = {
        id,
        name: body.name,
        code: body.code,
        description: body.description,
        status: 'DRAFT',
        currentVersion: 1,
        isDefault: body.isDefault,
        tasks: body.tasks.map((t) => ({
          ...t,
          id: t.id || crypto.randomUUID(),
        })),
        createdBy: req.auth!.uid,
        createdAt: now,
        updatedAt: now,
        publishedAt: null,
      };

      await adminDb.collection('workflows').doc(id).set(workflow);

      await recordAuditLog({
        eventType: 'WORKFLOW_CREATED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        action: `Created workflow ${workflow.name} (${workflow.code})`,
        requestId: req.requestId,
        metadata: { workflowId: id, code: workflow.code },
      });

      sendSuccess(res, workflow, 201);
    } catch (err) {
      next(err);
    }
  }
);

workflowRouter.patch(
  '/admin/workflows/:id',
  authenticate,
  requireRole('ADMIN'),
  validateBody(createWorkflowSchema.partial()),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const ref = adminDb.collection('workflows').doc(id);
      const snap = await ref.get();
      if (!snap.exists) throw Errors.notFound('Workflow not found');

      const existing = snap.data() as WorkflowRecord;
      const body = req.body as Partial<z.infer<typeof createWorkflowSchema>>;
      if (body.tasks) {
        const depCheck = validateWorkflowDependencies(body.tasks);
        if (!depCheck.valid) {
          throw Errors.badRequest(depCheck.error || 'Invalid task dependencies');
        }
      }

      const now = new Date().toISOString();
      const nextVersion =
        existing.status === 'PUBLISHED' ? existing.currentVersion + 1 : existing.currentVersion;

      const updated: WorkflowRecord = {
        ...existing,
        ...body,
        tasks: body.tasks
          ? body.tasks.map((t) => ({ ...t, id: t.id || crypto.randomUUID() }))
          : existing.tasks,
        currentVersion: nextVersion,
        status: existing.status === 'PUBLISHED' ? 'DRAFT' : existing.status,
        updatedAt: now,
      };

      await ref.set(updated);
      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  }
);

workflowRouter.post(
  '/admin/workflows/:id/publish',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const ref = adminDb.collection('workflows').doc(id);
      const snap = await ref.get();
      if (!snap.exists) throw Errors.notFound('Workflow not found');

      const wf = snap.data() as WorkflowRecord;
      if (!wf.tasks || wf.tasks.length === 0) {
        throw Errors.badRequest('Cannot publish a workflow with no tasks.');
      }
      const depCheck = validateWorkflowDependencies(wf.tasks);
      if (!depCheck.valid) {
        throw Errors.badRequest(depCheck.error || 'Circular or invalid task dependencies');
      }

      const now = new Date().toISOString();
      const versionRecord: WorkflowVersionRecord = {
        id: `${id}_v${wf.currentVersion}`,
        workflowId: id,
        version: wf.currentVersion,
        name: wf.name,
        tasks: wf.tasks,
        publishedBy: req.auth!.uid,
        publishedAt: now,
      };

      const batch = adminDb.batch();
      batch.update(ref, {
        status: 'PUBLISHED',
        publishedAt: now,
        updatedAt: now,
      });
      batch.set(adminDb.collection('workflowVersions').doc(versionRecord.id), versionRecord);
      await batch.commit();

      await recordAuditLog({
        eventType: 'WORKFLOW_PUBLISHED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        action: `Published workflow ${wf.name} v${wf.currentVersion}`,
        requestId: req.requestId,
        metadata: { workflowId: id, version: wf.currentVersion },
      });

      const updated = await ref.get();
      sendSuccess(res, updated.data());
    } catch (err) {
      next(err);
    }
  }
);

workflowRouter.post(
  '/admin/workflows/:id/duplicate',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const snap = await adminDb.collection('workflows').doc(id).get();
      if (!snap.exists) throw Errors.notFound('Workflow not found');

      const src = snap.data() as WorkflowRecord;
      const newId = crypto.randomUUID();
      const now = new Date().toISOString();
      const copy: WorkflowRecord = {
        ...src,
        id: newId,
        name: `${src.name} (Copy)`,
        code: `${src.code}-COPY-${Date.now().toString().slice(-4)}`,
        status: 'DRAFT',
        currentVersion: 1,
        isDefault: false,
        tasks: src.tasks.map((t) => ({ ...t, id: crypto.randomUUID() })),
        createdBy: req.auth!.uid,
        createdAt: now,
        updatedAt: now,
        publishedAt: null,
      };

      await adminDb.collection('workflows').doc(newId).set(copy);
      sendSuccess(res, copy, 201);
    } catch (err) {
      next(err);
    }
  }
);

workflowRouter.post(
  '/admin/workflows/:id/archive',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const ref = adminDb.collection('workflows').doc(id);
      const snap = await ref.get();
      if (!snap.exists) throw Errors.notFound('Workflow not found');

      const now = new Date().toISOString();
      await ref.update({ status: 'ARCHIVED', updatedAt: now });

      await recordAuditLog({
        eventType: 'WORKFLOW_ARCHIVED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        action: `Archived workflow ${id}`,
        requestId: req.requestId,
      });

      sendSuccess(res, { status: 'ARCHIVED' });
    } catch (err) {
      next(err);
    }
  }
);

workflowRouter.post(
  '/admin/workflows/:id/assign',
  authenticate,
  requireRole('ADMIN'),
  validateBody(assignWorkflowSchema),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const wfSnap = await adminDb.collection('workflows').doc(id).get();
      if (!wfSnap.exists) throw Errors.notFound('Workflow not found');
      const workflow = wfSnap.data() as WorkflowRecord;

      const { targetType, targetIds, dueDate, migrateExisting } = req.body as z.infer<
        typeof assignWorkflowSchema
      >;

      let candidateUids: string[] = [];
      if (targetType === 'CANDIDATE') {
        candidateUids = targetIds;
      } else if (targetType === 'DEPARTMENT') {
        const snap = await adminDb.collection('candidates').get();
        candidateUids = snap.docs
          .map((d) => d.data() as CandidateRecord)
          .filter((c) => c.departmentId && targetIds.includes(c.departmentId) && c.profileStatus === 'COMPLETED')
          .map((c) => c.uid);
      } else if (targetType === 'BATCH') {
        const snap = await adminDb.collection('candidates').get();
        candidateUids = snap.docs
          .map((d) => d.data() as CandidateRecord)
          .filter((c) => c.batchId && targetIds.includes(c.batchId) && c.profileStatus === 'COMPLETED')
          .map((c) => c.uid);
      }

      if (candidateUids.length === 0) {
        throw Errors.badRequest('No eligible candidates (with completed profiles) found for assignment.');
      }

      const assigned: Array<{ uid: string; assignmentId: string }> = [];
      const skipped: Array<{ uid: string; reason: string }> = [];

      for (const uid of candidateUids) {
        try {
          const result = await assignWorkflowToCandidate({
            candidateUid: uid,
            workflow,
            actorUid: req.auth!.uid,
            dueDate: dueDate || null,
            requestId: req.requestId,
            migrateExisting,
          });
          assigned.push({ uid, assignmentId: result.assignment.id });
        } catch (err) {
          skipped.push({
            uid,
            reason: err instanceof Error ? err.message : 'Skipped',
          });
        }
      }

      sendSuccess(res, { assignedCount: assigned.length, assigned, skipped });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================================
// ADMIN ONBOARDING MANAGEMENT & DP10 FINAL APPROVAL (/api/v1/admin/onboarding)
// ============================================================================

workflowRouter.get(
  '/admin/onboarding',
  authenticate,
  requireRole('ADMIN'),
  async (_req, res, next) => {
    try {
      const [candsSnap, assignSnap, tasksSnap, offersSnap, docsSnap, agrSnap] = await Promise.all([
        adminDb.collection('candidates').get(),
        adminDb.collection('workflowAssignments').where('status', '==', 'ACTIVE').get(),
        adminDb.collection('candidateTasks').get(),
        adminDb.collection('offerLetters').get(),
        adminDb.collection('documents').get(),
        adminDb.collection('candidateAgreements').get(),
      ]);

      const candidates = candsSnap.docs.map((d) => d.data() as CandidateRecord);
      const assignments = assignSnap.docs.map((d) => d.data() as WorkflowAssignmentRecord);
      const assignByUid = new Map(assignments.map((a) => [a.candidateUid, a]));
      const tasks = tasksSnap.docs.map((d) => d.data() as CandidateTaskItem);
      const offers = offersSnap.docs.map((d) => d.data() as OfferLetterData);
      const docs = docsSnap.docs.map((d) => d.data() as CandidateDocumentRecord);
      const agreements = agrSnap.docs.map((d) => d.data() as CandidateAgreementRecord);

      const nowIso = new Date().toISOString();

      const stats = {
        totalAssigned: assignments.length,
        awaitingAssignment: candidates.filter((c) => c.onboardingStatus === 'AWAITING_ASSIGNMENT')
          .length,
        notStarted: candidates.filter((c) => c.onboardingStatus === 'NOT_STARTED').length,
        inProgress: candidates.filter((c) => c.onboardingStatus === 'IN_PROGRESS').length,
        offerAcceptancePending: offers.filter((o) => o.status === 'ISSUED' || o.status === 'VIEWED')
          .length,
        documentUploadPending: tasks.filter(
          (t) => t.processCode === 'DP04' && ['NOT_STARTED', 'IN_PROGRESS', 'ACTION_REQUIRED'].includes(t.status)
        ).length,
        documentVerificationPending: docs.filter(
          (d) => d.status === 'UPLOADED' || d.status === 'UNDER_REVIEW'
        ).length,
        agreementSigningPending: agreements.filter((a) => a.status === 'PENDING').length,
        actionRequired: candidates.filter((c) => c.onboardingStatus === 'ACTION_REQUIRED').length,
        overdueOnboarding: assignments.filter((a) => a.dueDate && a.dueDate < nowIso).length,
        finalApprovalPending: tasks.filter(
          (t) => t.processCode === 'DP10' && t.status === 'NOT_STARTED'
        ).length,
        completedOnboarding: candidates.filter((c) => c.onboardingStatus === 'COMPLETED').length,
        declinedOffers: candidates.filter((c) => c.onboardingStatus === 'DECLINED').length,
        withdrawnCandidates: candidates.filter((c) => c.onboardingStatus === 'WITHDRAWN').length,
      };

      const rows = candidates
        .filter((c) => c.profileStatus === 'COMPLETED')
        .map((c) => {
          const a = assignByUid.get(c.uid);
          return {
            uid: c.uid,
            candidateId: c.candidateId,
            displayName: formatCandidateDisplayName(c),
            departmentId: c.departmentId,
            departmentName: c.administrativeInformation?.departmentName || '',
            batchId: c.batchId,
            batchName: c.administrativeInformation?.batchName || '',
            onboardingStatus: c.onboardingStatus,
            workflowId: a?.workflowId || null,
            workflowName: a?.workflowName || null,
            workflowVersion: a?.workflowVersion || null,
            progressPercentage: a?.progressPercentage ?? 0,
            currentProcessCode: a?.currentProcessCode || null,
            dueDate: a?.dueDate || null,
            updatedAt: c.updatedAt,
          };
        });

      sendSuccess(res, { stats, candidates: rows });
    } catch (err) {
      next(err);
    }
  }
);

workflowRouter.get(
  '/admin/onboarding/:uid',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const uid = String(req.params.uid);
      const [
        candSnap,
        assignSnap,
        tasksSnap,
        offersSnap,
        docsSnap,
        agrSnap,
        polAccSnap,
        declSnap,
        appSnap,
      ] = await Promise.all([
        adminDb.collection('candidates').doc(uid).get(),
        adminDb.collection('workflowAssignments').where('candidateUid', '==', uid).get(),
        adminDb.collection('candidateTasks').where('candidateUid', '==', uid).get(),
        adminDb.collection('offerLetters').where('candidateUid', '==', uid).get(),
        adminDb.collection('documents').where('candidateUid', '==', uid).get(),
        adminDb.collection('candidateAgreements').where('candidateUid', '==', uid).get(),
        adminDb.collection('policyAcceptances').where('candidateUid', '==', uid).get(),
        adminDb.collection('declarations').where('candidateUid', '==', uid).get(),
        adminDb.collection('onboardingApprovals').where('candidateUid', '==', uid).get(),
      ]);

      if (!candSnap.exists) throw Errors.notFound('Candidate not found');

      const assignments = assignSnap.docs.map((d) => d.data() as WorkflowAssignmentRecord);
      const activeAssignment =
        assignments.find((a) => a.status === 'ACTIVE') ||
        assignments.find((a) => a.status === 'COMPLETED') ||
        assignments[0] ||
        null;

      const tasks = tasksSnap.docs
        .map((d) => d.data() as CandidateTaskItem)
        .filter((t) => !activeAssignment || t.assignmentId === activeAssignment.id)
        .sort((a, b) => a.order - b.order);

      sendSuccess(res, {
        candidate: candSnap.data(),
        assignment: activeAssignment,
        tasks,
        offers: offersSnap.docs.map((d) => d.data()),
        documents: docsSnap.docs.map((d) => d.data()),
        agreements: agrSnap.docs.map((d) => d.data()),
        policyAcceptances: polAccSnap.docs.map((d) => d.data()),
        declarations: declSnap.docs.map((d) => d.data()),
        approvals: appSnap.docs.map((d) => d.data()),
      });
    } catch (err) {
      next(err);
    }
  }
);

// Waive a specific task
workflowRouter.post(
  '/admin/onboarding/:uid/tasks/:taskId/waive',
  authenticate,
  requireRole('ADMIN'),
  validateBody(waiveTaskSchema),
  async (req, res, next) => {
    try {
      const uid = String(req.params.uid);
      const taskId = String(req.params.taskId);
      const { reason } = req.body as z.infer<typeof waiveTaskSchema>;

      const taskRef = adminDb.collection('candidateTasks').doc(taskId);
      const taskSnap = await taskRef.get();
      if (!taskSnap.exists) throw Errors.notFound('Task not found');
      const task = taskSnap.data() as CandidateTaskItem;
      if (task.candidateUid !== uid) throw Errors.forbidden();

      const now = new Date().toISOString();
      await taskRef.update({
        status: 'WAIVED',
        waiverReason: reason,
        waivedBy: req.auth!.uid,
        completedAt: now,
        updatedAt: now,
      });

      await recalculateAndUnlockWorkflow(uid, task.assignmentId);

      await recordAuditLog({
        eventType: 'TASK_WAIVED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        targetUid: uid,
        action: `Waived task ${task.processCode} (${task.title})`,
        requestId: req.requestId,
        metadata: { taskId, processCode: task.processCode, reason },
      });

      sendSuccess(res, { waived: true });
    } catch (err) {
      next(err);
    }
  }
);

// DP10 Final HR Approval (idempotent, verifies all mandatory prerequisites)
workflowRouter.post(
  '/admin/onboarding/:uid/approve',
  authenticate,
  requireRole('ADMIN'),
  validateBody(adminOnboardingActionSchema),
  async (req, res, next) => {
    try {
      const uid = String(req.params.uid);
      const { remarks } = req.body as z.infer<typeof adminOnboardingActionSchema>;

      const [candSnap, assignSnap, offersSnap, docsSnap, agrSnap, declSnap, existingAppSnap] =
        await Promise.all([
          adminDb.collection('candidates').doc(uid).get(),
          adminDb
            .collection('workflowAssignments')
            .where('candidateUid', '==', uid)
            .where('status', '==', 'ACTIVE')
            .limit(1)
            .get(),
          adminDb.collection('offerLetters').where('candidateUid', '==', uid).get(),
          adminDb.collection('documents').where('candidateUid', '==', uid).get(),
          adminDb.collection('candidateAgreements').where('candidateUid', '==', uid).get(),
          adminDb.collection('declarations').where('candidateUid', '==', uid).get(),
          adminDb.collection('onboardingApprovals').where('candidateUid', '==', uid).limit(1).get(),
        ]);

      if (!candSnap.exists) throw Errors.notFound('Candidate not found');
      const candidate = candSnap.data() as CandidateRecord;

      // Idempotency: if already approved, return existing approval record
      if (candidate.onboardingStatus === 'COMPLETED' && !existingAppSnap.empty) {
        sendSuccess(res, existingAppSnap.docs[0]!.data());
        return;
      }

      if (assignSnap.empty) {
        throw Errors.badRequest('No active onboarding workflow assignment found.');
      }
      const assignment = assignSnap.docs[0]!.data() as WorkflowAssignmentRecord;

      const tasksSnap = await adminDb
        .collection('candidateTasks')
        .where('assignmentId', '==', assignment.id)
        .get();
      const tasks = tasksSnap.docs.map((d) => d.data() as CandidateTaskItem);

      // Verify all mandatory tasks before DP10 are COMPLETED or WAIVED
      const incompleteMandatory = tasks.filter(
        (t) =>
          t.isMandatory &&
          t.processCode !== 'DP10' &&
          t.status !== 'COMPLETED' &&
          t.status !== 'WAIVED'
      );
      if (incompleteMandatory.length > 0) {
        throw Errors.badRequest(
          `Cannot approve onboarding. Incomplete mandatory tasks: ${incompleteMandatory
            .map((t) => t.processCode)
            .join(', ')}`
        );
      }

      // Verify accepted offer if offers exist
      const offers = offersSnap.docs.map((d) => d.data() as OfferLetterData);
      if (offers.length > 0 && !offers.some((o) => o.status === 'ACCEPTED')) {
        throw Errors.badRequest('Candidate does not have an accepted offer letter.');
      }

      // Verify all mandatory documents are VERIFIED or WAIVED
      const docs = docsSnap.docs.map((d) => d.data() as CandidateDocumentRecord);
      const unverifiedDocs = docs.filter(
        (d) => d.isMandatory && d.status !== 'VERIFIED' && d.status !== 'WAIVED'
      );
      if (unverifiedDocs.length > 0) {
        throw Errors.badRequest(
          `Cannot approve onboarding. Unverified mandatory documents: ${unverifiedDocs
            .map((d) => d.title)
            .join(', ')}`
        );
      }

      // Verify all assigned agreements are SIGNED
      const agreements = agrSnap.docs.map((d) => d.data() as CandidateAgreementRecord);
      const unsignedAgr = agreements.filter((a) => a.status === 'PENDING');
      if (unsignedAgr.length > 0) {
        throw Errors.badRequest(
          `Cannot approve onboarding. Unsigned agreements: ${unsignedAgr
            .map((a) => a.title)
            .join(', ')}`
        );
      }

      // Verify final declaration exists if DP09 is in workflow
      if (tasks.some((t) => t.processCode === 'DP09') && declSnap.empty) {
        throw Errors.badRequest('Final candidate declaration (DP09) has not been submitted.');
      }

      const now = new Date().toISOString();
      const approvalId = crypto.randomUUID();
      const approvalRef = `HB-ONB-APP-${candidate.candidateId}-${Date.now().toString().slice(-4)}`;

      const approval: OnboardingApprovalRecord = {
        id: approvalId,
        candidateUid: uid,
        candidateId: candidate.candidateId,
        assignmentId: assignment.id,
        approvalReference: approvalRef,
        approvedByUid: req.auth!.uid,
        approvedAt: now,
        remarks,
        completionPdfStoragePath: null,
        documentSha256: null,
        requestId: req.requestId,
      };

      const company = await getCompanySettings();
      const { buffer, sha256 } = await generateCompletionAcknowledgementPdfBuffer(
        approval,
        candidate,
        company
      );
      if (isStorageConfigured()) {
        const storagePath = `candidates/${uid}/onboarding/${assignment.id}/completion.pdf`;
        await savePrivateFile(storagePath, buffer, 'application/pdf');
        approval.completionPdfStoragePath = storagePath;
      } else {
        approval.completionPdfStoragePath = null;
      }
      approval.documentSha256 = sha256;

      const batch = adminDb.batch();
      batch.set(adminDb.collection('onboardingApprovals').doc(approvalId), approval);
      const dp10 = tasks.find((t) => t.processCode === 'DP10');
      if (dp10) {
        batch.update(adminDb.collection('candidateTasks').doc(dp10.id), {
          status: 'COMPLETED',
          completedAt: now,
          adminRemarks: remarks,
          evidenceRef: approvalId,
          updatedAt: now,
        });
      }
      batch.update(adminDb.collection('workflowAssignments').doc(assignment.id), {
        status: 'COMPLETED',
        completedAt: now,
        progressPercentage: 100,
        currentProcessCode: null,
      });
      batch.update(adminDb.collection('candidates').doc(uid), {
        onboardingStatus: 'COMPLETED',
        updatedAt: now,
      });
      await batch.commit();

      await createNotification({
        recipientUid: uid,
        type: 'GENERAL',
        title: 'Onboarding Approved & Completed',
        message:
          'Congratulations! Your onboarding has been approved by HR. You can now download your completion acknowledgement.',
        actionUrl: '/student/onboarding',
      });

      await sendCandidateEventEmailSafe({
        candidateUid: uid,
        eventKey: 'FINAL_ONBOARDING_APPROVAL',
        actionUrl: '/student/onboarding',
        actionLabel: 'View Completion Acknowledgement',
        idempotencyKey: `final_approval:${uid}:${assignment.id}`,
        metaRows: [{ label: 'Approval Reference', value: approvalRef }],
      });

      await recordAuditLog({
        eventType: 'ONBOARDING_APPROVED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        targetUid: uid,
        action: `Approved final onboarding (${approvalRef})`,
        requestId: req.requestId,
        metadata: { approvalId, approvalRef, sha256 },
      });

      sendSuccess(res, approval);
    } catch (err) {
      next(err);
    }
  }
);

workflowRouter.post(
  '/admin/onboarding/:uid/request-correction',
  authenticate,
  requireRole('ADMIN'),
  validateBody(adminOnboardingActionSchema),
  async (req, res, next) => {
    try {
      const uid = String(req.params.uid);
      const { remarks, returnProcessCode } = req.body as z.infer<
        typeof adminOnboardingActionSchema
      >;
      if (!remarks.trim()) throw Errors.badRequest('Correction remarks are required.');

      const assignSnap = await adminDb
        .collection('workflowAssignments')
        .where('candidateUid', '==', uid)
        .where('status', '==', 'ACTIVE')
        .limit(1)
        .get();
      if (assignSnap.empty) throw Errors.notFound('Active workflow assignment not found');

      const assignment = assignSnap.docs[0]!.data() as WorkflowAssignmentRecord;
      const tasksSnap = await adminDb
        .collection('candidateTasks')
        .where('assignmentId', '==', assignment.id)
        .get();

      const tasks = tasksSnap.docs.map((d) => d.data() as CandidateTaskItem);
      const target =
        (returnProcessCode && tasks.find((t) => t.processCode === returnProcessCode)) ||
        tasks.find((t) => t.processCode === 'DP09');

      const now = new Date().toISOString();
      if (target) {
        await adminDb.collection('candidateTasks').doc(target.id).update({
          status: 'ACTION_REQUIRED',
          adminRemarks: remarks,
          updatedAt: now,
        });
      }

      await adminDb.collection('candidates').doc(uid).update({
        onboardingStatus: 'ACTION_REQUIRED',
        updatedAt: now,
      });

      await Promise.all([
        createNotification({
          recipientUid: uid,
          type: 'GENERAL',
          title: 'Onboarding Correction Requested',
          message: `HR requested a correction${target ? ` on ${target.processCode}` : ''}: ${remarks}`,
          actionUrl: target ? getStudentStepRoute(target.processCode) : '/student/onboarding',
        }),
        sendCandidateEventEmailSafe({
          candidateUid: uid,
          eventKey: 'PENDING_TASK_REMINDER',
          actionUrl: target ? getStudentStepRoute(target.processCode) : '/student/onboarding',
          actionLabel: 'Complete Requested Correction',
          idempotencyKey: `correction:${uid}:${target?.processCode || 'ALL'}:${now.slice(0, 16)}`,
          variables: {
            taskName: `${target ? target.processCode : 'Onboarding'} Correction Requested: ${remarks}`,
          },
          metaRows: [
            { label: 'Stage', value: target ? `${target.processCode} — ${target.title}` : 'Onboarding' },
            { label: 'HR Remarks', value: remarks },
          ],
        }),
      ]);

      await recordAuditLog({
        eventType: 'ONBOARDING_CORRECTION_REQUESTED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        targetUid: uid,
        action: `Requested onboarding correction (${returnProcessCode || 'GENERAL'})`,
        requestId: req.requestId,
        metadata: { remarks, returnProcessCode },
      });

      sendSuccess(res, { status: 'ACTION_REQUIRED' });
    } catch (err) {
      next(err);
    }
  }
);

workflowRouter.post(
  '/admin/onboarding/:uid/hold',
  authenticate,
  requireRole('ADMIN'),
  validateBody(adminOnboardingActionSchema),
  async (req, res, next) => {
    try {
      const uid = String(req.params.uid);
      const { remarks } = req.body as z.infer<typeof adminOnboardingActionSchema>;

      const assignSnap = await adminDb
        .collection('workflowAssignments')
        .where('candidateUid', '==', uid)
        .where('status', '==', 'ACTIVE')
        .limit(1)
        .get();
      if (assignSnap.empty) throw Errors.notFound('Active workflow assignment not found');

      const now = new Date().toISOString();
      await assignSnap.docs[0]!.ref.update({ status: 'ON_HOLD' });
      await adminDb.collection('candidates').doc(uid).update({
        onboardingStatus: 'ACTION_REQUIRED',
        updatedAt: now,
      });

      await recordAuditLog({
        eventType: 'ONBOARDING_ON_HOLD',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        targetUid: uid,
        action: 'Placed candidate onboarding on hold',
        requestId: req.requestId,
        metadata: { remarks },
      });

      sendSuccess(res, { status: 'ON_HOLD' });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================================
// STUDENT ONBOARDING, DECLARATION, COMPLETION, RECORDS & WITHDRAWAL
// ============================================================================

workflowRouter.get(
  '/student/onboarding',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const [candSnap, assignSnap, tasksSnap, appSnap] = await Promise.all([
        adminDb.collection('candidates').doc(uid).get(),
        adminDb.collection('workflowAssignments').where('candidateUid', '==', uid).get(),
        adminDb.collection('candidateTasks').where('candidateUid', '==', uid).get(),
        adminDb.collection('onboardingApprovals').where('candidateUid', '==', uid).limit(1).get(),
      ]);

      const candidate = candSnap.data() as CandidateRecord;
      const assignments = assignSnap.docs.map((d) => d.data() as WorkflowAssignmentRecord);
      const activeAssignment =
        assignments.find((a) => a.status === 'ACTIVE') ||
        assignments.find((a) => a.status === 'COMPLETED') ||
        assignments[0] ||
        null;

      const dp04Def = DEFAULT_DP_TASKS.find((d) => d.processCode === 'DP04');
      const tasks = activeAssignment
        ? tasksSnap.docs
            .map((d) => {
              const t = d.data() as CandidateTaskItem;
              if (t.processCode === 'DP04' && dp04Def) {
                return {
                  ...t,
                  description: dp04Def.description,
                  instructions: dp04Def.instructions,
                };
              }
              return t;
            })
            .filter((t) => t.assignmentId === activeAssignment.id)
            .sort((a, b) => a.order - b.order)
        : [];

      const safeAdminInfo = { ...(candidate.administrativeInformation || {}) };
      delete safeAdminInfo.internalNotes;

      sendSuccess(res, {
        candidate: { ...candidate, administrativeInformation: safeAdminInfo },
        assignment: activeAssignment,
        tasks,
        approval: appSnap.empty ? null : appSnap.docs[0]!.data(),
      });
    } catch (err) {
      next(err);
    }
  }
);

workflowRouter.get(
  '/student/onboarding/tasks',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const assignSnap = await adminDb
        .collection('workflowAssignments')
        .where('candidateUid', '==', uid)
        .where('status', '==', 'ACTIVE')
        .limit(1)
        .get();

      if (assignSnap.empty) {
        sendSuccess(res, []);
        return;
      }

      const assignment = assignSnap.docs[0]!.data() as WorkflowAssignmentRecord;
      const tasksSnap = await adminDb
        .collection('candidateTasks')
        .where('assignmentId', '==', assignment.id)
        .orderBy('order', 'asc')
        .get();

      sendSuccess(res, tasksSnap.docs.map((d) => d.data()));
    } catch (err) {
      next(err);
    }
  }
);

workflowRouter.get(
  '/student/onboarding/tasks/:taskId',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const taskId = String(req.params.taskId);
      const snap = await adminDb.collection('candidateTasks').doc(taskId).get();
      if (!snap.exists) throw Errors.notFound('Task not found');

      const task = snap.data() as CandidateTaskItem;
      if (task.candidateUid !== uid) throw Errors.forbidden();

      sendSuccess(res, task);
    } catch (err) {
      next(err);
    }
  }
);

workflowRouter.post(
  '/student/onboarding/tasks/:taskId/start',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const taskId = String(req.params.taskId);
      const ref = adminDb.collection('candidateTasks').doc(taskId);
      const snap = await ref.get();
      if (!snap.exists) throw Errors.notFound('Task not found');

      const task = snap.data() as CandidateTaskItem;
      if (task.candidateUid !== uid) throw Errors.forbidden();
      if (task.status === 'LOCKED') {
        throw Errors.forbidden('This task is locked until prerequisite tasks are completed.');
      }

      const now = new Date().toISOString();
      if (task.status === 'NOT_STARTED') {
        await ref.update({
          status: 'IN_PROGRESS',
          startedAt: now,
          updatedAt: now,
        });
        await recalculateAndUnlockWorkflow(uid, task.assignmentId);
      }

      const updated = await ref.get();
      sendSuccess(res, updated.data());
    } catch (err) {
      next(err);
    }
  }
);

workflowRouter.get(
  '/student/onboarding/access',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const step = String(req.query.step || '').trim().toUpperCase();
      if (!step) throw Errors.badRequest('step query parameter is required');

      // Check if candidate is currently waiting on Admin (DP05 / DP10)
      const assignSnap = await adminDb
        .collection('workflowAssignments')
        .where('candidateUid', '==', uid)
        .where('status', '==', 'ACTIVE')
        .limit(1)
        .get();

      if (!assignSnap.empty) {
        const assignment = assignSnap.docs[0]!.data() as WorkflowAssignmentRecord;
        const tasksSnap = await adminDb
          .collection('candidateTasks')
          .where('assignmentId', '==', assignment.id)
          .orderBy('order', 'asc')
          .get();
        const tasks = tasksSnap.docs.map((d) => d.data() as CandidateTaskItem);
        const currentTask = tasks.find((t) =>
          ['ACTION_REQUIRED', 'IN_PROGRESS', 'NOT_STARTED', 'SUBMITTED', 'UNDER_REVIEW'].includes(
            t.status
          )
        );
        if (currentTask?.responsibleParty === 'ADMIN') {
          sendSuccess(res, {
            allowed: false,
            waitingForAdmin: true,
            currentStep: currentTask.processCode,
            currentStepTitle: currentTask.title,
            redirectRoute: getStudentStepRoute(currentTask.processCode),
            message: 'Waiting for HR verification/approval.',
          });
          return;
        }
      }

      if (step === 'DP01') {
        sendSuccess(res, { allowed: true, waitingForAdmin: false, step: 'DP01' });
        return;
      }

      await assertStudentStepUnlocked(uid, step);
      sendSuccess(res, { allowed: true, waitingForAdmin: false, step });
    } catch (err) {
      next(err);
    }
  }
);

workflowRouter.post(
  '/student/onboarding/tasks/:taskId/submit',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const taskId = String(req.params.taskId);
      const ref = adminDb.collection('candidateTasks').doc(taskId);
      const snap = await ref.get();
      if (!snap.exists) throw Errors.notFound('Task not found');

      const task = snap.data() as CandidateTaskItem;
      if (task.candidateUid !== uid) throw Errors.forbidden();
      if (task.responsibleParty === 'ADMIN') {
        throw Errors.forbidden('Waiting for HR verification/approval. Administrative approval tasks cannot be submitted by candidates.');
      }
      await assertStudentStepUnlocked(uid, task.processCode);

      // Enforce dedicated flows for DP01, DP04, DP06, DP07, DP09
      if (['OFFER_ACCEPTANCE', 'DOCUMENT_UPLOAD', 'AGREEMENT_SIGNATURE', 'DECLARATION'].includes(task.taskType)) {
        throw Errors.badRequest(
          `Use the dedicated ${task.title} workflow to complete this task.`
        );
      }

      const studentRemarks = String((req.body as { remarks?: string })?.remarks || '');
      const completed = await completeTaskByProcessCode({
        candidateUid: uid,
        processCode: task.processCode,
        evidenceRef: `task_ack_${taskId}`,
        actorUid: uid,
        actorRole: 'STUDENT',
        requestId: req.requestId,
        studentRemarks,
      });

      sendSuccess(res, completed);
    } catch (err) {
      next(err);
    }
  }
);

workflowRouter.get(
  '/student/onboarding/progress',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const snap = await adminDb
        .collection('workflowAssignments')
        .where('candidateUid', '==', uid)
        .limit(1)
        .get();
      if (snap.empty) {
        sendSuccess(res, { progressPercentage: 0, status: 'AWAITING_ASSIGNMENT' });
        return;
      }
      const a = snap.docs[0]!.data() as WorkflowAssignmentRecord;
      sendSuccess(res, {
        progressPercentage: a.progressPercentage,
        status: a.status,
        currentProcessCode: a.currentProcessCode,
      });
    } catch (err) {
      next(err);
    }
  }
);

// DP09 Final Candidate Declaration
workflowRouter.post(
  '/student/onboarding/declaration',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  validateBody(finalDeclarationSchema),
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const body = req.body as z.infer<typeof finalDeclarationSchema>;

      const [candSnap, assignSnap] = await Promise.all([
        adminDb.collection('candidates').doc(uid).get(),
        adminDb
          .collection('workflowAssignments')
          .where('candidateUid', '==', uid)
          .where('status', '==', 'ACTIVE')
          .limit(1)
          .get(),
      ]);

      if (!candSnap.exists || assignSnap.empty) {
        throw Errors.badRequest('Active onboarding assignment is required.');
      }

      const candidate = candSnap.data() as CandidateRecord;
      const assignment = assignSnap.docs[0]!.data() as WorkflowAssignmentRecord;
      await assertStudentStepUnlocked(uid, 'DP09');

      const now = new Date().toISOString();
      const declId = crypto.randomUUID();
      const declaration: FinalDeclarationRecord = {
        id: declId,
        candidateUid: uid,
        candidateId: candidate.candidateId,
        assignmentId: assignment.id,
        candidateNameSnapshot: formatCandidateDisplayName(candidate),
        declarationText:
          'I hereby confirm that all personal, educational, and professional information submitted is accurate, all uploaded documents are authentic to the best of my knowledge, and I have reviewed and signed all assigned policies and agreements.',
        confirmedItems: body.confirmedItems,
        signatureMethod: body.signatureMethod,
        signatureValue: body.signatureValue,
        authConfirmationRef: `auth_${req.auth!.token.auth_time || Date.now()}`,
        pdfStoragePath: null,
        documentSha256: null,
        submittedAt: now,
        requestId: req.requestId,
      };

      const company = await getCompanySettings();
      const { buffer, sha256 } = await generateDeclarationPdfBuffer(declaration, candidate, company);
      if (isStorageConfigured()) {
        const storagePath = `candidates/${uid}/onboarding/${assignment.id}/declaration-${declId}.pdf`;
        await savePrivateFile(storagePath, buffer, 'application/pdf');
        declaration.pdfStoragePath = storagePath;
      } else {
        declaration.pdfStoragePath = null;
      }
      declaration.documentSha256 = sha256;

      await adminDb.collection('declarations').doc(declId).set(declaration);

      await completeTaskByProcessCode({
        candidateUid: uid,
        processCode: 'DP09',
        evidenceRef: declId,
        actorUid: uid,
        actorRole: 'STUDENT',
        requestId: req.requestId,
      });

      await recordAuditLog({
        eventType: 'FINAL_DECLARATION_SUBMITTED',
        actorUid: uid,
        actorRole: 'STUDENT',
        targetUid: uid,
        action: 'Submitted final candidate declaration (DP09)',
        requestId: req.requestId,
        metadata: { declId, sha256 },
      });

      const candName = formatCandidateDisplayName(candidate);
      await Promise.all([
        notifyAdmins({
          type: 'GENERAL',
          title: 'Final HR Approval Ready (DP10)',
          message: `${candName} (${candidate.candidateId}) submitted Final Candidate Declaration (DP09) and is awaiting Final HR Approval (DP10).`,
          actionUrl: `/admin/onboarding/${uid}`,
        }),
        sendAdminEventEmailSafe({
          eventKey: 'ADMIN_FINAL_DECLARATION_SUBMITTED',
          candidateUid: uid,
          subject: `Final HR Approval Ready (DP10): ${candName} (${candidate.candidateId})`,
          html: `<p>${candName} (${candidate.candidateId}) has submitted the Final Candidate Declaration (DP09) and is ready for Final HR Approval (DP10).</p>`,
          text: `${candName} (${candidate.candidateId}) has submitted the Final Candidate Declaration (DP09) and is ready for Final HR Approval (DP10).`,
        }),
      ]);

      sendSuccess(res, declaration, 201);
    } catch (err) {
      next(err);
    }
  }
);

workflowRouter.get(
  '/student/onboarding/completion',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const appSnap = await adminDb
        .collection('onboardingApprovals')
        .where('candidateUid', '==', uid)
        .limit(1)
        .get();

      if (appSnap.empty) {
        throw Errors.notFound('Onboarding completion approval not found');
      }
      sendSuccess(res, appSnap.docs[0]!.data());
    } catch (err) {
      next(err);
    }
  }
);

workflowRouter.get(
  '/student/onboarding/completion/pdf',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const appSnap = await adminDb
        .collection('onboardingApprovals')
        .where('candidateUid', '==', uid)
        .limit(1)
        .get();
      if (appSnap.empty) throw Errors.notFound('Completion acknowledgement not found');

      const approval = appSnap.docs[0]!.data() as OnboardingApprovalRecord;
      let buffer: Buffer;
      let contentType = 'application/pdf';

      if (approval.completionPdfStoragePath && isStorageConfigured()) {
        const file = await readPrivateFile(approval.completionPdfStoragePath);
        buffer = file.buffer;
        contentType = file.contentType;
      } else {
        const [candSnap, company] = await Promise.all([
          adminDb.collection('candidates').doc(uid).get(),
          getCompanySettings(),
        ]);
        if (!candSnap.exists) throw Errors.notFound('Candidate profile not found');
        const generated = await generateCompletionAcknowledgementPdfBuffer(
          approval,
          candSnap.data() as CandidateRecord,
          company
        );
        buffer = generated.buffer;
      }

      res.setHeader('Content-Type', contentType);
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="onboarding-completion-${approval.candidateId}.pdf"`
      );
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  }
);

// Student Records Center (/api/v1/student/records)
workflowRouter.get(
  '/student/records',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const [offersSnap, acceptSnap, polSnap, polAccSnap, docsSnap, agrSnap, declSnap, appSnap] =
        await Promise.all([
          adminDb.collection('offerLetters').where('candidateUid', '==', uid).get(),
          adminDb.collection('offerAcceptances').where('candidateUid', '==', uid).get(),
          adminDb.collection('policies').where('status', '==', 'PUBLISHED').get(),
          adminDb.collection('policyAcceptances').where('candidateUid', '==', uid).get(),
          adminDb.collection('documents').where('candidateUid', '==', uid).get(),
          adminDb.collection('candidateAgreements').where('candidateUid', '==', uid).get(),
          adminDb.collection('declarations').where('candidateUid', '==', uid).get(),
          adminDb.collection('onboardingApprovals').where('candidateUid', '==', uid).get(),
        ]);

      sendSuccess(res, {
        offers: offersSnap.docs.map((d) => d.data() as OfferLetterData),
        offerAcceptances: acceptSnap.docs.map((d) => d.data() as OfferAcceptanceRecord),
        policies: polSnap.docs.map((d) => d.data() as PolicyRecord),
        policyAcceptances: polAccSnap.docs.map((d) => d.data() as PolicyAcceptanceRecord),
        documents: docsSnap.docs.map((d) => d.data() as CandidateDocumentRecord),
        agreements: agrSnap.docs.map((d) => d.data() as CandidateAgreementRecord),
        declarations: declSnap.docs.map((d) => d.data() as FinalDeclarationRecord),
        approvals: appSnap.docs.map((d) => d.data() as OnboardingApprovalRecord),
      });
    } catch (err) {
      next(err);
    }
  }
);

// Student Formal Withdrawal (/api/v1/student/withdrawal)
workflowRouter.post(
  '/student/withdrawal',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  validateBody(withdrawalRequestSchema),
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const body = req.body as z.infer<typeof withdrawalRequestSchema>;

      const candSnap = await adminDb.collection('candidates').doc(uid).get();
      if (!candSnap.exists) throw Errors.notFound('Candidate not found');
      const candidate = candSnap.data() as CandidateRecord;

      const now = new Date().toISOString();
      const id = crypto.randomUUID();
      const record: ExitWithdrawalRequest = {
        id,
        candidateUid: uid,
        candidateId: candidate.candidateId,
        reason: body.reason,
        requestedDate: body.requestedDate,
        explanation: body.explanation,
        status: 'REQUESTED',
        adminResponse: '',
        reviewedBy: null,
        reviewedAt: null,
        createdAt: now,
        updatedAt: now,
      };

      const assignSnap = await adminDb
        .collection('workflowAssignments')
        .where('candidateUid', '==', uid)
        .where('status', '==', 'ACTIVE')
        .get();

      const batch = adminDb.batch();
      batch.set(adminDb.collection('exitRequests').doc(id), record);
      batch.update(adminDb.collection('candidates').doc(uid), {
        onboardingStatus: 'WITHDRAWN',
        updatedAt: now,
      });
      assignSnap.docs.forEach((d) => {
        batch.update(d.ref, { status: 'WITHDRAWN' });
      });
      await batch.commit();

      await recordAuditLog({
        eventType: 'WITHDRAWAL_REQUESTED',
        actorUid: uid,
        actorRole: 'STUDENT',
        targetUid: uid,
        action: `Submitted formal withdrawal request: ${body.reason}`,
        requestId: req.requestId,
        metadata: { withdrawalId: id, reason: body.reason },
      });

      sendSuccess(res, record, 201);
    } catch (err) {
      next(err);
    }
  }
);

workflowRouter.get(
  '/student/withdrawal',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const snap = await adminDb
        .collection('exitRequests')
        .where('candidateUid', '==', uid)
        .get();
      sendSuccess(res, snap.docs.map((d) => d.data()));
    } catch (err) {
      next(err);
    }
  }
);
