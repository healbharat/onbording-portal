import crypto from 'node:crypto';
import { Router } from 'express';
import { batchSchema, type BatchRecord, type CandidateRecord } from '@workdesk/shared';
import { z } from 'zod';
import { adminDb } from '../config/firebase.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { recordAuditLog } from '../services/auditService.js';
import { createNotification } from '../services/notificationService.js';
import { Errors } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export const batchRouter = Router();

batchRouter.use(authenticate, requireRole('ADMIN'));

batchRouter.get('/', async (_req, res, next) => {
  try {
    const [batchSnap, deptSnap, candSnap] = await Promise.all([
      adminDb.collection('batches').orderBy('createdAt', 'desc').get(),
      adminDb.collection('departments').get(),
      adminDb.collection('candidates').get(),
    ]);

    const deptMap = new Map<string, string>();
    deptSnap.forEach((doc) => deptMap.set(doc.id, (doc.data() as { name: string }).name));

    const batchCounts = new Map<string, { total: number; completed: number }>();
    candSnap.forEach((doc) => {
      const c = doc.data() as CandidateRecord;
      if (c.batchId) {
        const entry = batchCounts.get(c.batchId) || { total: 0, completed: 0 };
        entry.total += 1;
        if (c.profileStatus === 'COMPLETED') entry.completed += 1;
        batchCounts.set(c.batchId, entry);
      }
    });

    const batches = batchSnap.docs.map((doc) => {
      const b = doc.data() as BatchRecord;
      const stats = batchCounts.get(b.id) || { total: 0, completed: 0 };
      return {
        ...b,
        departmentName: deptMap.get(b.departmentId) || '',
        candidateCount: stats.total,
        profileCompletedCount: stats.completed,
      };
    });

    sendSuccess(res, batches);
  } catch (err) {
    next(err);
  }
});

batchRouter.get('/:id', async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const snap = await adminDb.collection('batches').doc(id).get();
    if (!snap.exists) throw Errors.notFound('Batch not found');

    const batch = snap.data() as BatchRecord;
    const [deptSnap, candsSnap] = await Promise.all([
      adminDb.collection('departments').doc(batch.departmentId).get(),
      adminDb.collection('candidates').where('batchId', '==', id).get(),
    ]);

    const candidates = candsSnap.docs.map((d) => d.data() as CandidateRecord);
    const completed = candidates.filter((c) => c.profileStatus === 'COMPLETED').length;

    sendSuccess(res, {
      ...batch,
      departmentName: deptSnap.exists ? (deptSnap.data() as { name: string }).name : '',
      candidateCount: candidates.length,
      profileCompletedCount: completed,
      candidates,
    });
  } catch (err) {
    next(err);
  }
});

batchRouter.post('/', validateBody(batchSchema), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof batchSchema>;

    const deptSnap = await adminDb.collection('departments').doc(body.departmentId).get();
    if (!deptSnap.exists) throw Errors.badRequest('Selected department does not exist');

    const existing = await adminDb
      .collection('batches')
      .where('code', '==', body.code)
      .limit(1)
      .get();
    if (!existing.empty) {
      throw Errors.conflict(`Batch with code ${body.code} already exists.`);
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const record: BatchRecord = {
      id,
      name: body.name,
      code: body.code,
      departmentId: body.departmentId,
      departmentName: (deptSnap.data() as { name: string }).name,
      startDate: body.startDate,
      endDate: body.endDate,
      maxCandidates: body.maxCandidates ?? null,
      coordinator: body.coordinator,
      description: body.description,
      status: body.status,
      defaultWorkflowId: null,
      createdAt: now,
      updatedAt: now,
    };

    await adminDb.collection('batches').doc(id).set(record);

    await recordAuditLog({
      eventType: 'BATCH_CREATED',
      actorUid: req.auth!.uid,
      actorRole: 'ADMIN',
      action: `Created batch ${record.name} (${record.code})`,
      requestId: req.requestId,
      metadata: { batchId: id, code: record.code },
    });

    sendSuccess(res, { ...record, candidateCount: 0, profileCompletedCount: 0 }, 201);
  } catch (err) {
    next(err);
  }
});

batchRouter.patch('/:id', validateBody(batchSchema.partial()), async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const ref = adminDb.collection('batches').doc(id);
    const snap = await ref.get();
    if (!snap.exists) throw Errors.notFound('Batch not found');

    const now = new Date().toISOString();
    await ref.update({
      ...req.body,
      updatedAt: now,
    });

    await recordAuditLog({
      eventType: 'BATCH_UPDATED',
      actorUid: req.auth!.uid,
      actorRole: 'ADMIN',
      action: `Updated batch ${id}`,
      requestId: req.requestId,
      metadata: { batchId: id },
    });

    const updated = await ref.get();
    sendSuccess(res, updated.data());
  } catch (err) {
    next(err);
  }
});

batchRouter.post('/:id/archive', async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const ref = adminDb.collection('batches').doc(id);
    const snap = await ref.get();
    if (!snap.exists) throw Errors.notFound('Batch not found');

    const now = new Date().toISOString();
    await ref.update({ status: 'ARCHIVED', updatedAt: now });

    await recordAuditLog({
      eventType: 'BATCH_ARCHIVED',
      actorUid: req.auth!.uid,
      actorRole: 'ADMIN',
      action: `Archived batch ${id}`,
      requestId: req.requestId,
      metadata: { batchId: id },
    });

    sendSuccess(res, { status: 'ARCHIVED' });
  } catch (err) {
    next(err);
  }
});

const batchCandidatesActionSchema = z.object({
  candidateUids: z.array(z.string().min(1)).min(1),
});

batchRouter.post(
  '/:id/assign-candidates',
  validateBody(batchCandidatesActionSchema),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const { candidateUids } = req.body as z.infer<typeof batchCandidatesActionSchema>;
      const batchSnap = await adminDb.collection('batches').doc(id).get();
      if (!batchSnap.exists) throw Errors.notFound('Batch not found');
      const batchData = batchSnap.data() as BatchRecord;

      const now = new Date().toISOString();
      const writeBatch = adminDb.batch();

      for (const uid of candidateUids) {
        const candRef = adminDb.collection('candidates').doc(uid);
        writeBatch.update(candRef, {
          batchId: id,
          'administrativeInformation.batchId': id,
          'administrativeInformation.batchName': batchData.name,
          updatedAt: now,
        });
      }
      await writeBatch.commit();

      for (const uid of candidateUids) {
        await createNotification({
          recipientUid: uid,
          type: 'BATCH_ASSIGNED',
          title: 'Batch Assigned',
          message: `You have been assigned to batch ${batchData.name}.`,
          actionUrl: '/student/dashboard',
        });
      }

      await recordAuditLog({
        eventType: 'BATCH_ASSIGNED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        action: `Assigned ${candidateUids.length} candidate(s) to batch ${batchData.name}`,
        requestId: req.requestId,
        metadata: { batchId: id, candidateUids },
      });

      sendSuccess(res, { assignedCount: candidateUids.length });
    } catch (err) {
      next(err);
    }
  }
);

batchRouter.post(
  '/:id/remove-candidates',
  validateBody(batchCandidatesActionSchema),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const { candidateUids } = req.body as z.infer<typeof batchCandidatesActionSchema>;
      const batchSnap = await adminDb.collection('batches').doc(id).get();
      if (!batchSnap.exists) throw Errors.notFound('Batch not found');

      const now = new Date().toISOString();
      const writeBatch = adminDb.batch();

      for (const uid of candidateUids) {
        const candRef = adminDb.collection('candidates').doc(uid);
        writeBatch.update(candRef, {
          batchId: null,
          'administrativeInformation.batchId': null,
          'administrativeInformation.batchName': null,
          updatedAt: now,
        });
      }
      await writeBatch.commit();

      sendSuccess(res, { removedCount: candidateUids.length });
    } catch (err) {
      next(err);
    }
  }
);
