import crypto from 'node:crypto';
import {
  areTaskDependenciesSatisfied,
  calculateOnboardingProgress,
  DEFAULT_DP_TASKS,
  type CandidateRecord,
  type CandidateTaskItem,
  type WorkflowAssignmentRecord,
  type WorkflowRecord,
  type WorkflowTaskDefinition,
  type WorkflowVersionRecord,
} from '@workdesk/shared';
import { adminDb } from '../config/firebase.js';
import { Errors } from '../utils/errors.js';
import { recordAuditLog } from './auditService.js';
import {
  createNotification,
  sendCandidateEventEmailSafe,
} from './notificationService.js';

export async function ensureDefaultDpWorkflow(actorUid = 'SYSTEM'): Promise<WorkflowRecord> {
  const snap = await adminDb
    .collection('workflows')
    .where('code', '==', 'HB-DEFAULT-DP')
    .limit(1)
    .get();

  if (!snap.empty) {
    return snap.docs[0]!.data() as WorkflowRecord;
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const tasks: WorkflowTaskDefinition[] = DEFAULT_DP_TASKS.map((t) => ({
    id: crypto.randomUUID(),
    processCode: t.processCode,
    title: t.title,
    description: t.description,
    instructions: t.instructions,
    taskType: t.taskType,
    order: t.order,
    isMandatory: t.isMandatory,
    responsibleParty: t.responsibleParty,
    dependsOn: [...t.dependsOn],
    requiresApproval: t.requiresApproval,
    dueDaysFromAssignment: 14,
  }));

  const workflow: WorkflowRecord = {
    id,
    name: 'Heal Bharat Standard Onboarding (DP01–DP10)',
    code: 'HB-DEFAULT-DP',
    description:
      'Standard 10-stage candidate onboarding workflow covering offer acceptance, policies, document verification, agreements, and final HR approval.',
    status: 'PUBLISHED',
    currentVersion: 1,
    isDefault: true,
    tasks,
    createdBy: actorUid,
    createdAt: now,
    updatedAt: now,
    publishedAt: now,
  };

  const versionRecord: WorkflowVersionRecord = {
    id: `${id}_v1`,
    workflowId: id,
    version: 1,
    name: workflow.name,
    tasks,
    publishedBy: actorUid,
    publishedAt: now,
  };

  const batch = adminDb.batch();
  batch.set(adminDb.collection('workflows').doc(id), workflow);
  batch.set(adminDb.collection('workflowVersions').doc(versionRecord.id), versionRecord);
  await batch.commit();

  return workflow;
}

export async function assignWorkflowToCandidate(params: {
  candidateUid: string;
  workflow: WorkflowRecord;
  actorUid: string;
  dueDate: string | null;
  requestId: string;
  migrateExisting?: boolean;
}): Promise<{ assignment: WorkflowAssignmentRecord; tasks: CandidateTaskItem[] }> {
  const { candidateUid, workflow, actorUid, dueDate, requestId, migrateExisting } = params;

  if (workflow.status !== 'PUBLISHED') {
    throw Errors.badRequest('Only PUBLISHED workflows can be assigned to candidates.');
  }

  const candRef = adminDb.collection('candidates').doc(candidateUid);
  const candSnap = await candRef.get();
  if (!candSnap.exists) throw Errors.notFound('Candidate not found');
  const candidate = candSnap.data() as CandidateRecord;

  if (candidate.profileStatus !== 'COMPLETED') {
    throw Errors.badRequest('Candidate must complete their profile before workflow assignment.');
  }

  // Check if active assignment already exists
  const existingAssignments = await adminDb
    .collection('workflowAssignments')
    .where('candidateUid', '==', candidateUid)
    .where('status', '==', 'ACTIVE')
    .get();

  if (!existingAssignments.empty && !migrateExisting) {
    throw Errors.conflict(
      'Candidate already has an active onboarding workflow. Enable migration to supersede it.'
    );
  }

  const now = new Date().toISOString();
  const assignmentId = crypto.randomUUID();
  const tasks: CandidateTaskItem[] = [...workflow.tasks]
    .sort((a, b) => a.order - b.order)
    .map((t) => {
      const unlocked = t.dependsOn.length === 0;
      const computedDueDate =
        dueDate ||
        (t.dueDaysFromAssignment
          ? new Date(Date.now() + t.dueDaysFromAssignment * 86400000).toISOString()
          : null);
      return {
        id: crypto.randomUUID(),
        assignmentId,
        candidateUid,
        workflowId: workflow.id,
        workflowVersion: workflow.currentVersion,
        processCode: t.processCode,
        title: t.title,
        description: t.description,
        instructions: t.instructions,
        taskType: t.taskType,
        order: t.order,
        isMandatory: t.isMandatory,
        responsibleParty: t.responsibleParty,
        dependsOn: t.dependsOn,
        requiresApproval: t.requiresApproval,
        status: unlocked ? 'NOT_STARTED' : 'LOCKED',
        assignedAt: now,
        dueDate: computedDueDate,
        startedAt: null,
        submittedAt: null,
        completedAt: null,
        adminRemarks: '',
        studentRemarks: '',
        linkedPolicyIds: t.linkedPolicyIds || [],
        linkedAgreementIds: t.linkedAgreementIds || [],
        linkedRequirementIds: t.linkedRequirementIds || [],
        evidenceRef: null,
        updatedAt: now,
      };
    });

  const firstUnlocked = tasks.find((t) => t.status === 'NOT_STARTED');
  const assignment: WorkflowAssignmentRecord = {
    id: assignmentId,
    candidateUid,
    candidateId: candidate.candidateId,
    workflowId: workflow.id,
    workflowName: workflow.name,
    workflowVersion: workflow.currentVersion,
    status: 'ACTIVE',
    assignedBy: actorUid,
    assignedAt: now,
    dueDate,
    completedAt: null,
    progressPercentage: 0,
    currentProcessCode: firstUnlocked?.processCode || null,
  };

  const batch = adminDb.batch();
  existingAssignments.docs.forEach((d) => {
    batch.update(d.ref, { status: 'SUPERSEDED' });
  });
  batch.set(adminDb.collection('workflowAssignments').doc(assignmentId), assignment);
  for (const task of tasks) {
    batch.set(adminDb.collection('candidateTasks').doc(task.id), task);
  }
  batch.update(candRef, {
    onboardingStatus: 'NOT_STARTED',
    updatedAt: now,
  });
  await batch.commit();

  await createNotification({
    recipientUid: candidateUid,
    type: 'GENERAL',
    title: 'Onboarding Workflow Assigned',
    message: `Your onboarding workflow (${workflow.name}) has been assigned. You can now begin ${firstUnlocked?.processCode || 'your tasks'}.`,
    actionUrl: '/student/onboarding',
  });

  await recordAuditLog({
    eventType: 'WORKFLOW_ASSIGNED',
    actorUid,
    actorRole: 'ADMIN',
    targetUid: candidateUid,
    action: `Assigned workflow ${workflow.name} v${workflow.currentVersion}`,
    requestId,
    metadata: { assignmentId, workflowId: workflow.id, version: workflow.currentVersion },
  });

  return { assignment, tasks };
}

export async function recalculateAndUnlockWorkflow(
  candidateUid: string,
  assignmentId: string
): Promise<{ progressPercentage: number; currentProcessCode: string | null }> {
  const [tasksSnap, assignSnap] = await Promise.all([
    adminDb
      .collection('candidateTasks')
      .where('assignmentId', '==', assignmentId)
      .orderBy('order', 'asc')
      .get(),
    adminDb.collection('workflowAssignments').doc(assignmentId).get(),
  ]);

  if (!assignSnap.exists) return { progressPercentage: 0, currentProcessCode: null };

  const tasks = tasksSnap.docs.map((d) => d.data() as CandidateTaskItem);
  const now = new Date().toISOString();
  const batch = adminDb.batch();

  const unlockedStudentTasks: CandidateTaskItem[] = [];
  for (const task of tasks) {
    if (task.status === 'LOCKED' && areTaskDependenciesSatisfied(task, tasks)) {
      task.status = 'NOT_STARTED';
      task.updatedAt = now;
      batch.update(adminDb.collection('candidateTasks').doc(task.id), {
        status: 'NOT_STARTED',
        updatedAt: now,
      });
      if (task.responsibleParty === 'STUDENT' && task.processCode !== 'DP01') {
        unlockedStudentTasks.push(task);
      }
    }
  }

  const progressPercentage = calculateOnboardingProgress(tasks);
  const activeTask = tasks.find((t) =>
    ['NOT_STARTED', 'IN_PROGRESS', 'SUBMITTED', 'UNDER_REVIEW', 'ACTION_REQUIRED'].includes(
      t.status
    )
  );
  const currentProcessCode = activeTask?.processCode || null;

  batch.update(adminDb.collection('workflowAssignments').doc(assignmentId), {
    progressPercentage,
    currentProcessCode,
  });

  const assignment = assignSnap.data() as WorkflowAssignmentRecord;
  if (assignment.status === 'ACTIVE') {
    const anyActionReq = tasks.some((t) => t.status === 'ACTION_REQUIRED');
    const anyUnderReview = tasks.some((t) => t.status === 'UNDER_REVIEW' || t.status === 'SUBMITTED');
    const anyStarted = tasks.some((t) => t.status !== 'NOT_STARTED' && t.status !== 'LOCKED');

    let nextOnboardingStatus: CandidateRecord['onboardingStatus'] = 'IN_PROGRESS';
    if (anyActionReq) nextOnboardingStatus = 'ACTION_REQUIRED';
    else if (anyUnderReview) nextOnboardingStatus = 'UNDER_REVIEW';
    else if (!anyStarted) nextOnboardingStatus = 'NOT_STARTED';

    batch.update(adminDb.collection('candidates').doc(candidateUid), {
      onboardingStatus: nextOnboardingStatus,
      updatedAt: now,
    });
  }

  await batch.commit();

  for (const task of unlockedStudentTasks) {
    const actionUrl =
      task.processCode === 'DP04'
        ? '/student/documents'
        : task.processCode === 'DP06' || task.processCode === 'DP07'
        ? '/student/agreements'
        : '/student/onboarding';
    await sendCandidateEventEmailSafe({
      candidateUid,
      eventKey: 'PENDING_TASK_REMINDER',
      actionUrl,
      actionLabel: `Complete ${task.processCode}`,
      idempotencyKey: `task_unlocked:${assignmentId}:${task.processCode}`,
      variables: {
        taskName: `${task.processCode}: ${task.title}`,
      },
      metaRows: [{ label: 'Unlocked Stage', value: `${task.processCode} — ${task.title}` }],
    });
  }

  return { progressPercentage, currentProcessCode };
}

export function getStudentStepRoute(processCode: string): string {
  switch (processCode) {
    case 'DP01':
      return '/student/offer-letter';
    case 'DP04':
      return '/student/documents';
    case 'DP06':
    case 'DP07':
      return '/student/agreements';
    default:
      return '/student/onboarding';
  }
}

export async function assertStudentStepUnlocked(
  candidateUid: string,
  processCode: string
): Promise<{
  assignment: WorkflowAssignmentRecord;
  target: CandidateTaskItem;
  tasks: CandidateTaskItem[];
}> {
  const assignSnap = await adminDb
    .collection('workflowAssignments')
    .where('candidateUid', '==', candidateUid)
    .where('status', '==', 'ACTIVE')
    .limit(1)
    .get();

  if (assignSnap.empty) {
    throw Errors.stepLocked({
      requestedStep: processCode,
      requiredStep: 'DP01',
      requiredStepTitle: 'Offer Letter Review & Acceptance',
      currentStep: 'DP01',
      currentStepTitle: 'Offer Letter Review & Acceptance',
      redirectRoute: '/student/offer-letter',
      message: 'Please complete DP01 — Offer Letter Acceptance before continuing.',
    });
  }

  const assignment = assignSnap.docs[0]!.data() as WorkflowAssignmentRecord;
  const tasksSnap = await adminDb
    .collection('candidateTasks')
    .where('assignmentId', '==', assignment.id)
    .orderBy('order', 'asc')
    .get();

  const tasks = tasksSnap.docs.map((d) => d.data() as CandidateTaskItem);
  const target = tasks.find((t) => t.processCode === processCode);
  if (!target) {
    throw Errors.notFound(`Onboarding step ${processCode} not found.`);
  }

  if (target.responsibleParty === 'ADMIN') {
    throw Errors.forbidden('Waiting for HR verification/approval. Students cannot complete Admin-only steps.');
  }

  const currentTask =
    tasks.find((t) =>
      ['ACTION_REQUIRED', 'IN_PROGRESS', 'NOT_STARTED', 'SUBMITTED', 'UNDER_REVIEW'].includes(
        t.status
      )
    ) || tasks[0];

  if (target.status === 'LOCKED' || !areTaskDependenciesSatisfied(target, tasks)) {
    const firstMissingDepCode = target.dependsOn?.find((dep) => {
      const depTask = tasks.find((t) => t.processCode === dep);
      return !depTask || !['COMPLETED', 'WAIVED'].includes(depTask.status);
    });
    const reqTask =
      (firstMissingDepCode && tasks.find((t) => t.processCode === firstMissingDepCode)) ||
      currentTask ||
      target;

    const activeStep = currentTask || reqTask;
    throw Errors.stepLocked({
      requestedStep: processCode,
      requiredStep: activeStep.processCode,
      requiredStepTitle: activeStep.title,
      currentStep: activeStep.processCode,
      currentStepTitle: activeStep.title,
      redirectRoute: getStudentStepRoute(activeStep.processCode),
      message: `Please complete ${activeStep.processCode} — ${activeStep.title} before continuing.`,
    });
  }

  return { assignment, target, tasks };
}

export async function assertStudentStepUnlockedIfAssigned(
  candidateUid: string,
  processCode: string
): Promise<void> {
  const assignSnap = await adminDb
    .collection('workflowAssignments')
    .where('candidateUid', '==', candidateUid)
    .where('status', '==', 'ACTIVE')
    .limit(1)
    .get();
  if (assignSnap.empty) return;
  await assertStudentStepUnlocked(candidateUid, processCode);
}

export async function completeTaskByProcessCode(params: {
  candidateUid: string;
  processCode: string;
  evidenceRef: string;
  actorUid: string;
  actorRole: 'STUDENT' | 'ADMIN';
  requestId: string;
  studentRemarks?: string;
}): Promise<CandidateTaskItem | null> {
  const { candidateUid, processCode, evidenceRef, actorUid, actorRole, requestId, studentRemarks } =
    params;

  const assignSnap = await adminDb
    .collection('workflowAssignments')
    .where('candidateUid', '==', candidateUid)
    .where('status', '==', 'ACTIVE')
    .limit(1)
    .get();

  if (assignSnap.empty) return null;
  const assignment = assignSnap.docs[0]!.data() as WorkflowAssignmentRecord;

  const tasksSnap = await adminDb
    .collection('candidateTasks')
    .where('assignmentId', '==', assignment.id)
    .orderBy('order', 'asc')
    .get();

  const tasks = tasksSnap.docs.map((d) => d.data() as CandidateTaskItem);
  const target = tasks.find((t) => t.processCode === processCode);
  if (!target) return null;

  if (target.status === 'LOCKED' || !areTaskDependenciesSatisfied(target, tasks)) {
    const firstMissingDepCode = target.dependsOn?.find((dep) => {
      const depTask = tasks.find((t) => t.processCode === dep);
      return !depTask || !['COMPLETED', 'WAIVED'].includes(depTask.status);
    });
    const currentTask =
      tasks.find((t) =>
        ['ACTION_REQUIRED', 'IN_PROGRESS', 'NOT_STARTED', 'SUBMITTED', 'UNDER_REVIEW'].includes(
          t.status
        )
      ) || tasks[0];
    const reqTask =
      (firstMissingDepCode && tasks.find((t) => t.processCode === firstMissingDepCode)) ||
      currentTask ||
      target;
    const activeStep = currentTask || reqTask;
    throw Errors.stepLocked({
      requestedStep: processCode,
      requiredStep: reqTask.processCode,
      requiredStepTitle: reqTask.title,
      currentStep: activeStep.processCode,
      currentStepTitle: activeStep.title,
      redirectRoute: getStudentStepRoute(activeStep.processCode),
      message: `Please complete ${reqTask.processCode} — ${reqTask.title} before continuing.`,
    });
  }

  // Idempotent if already completed
  if (target.status === 'COMPLETED') {
    return target;
  }

  const now = new Date().toISOString();
  const updates: Partial<CandidateTaskItem> = {
    status: 'COMPLETED',
    completedAt: now,
    submittedAt: target.submittedAt || now,
    startedAt: target.startedAt || now,
    evidenceRef,
    ...(studentRemarks ? { studentRemarks } : {}),
    updatedAt: now,
  };

  await adminDb.collection('candidateTasks').doc(target.id).update(updates);
  await recalculateAndUnlockWorkflow(candidateUid, assignment.id);

  await recordAuditLog({
    eventType: 'TASK_COMPLETED',
    actorUid,
    actorRole,
    targetUid: candidateUid,
    action: `Completed onboarding task ${processCode} (${target.title})`,
    requestId,
    metadata: { assignmentId: assignment.id, taskId: target.id, processCode, evidenceRef },
  });

  return { ...target, ...updates };
}
