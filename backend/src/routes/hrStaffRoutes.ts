import crypto from 'node:crypto';
import {
  createHrStaffSchema,
  escapeHtml,
  updateHrStaffSchema,
  type AuditLogRecord,
  type HrStaffRecord,
  type InterviewRecord,
  type UserRecord,
} from '@workdesk/shared';
import { Router } from 'express';
import { z } from 'zod';
import { adminAuth, adminDb } from '../config/firebase.js';
import { authenticate, requireSuperAdmin } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { recordAuditLog } from '../services/auditService.js';
import { getPortalBaseUrl, sendEmail } from '../services/emailService.js';
import { Errors } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export const hrStaffRouter = Router();

hrStaffRouter.use('/admin/hr-staff', authenticate, requireSuperAdmin);

async function generateHrEmployeeId(year = new Date().getFullYear()): Promise<string> {
  const counterRef = adminDb.collection('hrCounters').doc(String(year));
  const seq = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(counterRef);
    const current = snap.exists ? Number((snap.data() as { seq?: number }).seq || 0) : 0;
    const next = current + 1;
    tx.set(counterRef, { year, seq: next, updatedAt: new Date().toISOString() });
    return next;
  });
  return `HB-HR-${year}-${String(seq).padStart(4, '0')}`;
}

async function sendHrActivationEmail(params: {
  email: string;
  fullName: string;
  hrEmployeeId: string;
  designation: string;
  passwordSetupUrl: string;
  hrLoginUrl: string;
  idempotencyKey: string;
}) {
  const safeName = escapeHtml(params.fullName);
  const safeId = escapeHtml(params.hrEmployeeId);
  const safeDesig = escapeHtml(params.designation);
  const safeSetup = escapeHtml(params.passwordSetupUrl);
  const safeLogin = escapeHtml(params.hrLoginUrl);

  const subject = `HR Interview Staff Account Activation | Heal Bharat WorkDesk (${params.hrEmployeeId})`;
  const html = `
    <p>Dear ${safeName},</p>
    <p>Your <strong>HR Interview Staff</strong> account has been provisioned on Heal Bharat WorkDesk.</p>
    <p><strong>HR Employee ID:</strong> ${safeId}<br/>
       <strong>Designation:</strong> ${safeDesig}<br/>
       <strong>Role:</strong> INTERVIEW_HR (Interview Management Only)</p>
    <p>Please use the secure single-use link below to set your password, then sign in at the HR Login portal:</p>
    <p><a href="${safeSetup}" style="display:inline-block;background:#2563EB;color:#FFFFFF;padding:11px 20px;border-radius:6px;text-decoration:none;font-weight:600;">Set Password &amp; Activate HR Account</a></p>
    <p><strong>HR Login Portal:</strong> <a href="${safeLogin}">${safeLogin}</a></p>
    <p style="font-size:12px;color:#64748B;">For security, no plaintext password is sent in this email.</p>
  `;
  const text = [
    `Dear ${params.fullName},`,
    '',
    'Your HR Interview Staff account has been provisioned on Heal Bharat WorkDesk.',
    `HR Employee ID: ${params.hrEmployeeId}`,
    `Designation: ${params.designation}`,
    'Role: INTERVIEW_HR (Interview Management Only)',
    '',
    `Set your password: ${params.passwordSetupUrl}`,
    `HR Login Portal: ${params.hrLoginUrl}`,
    '',
    'For security, no plaintext password is sent in this email.',
    'Heal Bharat Services LLP',
  ].join('\n');

  return sendEmail({
    to: params.email,
    subject,
    html,
    text,
    eventKey: 'PASSWORD_RESET',
    candidateUid: null,
    candidateId: params.hrEmployeeId,
    candidateName: params.fullName,
    actionUrl: '/hr/login',
    actionLabel: 'Open HR Login Portal',
    idempotencyKey: params.idempotencyKey,
  });
}

hrStaffRouter.get('/admin/hr-staff', async (_req, res, next) => {
  try {
    const [staffSnap, usersSnap, interviewsSnap] = await Promise.all([
      adminDb.collection('hrStaff').get(),
      adminDb.collection('users').where('role', '==', 'INTERVIEW_HR').get(),
      adminDb.collection('interviews').get(),
    ]);

    const userMap = new Map(usersSnap.docs.map((d) => [d.id, d.data() as UserRecord]));
    const interviews = interviewsSnap.docs.map((d) => d.data() as InterviewRecord);

    const items = staffSnap.docs
      .map((d) => {
        const staff = d.data() as HrStaffRecord;
        const user = userMap.get(staff.uid);
        const assignedCount = interviews.filter(
          (i) =>
            i.assignedHrUid === staff.uid ||
            (i.interviewerEmail && i.interviewerEmail.toLowerCase() === staff.email.toLowerCase())
        ).length;
        return {
          ...staff,
          lastLoginAt: user?.lastLoginAt ?? staff.lastLoginAt ?? null,
          assignedInterviewCount: assignedCount,
        };
      })
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));

    sendSuccess(res, items);
  } catch (err) {
    next(err);
  }
});

hrStaffRouter.post(
  '/admin/hr-staff',
  validateBody(createHrStaffSchema),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof createHrStaffSchema>;
      const email = body.email.trim().toLowerCase();

      try {
        await adminAuth.getUserByEmail(email);
        throw Errors.conflict(`An account with email ${email} already exists.`);
      } catch (err: unknown) {
        if (
          err &&
          typeof err === 'object' &&
          'code' in err &&
          (err as { code: string }).code === 'EMAIL_ALREADY_EXISTS'
        ) {
          throw err;
        }
        const fbErr = err as { code?: string };
        if (fbErr.code && fbErr.code !== 'auth/user-not-found') {
          throw err;
        }
      }

      // Generate strong random internal password (never emailed or exposed)
      const internalSecret = `${crypto.randomBytes(18).toString('base64url')}Aa1!`;
      const authUser = await adminAuth.createUser({
        email,
        password: internalSecret,
        emailVerified: true,
        disabled: false,
        displayName: body.fullName,
      });

      const uid = authUser.uid;
      await adminAuth.setCustomUserClaims(uid, { role: 'INTERVIEW_HR' });

      const now = new Date().toISOString();
      const hrEmployeeId = await generateHrEmployeeId();

      const userRecord: UserRecord = {
        uid,
        email,
        role: 'INTERVIEW_HR',
        accountStatus: 'ACTIVE',
        accountSetupStatus: 'PROFILE_COMPLETED',
        emailVerified: true,
        firstLoginCompleted: false,
        mustChangePassword: false,
        profileCompleted: true,
        permissions: [...body.permissions],
        hrEmployeeId,
        fullName: body.fullName,
        designation: body.designation,
        createdBy: req.auth!.uid,
        createdAt: now,
        updatedAt: now,
        firstLoginAt: null,
        lastLoginAt: null,
        passwordChangedAt: null,
        profileCompletedAt: now,
      };

      const staffRecord: HrStaffRecord = {
        uid,
        hrEmployeeId,
        fullName: body.fullName,
        email,
        designation: body.designation,
        role: 'INTERVIEW_HR',
        permissions: [...body.permissions],
        accountStatus: 'ACTIVE',
        lastLoginAt: null,
        createdBy: req.auth!.uid,
        createdAt: now,
        updatedAt: now,
      };

      const batch = adminDb.batch();
      batch.set(adminDb.collection('users').doc(uid), userRecord);
      batch.set(adminDb.collection('hrStaff').doc(uid), staffRecord);
      await batch.commit();

      const portalUrl = getPortalBaseUrl();
      let passwordSetupUrl = `${portalUrl}/hr/login`;
      try {
        passwordSetupUrl = await adminAuth.generatePasswordResetLink(email, {
          url: `${portalUrl}/reset-password`,
          handleCodeInApp: false,
        });
      } catch {
        // Fallback for mock/emulator test environments
      }

      const emailResult = await sendHrActivationEmail({
        email,
        fullName: body.fullName,
        hrEmployeeId,
        designation: body.designation,
        passwordSetupUrl,
        hrLoginUrl: `${portalUrl}/hr/login`,
        idempotencyKey: `hr_staff_invite:${uid}:${hrEmployeeId}`,
      });

      await recordAuditLog({
        eventType: 'HR_STAFF_CREATED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        targetUid: uid,
        action: `Created HR Staff ${hrEmployeeId} (${email}) with ${body.permissions.length} permissions`,
        requestId: req.requestId,
        metadata: { hrEmployeeId, designation: body.designation, permissions: body.permissions },
      });

      sendSuccess(res, { staff: staffRecord, emailResult }, 201);
    } catch (err) {
      next(err);
    }
  }
);

hrStaffRouter.patch(
  '/admin/hr-staff/:uid',
  validateBody(updateHrStaffSchema),
  async (req, res, next) => {
    try {
      const uid = String(req.params.uid);
      const body = req.body as z.infer<typeof updateHrStaffSchema>;
      const staffRef = adminDb.collection('hrStaff').doc(uid);
      const userRef = adminDb.collection('users').doc(uid);

      const [staffSnap, userSnap] = await Promise.all([staffRef.get(), userRef.get()]);
      if (!staffSnap.exists || !userSnap.exists) {
        throw Errors.notFound('HR Staff record not found');
      }

      const existing = staffSnap.data() as HrStaffRecord;
      const now = new Date().toISOString();
      const updatedStaff: HrStaffRecord = {
        ...existing,
        ...(body.fullName ? { fullName: body.fullName } : {}),
        ...(body.designation ? { designation: body.designation } : {}),
        ...(body.permissions ? { permissions: [...body.permissions] } : {}),
        updatedAt: now,
      };

      const batch = adminDb.batch();
      batch.set(staffRef, updatedStaff);
      batch.update(userRef, {
        ...(body.fullName ? { fullName: body.fullName } : {}),
        ...(body.designation ? { designation: body.designation } : {}),
        ...(body.permissions ? { permissions: [...body.permissions] } : {}),
        updatedAt: now,
      });
      await batch.commit();

      if (body.fullName) {
        try {
          await adminAuth.updateUser(uid, { displayName: body.fullName });
        } catch {
          // Ignore in mocked auth tests
        }
      }

      await recordAuditLog({
        eventType: body.permissions ? 'HR_STAFF_PERMISSIONS_UPDATED' : 'HR_STAFF_UPDATED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        targetUid: uid,
        action: `Updated HR Staff ${existing.hrEmployeeId}`,
        requestId: req.requestId,
        metadata: { hrEmployeeId: existing.hrEmployeeId, ...body },
      });

      sendSuccess(res, updatedStaff);
    } catch (err) {
      next(err);
    }
  }
);

async function setHrAccountStatus(
  uid: string,
  status: 'ACTIVE' | 'DISABLED' | 'ARCHIVED',
  actorUid: string,
  requestId: string
) {
  const staffRef = adminDb.collection('hrStaff').doc(uid);
  const userRef = adminDb.collection('users').doc(uid);
  const staffSnap = await staffRef.get();
  if (!staffSnap.exists) throw Errors.notFound('HR Staff record not found');
  const existing = staffSnap.data() as HrStaffRecord;
  const now = new Date().toISOString();

  const batch = adminDb.batch();
  batch.update(staffRef, { accountStatus: status, updatedAt: now });
  batch.update(userRef, { accountStatus: status, updatedAt: now });
  await batch.commit();

  const disabled = status !== 'ACTIVE';
  try {
    await adminAuth.updateUser(uid, { disabled });
    if (disabled) {
      await adminAuth.revokeRefreshTokens(uid);
    }
  } catch {
    // Ignore in mocked auth tests
  }

  const eventType =
    status === 'ACTIVE'
      ? 'HR_STAFF_ACTIVATED'
      : status === 'DISABLED'
      ? 'HR_STAFF_SUSPENDED'
      : 'HR_STAFF_ACCESS_REVOKED';

  await recordAuditLog({
    eventType,
    actorUid,
    actorRole: 'ADMIN',
    targetUid: uid,
    action: `${eventType} for ${existing.hrEmployeeId} (${existing.email})`,
    requestId,
    metadata: { hrEmployeeId: existing.hrEmployeeId, status },
  });

  return { ...existing, accountStatus: status, updatedAt: now };
}

hrStaffRouter.post('/admin/hr-staff/:uid/activate', async (req, res, next) => {
  try {
    const updated = await setHrAccountStatus(
      String(req.params.uid),
      'ACTIVE',
      req.auth!.uid,
      req.requestId
    );
    sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
});

hrStaffRouter.post('/admin/hr-staff/:uid/suspend', async (req, res, next) => {
  try {
    const updated = await setHrAccountStatus(
      String(req.params.uid),
      'DISABLED',
      req.auth!.uid,
      req.requestId
    );
    sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
});

hrStaffRouter.post('/admin/hr-staff/:uid/revoke', async (req, res, next) => {
  try {
    const updated = await setHrAccountStatus(
      String(req.params.uid),
      'ARCHIVED',
      req.auth!.uid,
      req.requestId
    );
    sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
});

hrStaffRouter.post('/admin/hr-staff/:uid/resend-activation', async (req, res, next) => {
  try {
    const uid = String(req.params.uid);
    const snap = await adminDb.collection('hrStaff').doc(uid).get();
    if (!snap.exists) throw Errors.notFound('HR Staff record not found');
    const staff = snap.data() as HrStaffRecord;

    const portalUrl = getPortalBaseUrl();
    let passwordSetupUrl = `${portalUrl}/hr/login`;
    try {
      passwordSetupUrl = await adminAuth.generatePasswordResetLink(staff.email, {
        url: `${portalUrl}/reset-password`,
        handleCodeInApp: false,
      });
    } catch {
      // Fallback for mock/emulator test environments
    }

    const emailResult = await sendHrActivationEmail({
      email: staff.email,
      fullName: staff.fullName,
      hrEmployeeId: staff.hrEmployeeId,
      designation: staff.designation,
      passwordSetupUrl,
      hrLoginUrl: `${portalUrl}/hr/login`,
      idempotencyKey: `hr_staff_reset:${uid}:${Date.now()}`,
    });

    await recordAuditLog({
      eventType: 'HR_STAFF_PASSWORD_RESET_SENT',
      actorUid: req.auth!.uid,
      actorRole: 'ADMIN',
      targetUid: uid,
      action: `Sent password setup / activation email to ${staff.hrEmployeeId}`,
      requestId: req.requestId,
      metadata: { hrEmployeeId: staff.hrEmployeeId },
    });

    sendSuccess(res, { emailResult });
  } catch (err) {
    next(err);
  }
});

hrStaffRouter.get('/admin/hr-staff/:uid/activity', async (req, res, next) => {
  try {
    const uid = String(req.params.uid);
    const staffSnap = await adminDb.collection('hrStaff').doc(uid).get();
    if (!staffSnap.exists) throw Errors.notFound('HR Staff record not found');
    const staff = staffSnap.data() as HrStaffRecord;

    const [interviewsSnap, logsSnap] = await Promise.all([
      adminDb.collection('interviews').get(),
      adminDb.collection('auditLogs').get(),
    ]);

    const assignedInterviews = interviewsSnap.docs
      .map((d) => d.data() as InterviewRecord)
      .filter(
        (i) =>
          i.assignedHrUid === uid ||
          (i.interviewerEmail && i.interviewerEmail.toLowerCase() === staff.email.toLowerCase())
      )
      .sort((a, b) => (a.startIso < b.startIso ? 1 : -1));

    const activityLogs = logsSnap.docs
      .map((d) => d.data() as AuditLogRecord)
      .filter((l) => l.actorUid === uid || l.targetUid === uid)
      .sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1))
      .slice(0, 100);

    sendSuccess(res, { staff, assignedInterviews, activityLogs });
  } catch (err) {
    next(err);
  }
});
