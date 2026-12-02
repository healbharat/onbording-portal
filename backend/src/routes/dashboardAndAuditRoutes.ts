import { Router } from 'express';
import {
  formatCandidateDisplayName,
  type AuditLogRecord,
  type CandidateRecord,
  type DepartmentRecord,
  type BatchRecord,
  type NotificationRecord,
  type UserRecord,
} from '@workdesk/shared';
import { adminDb } from '../config/firebase.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { Errors } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export const dashboardAndAuditRouter = Router();

// Admin Dashboard Statistics (real database calculations)
dashboardAndAuditRouter.get(
  '/admin/dashboard',
  authenticate,
  requireRole('ADMIN'),
  async (_req, res, next) => {
    try {
      const [usersSnap, candidatesSnap, deptsSnap, batchesSnap, logsSnap] = await Promise.all([
        adminDb.collection('users').where('role', '==', 'STUDENT').get(),
        adminDb.collection('candidates').get(),
        adminDb.collection('departments').get(),
        adminDb.collection('batches').get(),
        adminDb.collection('auditLogs').orderBy('timestamp', 'desc').limit(15).get(),
      ]);

      const users = usersSnap.docs.map((d) => d.data() as UserRecord);
      const userMap = new Map(users.map((u) => [u.uid, u]));
      const candidates = candidatesSnap.docs.map((d) => d.data() as CandidateRecord);
      const departments = deptsSnap.docs.map((d) => d.data() as DepartmentRecord);
      const batches = batchesSnap.docs.map((d) => d.data() as BatchRecord);

      const todayStart = new Date();
      todayStart.setUTCHours(0, 0, 0, 0);
      const todayIso = todayStart.toISOString();

      const stats = {
        totalCandidates: users.length,
        activeCandidates: users.filter((u) => u.accountStatus === 'ACTIVE').length,
        disabledCandidates: users.filter((u) => u.accountStatus === 'DISABLED').length,
        accountsCreatedToday: users.filter((u) => u.createdAt >= todayIso).length,
        candidatesYetToLogin: users.filter((u) => !u.firstLoginCompleted).length,
        emailVerificationPending: users.filter((u) => !u.emailVerified).length,
        passwordChangePending: users.filter((u) => u.mustChangePassword).length,
        profileIncomplete: users.filter((u) => !u.profileCompleted).length,
        profileCompleted: users.filter((u) => u.profileCompleted).length,
        awaitingOnboarding: candidates.filter((c) => c.onboardingStatus === 'AWAITING_ASSIGNMENT')
          .length,
        onboardingCompleted: candidates.filter((c) => c.onboardingStatus === 'COMPLETED').length,
      };

      // Registration trends (last 14 days)
      const trendMap = new Map<string, number>();
      for (let i = 13; i >= 0; i--) {
        const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
        trendMap.set(d, 0);
      }
      for (const u of users) {
        const day = u.createdAt.slice(0, 10);
        if (trendMap.has(day)) {
          trendMap.set(day, (trendMap.get(day) || 0) + 1);
        }
      }
      const registrationTrends = Array.from(trendMap.entries()).map(([date, count]) => ({
        date,
        count,
      }));

      // Department distribution
      const deptCountMap = new Map<string, number>();
      for (const c of candidates) {
        const key = c.departmentId || 'UNASSIGNED';
        deptCountMap.set(key, (deptCountMap.get(key) || 0) + 1);
      }
      const departmentDistribution = [
        ...departments.map((d) => ({
          name: d.name,
          count: deptCountMap.get(d.id) || 0,
        })),
        ...(deptCountMap.get('UNASSIGNED')
          ? [{ name: 'Unassigned', count: deptCountMap.get('UNASSIGNED')! }]
          : []),
      ].filter((item) => item.count > 0);

      // Batch distribution
      const batchCountMap = new Map<string, number>();
      for (const c of candidates) {
        const key = c.batchId || 'UNASSIGNED';
        batchCountMap.set(key, (batchCountMap.get(key) || 0) + 1);
      }
      const batchDistribution = [
        ...batches.map((b) => ({
          name: b.name,
          count: batchCountMap.get(b.id) || 0,
        })),
        ...(batchCountMap.get('UNASSIGNED')
          ? [{ name: 'Unassigned', count: batchCountMap.get('UNASSIGNED')! }]
          : []),
      ].filter((item) => item.count > 0);

      // Recent registrations
      const recentRegistrations = [...candidates]
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
        .slice(0, 6)
        .map((c) => {
          const u = userMap.get(c.uid);
          return {
            uid: c.uid,
            candidateId: c.candidateId,
            displayName: formatCandidateDisplayName(c),
            email: u?.email || c.personalInformation?.registeredEmail || '',
            profileStatus: c.profileStatus,
            onboardingStatus: c.onboardingStatus,
            createdAt: c.createdAt,
          };
        });

      const recentActivity = logsSnap.docs.map((d) => d.data() as AuditLogRecord);

      sendSuccess(res, {
        stats,
        registrationTrends,
        departmentDistribution,
        batchDistribution,
        recentRegistrations,
        recentActivity,
      });
    } catch (err) {
      next(err);
    }
  }
);

// Admin Audit Logs (searchable & filterable)
dashboardAndAuditRouter.get(
  '/admin/audit-logs',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const page = Math.max(1, Number(req.query.page || 1));
      const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));
      const eventType = String(req.query.eventType || '').trim();
      const search = String(req.query.search || '').trim().toLowerCase();

      const snap = await adminDb
        .collection('auditLogs')
        .orderBy('timestamp', 'desc')
        .limit(500)
        .get();

      let logs = snap.docs.map((d) => d.data() as AuditLogRecord);

      if (eventType) {
        logs = logs.filter((l) => l.eventType === eventType);
      }
      if (search) {
        logs = logs.filter(
          (l) =>
            l.action.toLowerCase().includes(search) ||
            l.actorUid.toLowerCase().includes(search) ||
            (l.targetUid || '').toLowerCase().includes(search) ||
            l.eventType.toLowerCase().includes(search)
        );
      }

      const total = logs.length;
      const totalPages = Math.max(1, Math.ceil(total / limit));
      const paged = logs.slice((page - 1) * limit, page * limit);

      sendSuccess(res, paged, 200, { page, limit, total, totalPages });
    } catch (err) {
      next(err);
    }
  }
);

// Student Notifications
dashboardAndAuditRouter.get(
  '/student/notifications',
  authenticate,
  requireRole('STUDENT'),
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const snap = await adminDb
        .collection('notifications')
        .where('recipientUid', '==', uid)
        .orderBy('createdAt', 'desc')
        .limit(50)
        .get();

      const items = snap.docs.map((d) => d.data() as NotificationRecord);
      const unreadCount = items.filter((n) => !n.read).length;
      sendSuccess(res, { items, unreadCount });
    } catch (err) {
      next(err);
    }
  }
);

dashboardAndAuditRouter.patch(
  '/student/notifications/:id/read',
  authenticate,
  requireRole('STUDENT'),
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const ref = adminDb.collection('notifications').doc(String(req.params.id));
      const snap = await ref.get();
      if (!snap.exists) throw Errors.notFound('Notification not found');

      const notif = snap.data() as NotificationRecord;
      if (notif.recipientUid !== uid) throw Errors.forbidden();

      const now = new Date().toISOString();
      await ref.update({ read: true, readAt: now });
      sendSuccess(res, { ...notif, read: true, readAt: now });
    } catch (err) {
      next(err);
    }
  }
);

dashboardAndAuditRouter.post(
  '/student/notifications/read-all',
  authenticate,
  requireRole('STUDENT'),
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const snap = await adminDb
        .collection('notifications')
        .where('recipientUid', '==', uid)
        .where('read', '==', false)
        .get();

      const now = new Date().toISOString();
      const batch = adminDb.batch();
      snap.docs.forEach((doc) => {
        batch.update(doc.ref, { read: true, readAt: now });
      });
      await batch.commit();

      sendSuccess(res, { markedCount: snap.size });
    } catch (err) {
      next(err);
    }
  }
);

// Admin Notifications
dashboardAndAuditRouter.get(
  '/admin/notifications',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const snap = await adminDb
        .collection('notifications')
        .where('recipientUid', '==', uid)
        .orderBy('createdAt', 'desc')
        .limit(50)
        .get();

      const items = snap.docs.map((d) => d.data() as NotificationRecord);
      const unreadCount = items.filter((n) => !n.read).length;
      sendSuccess(res, { items, unreadCount });
    } catch (err) {
      next(err);
    }
  }
);

dashboardAndAuditRouter.patch(
  '/admin/notifications/:id/read',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const ref = adminDb.collection('notifications').doc(String(req.params.id));
      const snap = await ref.get();
      if (!snap.exists) throw Errors.notFound('Notification not found');

      const notif = snap.data() as NotificationRecord;
      if (notif.recipientUid !== uid) throw Errors.forbidden();

      const now = new Date().toISOString();
      await ref.update({ read: true, readAt: now });
      sendSuccess(res, { ...notif, read: true, readAt: now });
    } catch (err) {
      next(err);
    }
  }
);
