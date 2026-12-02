import crypto from 'node:crypto';
import { Router } from 'express';
import { departmentSchema, type DepartmentRecord } from '@workdesk/shared';
import type { z } from 'zod';
import { adminDb } from '../config/firebase.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { recordAuditLog } from '../services/auditService.js';
import { Errors } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export const departmentRouter = Router();

departmentRouter.use(authenticate, requireRole('ADMIN'));

departmentRouter.get('/', async (_req, res, next) => {
  try {
    const [deptSnap, candSnap] = await Promise.all([
      adminDb.collection('departments').orderBy('name', 'asc').get(),
      adminDb.collection('candidates').get(),
    ]);

    const counts = new Map<string, number>();
    candSnap.forEach((doc) => {
      const deptId = (doc.data() as { departmentId?: string | null }).departmentId;
      if (deptId) {
        counts.set(deptId, (counts.get(deptId) || 0) + 1);
      }
    });

    const departments = deptSnap.docs.map((doc) => {
      const data = doc.data() as DepartmentRecord;
      return {
        ...data,
        activeCandidateCount: counts.get(data.id) || 0,
      };
    });

    sendSuccess(res, departments);
  } catch (err) {
    next(err);
  }
});

departmentRouter.post('/', validateBody(departmentSchema), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof departmentSchema>;

    const existing = await adminDb
      .collection('departments')
      .where('code', '==', body.code)
      .limit(1)
      .get();
    if (!existing.empty) {
      throw Errors.conflict(`Department with code ${body.code} already exists.`);
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const record: DepartmentRecord = {
      id,
      name: body.name,
      code: body.code,
      description: body.description,
      departmentHead: body.departmentHead,
      status: body.status,
      createdAt: now,
      updatedAt: now,
    };

    await adminDb.collection('departments').doc(id).set(record);

    await recordAuditLog({
      eventType: 'DEPARTMENT_CREATED',
      actorUid: req.auth!.uid,
      actorRole: 'ADMIN',
      action: `Created department ${record.name} (${record.code})`,
      requestId: req.requestId,
      metadata: { departmentId: id, code: record.code },
    });

    sendSuccess(res, { ...record, activeCandidateCount: 0 }, 201);
  } catch (err) {
    next(err);
  }
});

departmentRouter.patch('/:id', validateBody(departmentSchema.partial()), async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const ref = adminDb.collection('departments').doc(id);
    const snap = await ref.get();
    if (!snap.exists) throw Errors.notFound('Department not found');

    const now = new Date().toISOString();
    await ref.update({
      ...req.body,
      updatedAt: now,
    });

    await recordAuditLog({
      eventType: 'DEPARTMENT_UPDATED',
      actorUid: req.auth!.uid,
      actorRole: 'ADMIN',
      action: `Updated department ${id}`,
      requestId: req.requestId,
      metadata: { departmentId: id },
    });

    const updated = await ref.get();
    sendSuccess(res, updated.data());
  } catch (err) {
    next(err);
  }
});

departmentRouter.post('/:id/archive', async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const ref = adminDb.collection('departments').doc(id);
    const snap = await ref.get();
    if (!snap.exists) throw Errors.notFound('Department not found');

    const now = new Date().toISOString();
    await ref.update({ status: 'ARCHIVED', updatedAt: now });

    await recordAuditLog({
      eventType: 'DEPARTMENT_ARCHIVED',
      actorUid: req.auth!.uid,
      actorRole: 'ADMIN',
      action: `Archived department ${id}`,
      requestId: req.requestId,
      metadata: { departmentId: id },
    });

    sendSuccess(res, { status: 'ARCHIVED' });
  } catch (err) {
    next(err);
  }
});

departmentRouter.delete('/:id', async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const ref = adminDb.collection('departments').doc(id);
    const snap = await ref.get();
    if (!snap.exists) throw Errors.notFound('Department not found');

    // Prevent accidental deletion of departments containing active candidates
    const assigned = await adminDb
      .collection('candidates')
      .where('departmentId', '==', id)
      .limit(1)
      .get();

    if (!assigned.empty) {
      throw Errors.conflict(
        'Cannot delete a department with assigned candidates. Archive it or reassign candidates first.'
      );
    }

    await ref.delete();
    sendSuccess(res, { deleted: true });
  } catch (err) {
    next(err);
  }
});
