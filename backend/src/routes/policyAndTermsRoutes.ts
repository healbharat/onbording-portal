import crypto from 'node:crypto';
import { Router } from 'express';
import {
  acknowledgePolicySchema,
  createPolicySchema,
  formatCandidateDisplayName,
  type CandidateRecord,
  type PolicyAcceptanceRecord,
  type PolicyRecord,
} from '@workdesk/shared';
import type { z } from 'zod';
import { adminDb } from '../config/firebase.js';
import { authenticate, requireRole, requireSetupComplete } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { recordAuditLog } from '../services/auditService.js';
import { computeSha256 } from '../services/pdfService.js';
import { completeTaskByProcessCode } from '../services/workflowEngineService.js';
import { Errors } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export const policyRouter = Router();

// ============================================================================
// ADMIN POLICY & TERMS MANAGEMENT (/api/v1/admin/policies)
// ============================================================================

policyRouter.get(
  '/admin/policies',
  authenticate,
  requireRole('ADMIN'),
  async (_req, res, next) => {
    try {
      const snap = await adminDb.collection('policies').orderBy('createdAt', 'desc').get();
      sendSuccess(res, snap.docs.map((d) => d.data()));
    } catch (err) {
      next(err);
    }
  }
);

policyRouter.post(
  '/admin/policies',
  authenticate,
  requireRole('ADMIN'),
  validateBody(createPolicySchema),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof createPolicySchema>;
      const id = crypto.randomUUID();
      const now = new Date().toISOString();

      const policy: PolicyRecord = {
        id,
        title: body.title,
        category: body.category,
        description: body.description,
        content: body.content,
        sourceUrl: body.sourceUrl || '',
        effectiveDate: body.effectiveDate,
        currentVersion: 1,
        status: 'DRAFT',
        mandatoryAcknowledgement: body.mandatoryAcknowledgement,
        clauses: body.clauses,
        storagePath: null,
        createdBy: req.auth!.uid,
        createdAt: now,
        updatedAt: now,
        publishedAt: null,
      };

      await adminDb.collection('policies').doc(id).set(policy);
      sendSuccess(res, policy, 201);
    } catch (err) {
      next(err);
    }
  }
);

policyRouter.patch(
  '/admin/policies/:id',
  authenticate,
  requireRole('ADMIN'),
  validateBody(createPolicySchema.partial()),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const ref = adminDb.collection('policies').doc(id);
      const snap = await ref.get();
      if (!snap.exists) throw Errors.notFound('Policy not found');
      const existing = snap.data() as PolicyRecord;

      const now = new Date().toISOString();
      const nextVersion =
        existing.status === 'PUBLISHED' ? existing.currentVersion + 1 : existing.currentVersion;

      const updated: PolicyRecord = {
        ...existing,
        ...(req.body as Partial<PolicyRecord>),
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

policyRouter.post(
  '/admin/policies/:id/publish',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const ref = adminDb.collection('policies').doc(id);
      const snap = await ref.get();
      if (!snap.exists) throw Errors.notFound('Policy not found');
      const policy = snap.data() as PolicyRecord;

      const now = new Date().toISOString();
      const batch = adminDb.batch();
      batch.update(ref, {
        status: 'PUBLISHED',
        publishedAt: now,
        updatedAt: now,
      });
      batch.set(adminDb.collection('policyVersions').doc(`${id}_v${policy.currentVersion}`), {
        id: `${id}_v${policy.currentVersion}`,
        policyId: id,
        version: policy.currentVersion,
        title: policy.title,
        category: policy.category,
        content: policy.content,
        clauses: policy.clauses,
        contentHash: computeSha256(policy.content),
        publishedBy: req.auth!.uid,
        publishedAt: now,
      });
      await batch.commit();

      await recordAuditLog({
        eventType: 'POLICY_PUBLISHED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        action: `Published policy ${policy.title} v${policy.currentVersion}`,
        requestId: req.requestId,
        metadata: { policyId: id, version: policy.currentVersion, category: policy.category },
      });

      const updated = await ref.get();
      sendSuccess(res, updated.data());
    } catch (err) {
      next(err);
    }
  }
);

policyRouter.post(
  '/admin/policies/:id/archive',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const ref = adminDb.collection('policies').doc(id);
      const snap = await ref.get();
      if (!snap.exists) throw Errors.notFound('Policy not found');
      await ref.update({ status: 'ARCHIVED', updatedAt: new Date().toISOString() });
      sendSuccess(res, { status: 'ARCHIVED' });
    } catch (err) {
      next(err);
    }
  }
);

policyRouter.get(
  '/admin/policies/:id/acceptances',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const snap = await adminDb
        .collection('policyAcceptances')
        .where('policyId', '==', id)
        .get();
      sendSuccess(res, snap.docs.map((d) => d.data()));
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================================
// STUDENT POLICY & TERMS ROUTES (/api/v1/student/policies)
// ============================================================================

policyRouter.get(
  '/student/policies',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const [polSnap, accSnap, termsSnap] = await Promise.all([
        adminDb.collection('policies').where('status', '==', 'PUBLISHED').get(),
        adminDb.collection('policyAcceptances').where('candidateUid', '==', uid).get(),
        adminDb.collection('termsAcceptances').where('candidateUid', '==', uid).get(),
      ]);

      const policies = polSnap.docs.map((d) => d.data() as PolicyRecord);
      const acceptances = accSnap.docs.map((d) => d.data() as PolicyAcceptanceRecord);
      const termsAcceptances = termsSnap.docs.map((d) => d.data() as PolicyAcceptanceRecord);

      sendSuccess(res, {
        policies,
        acceptances: [...acceptances, ...termsAcceptances],
      });
    } catch (err) {
      next(err);
    }
  }
);

policyRouter.post(
  '/student/policies/:id/acknowledge',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  validateBody(acknowledgePolicySchema),
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const policyId = String(req.params.id);
      const body = req.body as z.infer<typeof acknowledgePolicySchema>;

      const [polSnap, candSnap] = await Promise.all([
        adminDb.collection('policies').doc(policyId).get(),
        adminDb.collection('candidates').doc(uid).get(),
      ]);

      if (!polSnap.exists) throw Errors.notFound('Policy not found');
      const policy = polSnap.data() as PolicyRecord;
      if (policy.status !== 'PUBLISHED') {
        throw Errors.badRequest('Only published policies can be acknowledged.');
      }

      if (policy.clauses.length > 0) {
        const missing = policy.clauses.filter((c) => !body.acceptedClauses.includes(c));
        if (missing.length > 0) {
          throw Errors.badRequest('All mandatory clauses must be acknowledged.');
        }
      }

      const candidate = candSnap.data() as CandidateRecord;
      const now = new Date().toISOString();
      const accId = crypto.randomUUID();
      const targetDp =
        policy.category === 'TERMS_AND_CONDITIONS'
          ? 'DP03'
          : policy.category === 'EXIT_POLICY'
          ? 'DP08'
          : 'DP02';

      // Verify workflow dependency state BEFORE persisting acceptance if candidate has an active assignment
      const assignSnap = await adminDb
        .collection('workflowAssignments')
        .where('candidateUid', '==', uid)
        .where('status', '==', 'ACTIVE')
        .limit(1)
        .get();
      if (!assignSnap.empty) {
        const assignmentId = assignSnap.docs[0]!.id;
        const taskSnap = await adminDb
          .collection('candidateTasks')
          .where('assignmentId', '==', assignmentId)
          .get();
        const targetTask = taskSnap.docs
          .map((d) => d.data() as { processCode: string; status: string })
          .find((t) => t.processCode === targetDp);
        if (targetTask && targetTask.status === 'LOCKED') {
          throw Errors.forbidden(
            `Task ${targetDp} is locked. Complete prerequisite tasks before proceeding.`
          );
        }
      }

      const record: PolicyAcceptanceRecord = {
        id: accId,
        policyId: policy.id,
        policyVersion: policy.currentVersion,
        policyTitle: policy.title,
        category: policy.category,
        contentHash: computeSha256(policy.content),
        acceptedClauses: body.acceptedClauses,
        candidateUid: uid,
        candidateId: candidate.candidateId,
        candidateNameSnapshot: formatCandidateDisplayName(candidate),
        acceptedAt: now,
        authConfirmationRef: `auth_${req.auth!.token.auth_time || Date.now()}`,
        requestId: req.requestId,
      };

      const targetCollection =
        policy.category === 'TERMS_AND_CONDITIONS' ? 'termsAcceptances' : 'policyAcceptances';

      await adminDb.collection(targetCollection).doc(accId).set(record);

      // Complete corresponding DP task and unlock dependent tasks (e.g., DP03 -> DP04)
      const completedTask = await completeTaskByProcessCode({
        candidateUid: uid,
        processCode: targetDp,
        evidenceRef: accId,
        actorUid: uid,
        actorRole: 'STUDENT',
        requestId: req.requestId,
      });

      await recordAuditLog({
        eventType:
          policy.category === 'TERMS_AND_CONDITIONS' ? 'TERMS_ACCEPTED' : 'POLICY_ACKNOWLEDGED',
        actorUid: uid,
        actorRole: 'STUDENT',
        targetUid: uid,
        action: `Acknowledged ${policy.title} v${policy.currentVersion}`,
        requestId: req.requestId,
        metadata: { policyId: policy.id, version: policy.currentVersion, accId, targetDp },
      });

      sendSuccess(res, { acceptance: record, task: completedTask }, 201);
    } catch (err) {
      next(err);
    }
  }
);
