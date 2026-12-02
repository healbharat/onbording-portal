import crypto from 'node:crypto';
import { Router } from 'express';
import {
  adminCandidateUpdateSchema,
  candidateListQuerySchema,
  createCandidateSchema,
  formatCandidateDisplayName,
  passwordSchema,
  type AccountInvitation,
  type CandidateRecord,
  type UserRecord,
} from '@workdesk/shared';
import { z } from 'zod';
import { env, isEmailProviderConfigured } from '../config/env.js';
import { adminAuth, adminDb } from '../config/firebase.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import { recordAuditLog } from '../services/auditService.js';
import { generateCandidateId } from '../services/candidateIdService.js';
import {
  getPortalBaseUrl,
  sendWelcomeOnboardingEmail,
} from '../services/emailService.js';
import { createNotification } from '../services/notificationService.js';
import { Errors } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export const adminCandidateRouter = Router();

adminCandidateRouter.use(authenticate, requireRole('ADMIN'));

// 1. Create Candidate Account
adminCandidateRouter.post(
  '/',
  validateBody(createCandidateSchema),
  async (req, res, next) => {
    const { email, temporaryPassword, requirePasswordChange, accountStatus } =
      req.body as z.infer<typeof createCandidateSchema>;

    let createdAuthUid: string | null = null;

    try {
      // Check duplicate account in Firebase Auth
      try {
        await adminAuth.getUserByEmail(email);
        throw Errors.conflict('An account with this email address already exists.');
      } catch (lookupErr: unknown) {
        const code = (lookupErr as { code?: string })?.code;
        if (code && code !== 'auth/user-not-found') {
          throw lookupErr;
        }
        if (lookupErr instanceof Error && lookupErr.name === 'AppError') {
          throw lookupErr;
        }
      }

      // Create user in Firebase Auth
      const authUser = await adminAuth.createUser({
        email,
        password: temporaryPassword,
        emailVerified: false,
        disabled: accountStatus === 'DISABLED',
      });
      createdAuthUid = authUser.uid;

      // Assign STUDENT role via custom claims
      await adminAuth.setCustomUserClaims(authUser.uid, { role: 'STUDENT' });

      // Generate concurrency-safe Candidate ID
      const candidateId = await generateCandidateId();
      const now = new Date().toISOString();

      const userRecord: UserRecord = {
        uid: authUser.uid,
        email,
        role: 'STUDENT',
        accountStatus,
        accountSetupStatus: 'ACCOUNT_CREATED',
        emailVerified: false,
        firstLoginCompleted: false,
        mustChangePassword: requirePasswordChange,
        profileCompleted: false,
        createdBy: req.auth!.uid,
        createdAt: now,
        updatedAt: now,
        firstLoginAt: null,
        lastLoginAt: null,
        passwordChangedAt: null,
        profileCompletedAt: null,
      };

      const candidateRecord: CandidateRecord = {
        uid: authUser.uid,
        candidateId,
        personalInformation: {
          registeredEmail: email,
        },
        addressInformation: {},
        educationalInformation: {},
        professionalInformation: {
          technicalSkills: [],
          nonTechnicalSkills: [],
          careerInterests: [],
        },
        emergencyContact: {},
        administrativeInformation: {},
        profileCompletionPercentage: 0,
        profileStatus: 'NOT_STARTED',
        onboardingStatus: 'LOCKED',
        currentSetupStep: 'VERIFY_EMAIL',
        declarationAccepted: false,
        declarationAcceptedAt: null,
        departmentId: null,
        batchId: null,
        createdAt: now,
        updatedAt: now,
        submittedAt: null,
      };

      const batch = adminDb.batch();
      batch.set(adminDb.collection('users').doc(authUser.uid), userRecord);
      batch.set(adminDb.collection('candidates').doc(authUser.uid), candidateRecord);
      await batch.commit();

      // Always generate activation link & send mandatory Welcome + Onboarding Guide email
      const inviteId = crypto.randomUUID();
      const expiresAt = new Date(
        Date.now() + env.tempPasswordExpiryHours * 60 * 60 * 1000
      ).toISOString();

      const emailConfigured = isEmailProviderConfigured();
      const loginContinueUrl = `${getPortalBaseUrl()}/student/login`;
      let activationUrl = loginContinueUrl;
      try {
        activationUrl = await adminAuth.generatePasswordResetLink(email, {
          url: loginContinueUrl,
        });
      } catch {
        activationUrl = loginContinueUrl;
      }

      const emailPromise = sendWelcomeOnboardingEmail({
        candidateUid: authUser.uid,
        candidateId,
        candidateEmail: email,
        candidateFullName: candidateId,
        activationUrl,
        idempotencyKey: `welcome_invite:${authUser.uid}`,
      });

      const emailResult =
        env.nodeEnv === 'test'
          ? await emailPromise
          : await Promise.race([
              emailPromise,
              new Promise<{
                configured: boolean;
                sent: boolean;
                message: string;
              }>((resolve) =>
                setTimeout(
                  () =>
                    resolve({
                      configured: emailConfigured,
                      sent: false,
                      message: 'Welcome email queued for background delivery.',
                    }),
                  3000
                )
              ),
            ]);

      const invitationStatus = emailResult.sent
        ? 'PROVIDER_ACCEPTED'
        : emailConfigured
        ? 'FAILED'
        : 'QUEUED';

      const invitation: AccountInvitation = {
        id: inviteId,
        uid: authUser.uid,
        email,
        candidateId,
        status: emailResult.sent ? 'SENT' : 'NOT_CONFIGURED',
        deliveryConfigured: emailConfigured,
        expiresAt,
        createdBy: req.auth!.uid,
        createdAt: now,
        sentAt: emailResult.sent ? now : null,
      };

      await adminDb.collection('accountInvitations').doc(inviteId).set(invitation);
      const invitationInfo = {
        created: true,
        emailSent: emailResult.sent,
        status: invitationStatus,
        message: emailResult.message,
      };

      // Create welcome notification & audit log (never log activation tokens)
      await createNotification({
        recipientUid: authUser.uid,
        type: 'ACCOUNT_CREATED',
        title: 'Candidate Account Created',
        message: `Your candidate account (${candidateId}) has been provisioned. Complete your account setup to get started.`,
        actionUrl: '/student/setup/verify-email',
      });

      await recordAuditLog({
        eventType: 'CANDIDATE_ACCOUNT_CREATED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        targetUid: authUser.uid,
        action: `Created candidate account ${candidateId}`,
        requestId: req.requestId,
        metadata: {
          candidateId,
          email,
          accountStatus,
          requirePasswordChange,
          welcomeEmailStatus: invitationStatus,
        },
      });

      sendSuccess(
        res,
        {
          user: userRecord,
          candidate: candidateRecord,
          invitation: invitationInfo,
        },
        201
      );
    } catch (err) {
      // Failure recovery: roll back Firebase Auth user if Firestore creation failed
      if (createdAuthUid) {
        try {
          await adminAuth.deleteUser(createdAuthUid);
        } catch (rollbackErr) {
          console.error('Rollback failed for Auth UID:', createdAuthUid, rollbackErr);
        }
      }
      next(err);
    }
  }
);

// 2. List Candidates with filters, search, sorting & pagination
adminCandidateRouter.get(
  '/',
  validateQuery(candidateListQuerySchema),
  async (req, res, next) => {
    try {
      const q = (req as unknown as { validatedQuery: z.infer<typeof candidateListQuerySchema> })
        .validatedQuery;

      const [usersSnap, candidatesSnap, deptsSnap, batchesSnap] = await Promise.all([
        adminDb.collection('users').where('role', '==', 'STUDENT').get(),
        adminDb.collection('candidates').get(),
        adminDb.collection('departments').get(),
        adminDb.collection('batches').get(),
      ]);

      const userMap = new Map<string, UserRecord>();
      usersSnap.forEach((doc) => userMap.set(doc.id, doc.data() as UserRecord));

      const deptMap = new Map<string, string>();
      deptsSnap.forEach((doc) => deptMap.set(doc.id, (doc.data() as { name: string }).name));

      const batchMap = new Map<string, string>();
      batchesSnap.forEach((doc) => batchMap.set(doc.id, (doc.data() as { name: string }).name));

      let rows = candidatesSnap.docs.map((doc) => {
        const candidate = doc.data() as CandidateRecord;
        const user = userMap.get(candidate.uid);
        return {
          uid: candidate.uid,
          candidateId: candidate.candidateId,
          displayName: formatCandidateDisplayName(candidate),
          profilePhotoUrl: candidate.personalInformation?.profilePhotoUrl || '',
          email: user?.email || candidate.personalInformation?.registeredEmail || '',
          mobileNumber: candidate.personalInformation?.mobileNumber || '',
          departmentId: candidate.departmentId,
          departmentName: candidate.departmentId ? deptMap.get(candidate.departmentId) || '' : '',
          batchId: candidate.batchId,
          batchName: candidate.batchId ? batchMap.get(candidate.batchId) || '' : '',
          accountStatus: user?.accountStatus || 'ACTIVE',
          emailVerified: user?.emailVerified ?? false,
          firstLoginCompleted: user?.firstLoginCompleted ?? false,
          mustChangePassword: user?.mustChangePassword ?? true,
          profileCompletionPercentage: candidate.profileCompletionPercentage ?? 0,
          profileStatus: candidate.profileStatus,
          onboardingStatus: candidate.onboardingStatus,
          createdAt: candidate.createdAt,
          updatedAt: candidate.updatedAt,
          lastLoginAt: user?.lastLoginAt || null,
        };
      });

      // Apply filters
      if (q.search) {
        const s = q.search.toLowerCase();
        rows = rows.filter(
          (r) =>
            r.candidateId.toLowerCase().includes(s) ||
            r.displayName.toLowerCase().includes(s) ||
            r.email.toLowerCase().includes(s) ||
            r.mobileNumber.toLowerCase().includes(s)
        );
      }
      if (q.accountStatus) rows = rows.filter((r) => r.accountStatus === q.accountStatus);
      if (q.emailVerified !== undefined) {
        const expected = q.emailVerified === 'true';
        rows = rows.filter((r) => r.emailVerified === expected);
      }
      if (q.firstLoginCompleted !== undefined) {
        const expected = q.firstLoginCompleted === 'true';
        rows = rows.filter((r) => r.firstLoginCompleted === expected);
      }
      if (q.profileStatus) rows = rows.filter((r) => r.profileStatus === q.profileStatus);
      if (q.departmentId) rows = rows.filter((r) => r.departmentId === q.departmentId);
      if (q.batchId) rows = rows.filter((r) => r.batchId === q.batchId);
      if (q.onboardingStatus) rows = rows.filter((r) => r.onboardingStatus === q.onboardingStatus);
      if (q.dateFrom) rows = rows.filter((r) => r.createdAt >= q.dateFrom!);
      if (q.dateTo) rows = rows.filter((r) => r.createdAt <= q.dateTo!);

      // Sort
      rows.sort((a, b) => {
        const valA = a[q.sortBy];
        const valB = b[q.sortBy];
        if (valA < valB) return q.sortOrder === 'asc' ? -1 : 1;
        if (valA > valB) return q.sortOrder === 'asc' ? 1 : -1;
        return 0;
      });

      const total = rows.length;
      const totalPages = Math.max(1, Math.ceil(total / q.limit));
      const start = (q.page - 1) * q.limit;
      const paged = rows.slice(start, start + q.limit);

      sendSuccess(res, paged, 200, {
        page: q.page,
        limit: q.limit,
        total,
        totalPages,
      });
    } catch (err) {
      next(err);
    }
  }
);

// 3. Get single candidate detail
adminCandidateRouter.get('/:uid', async (req, res, next) => {
  try {
    const uid = String(req.params.uid);
    const [userSnap, candSnap] = await Promise.all([
      adminDb.collection('users').doc(uid).get(),
      adminDb.collection('candidates').doc(uid).get(),
    ]);

    if (!userSnap.exists || !candSnap.exists) {
      throw Errors.notFound('Candidate not found');
    }

    const user = userSnap.data() as UserRecord;
    const candidate = candSnap.data() as CandidateRecord;

    let departmentName: string | null = null;
    let batchName: string | null = null;
    if (candidate.departmentId) {
      const dSnap = await adminDb.collection('departments').doc(candidate.departmentId).get();
      if (dSnap.exists) departmentName = (dSnap.data() as { name: string }).name;
    }
    if (candidate.batchId) {
      const bSnap = await adminDb.collection('batches').doc(candidate.batchId).get();
      if (bSnap.exists) batchName = (bSnap.data() as { name: string }).name;
    }

    sendSuccess(res, {
      user,
      candidate: {
        ...candidate,
        administrativeInformation: {
          ...candidate.administrativeInformation,
          departmentName,
          batchName,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

// 4. Update administrative information, department, batch, designation, etc.
adminCandidateRouter.patch(
  '/:uid',
  validateBody(adminCandidateUpdateSchema),
  async (req, res, next) => {
    try {
      const uid = String(req.params.uid);
      const body = req.body as z.infer<typeof adminCandidateUpdateSchema>;

      const candRef = adminDb.collection('candidates').doc(uid);
      const candSnap = await candRef.get();
      if (!candSnap.exists) {
        throw Errors.notFound('Candidate not found');
      }

      const existing = candSnap.data() as CandidateRecord;
      const now = new Date().toISOString();

      let departmentName = existing.administrativeInformation?.departmentName ?? null;
      if (body.departmentId !== undefined) {
        if (body.departmentId === null || body.departmentId === '') {
          departmentName = null;
        } else {
          const deptSnap = await adminDb.collection('departments').doc(body.departmentId).get();
          if (!deptSnap.exists) throw Errors.badRequest('Selected department does not exist');
          departmentName = (deptSnap.data() as { name: string }).name;
        }
      }

      let batchName = existing.administrativeInformation?.batchName ?? null;
      if (body.batchId !== undefined) {
        if (body.batchId === null || body.batchId === '') {
          batchName = null;
        } else {
          const batchSnap = await adminDb.collection('batches').doc(body.batchId).get();
          if (!batchSnap.exists) throw Errors.badRequest('Selected batch does not exist');
          batchName = (batchSnap.data() as { name: string }).name;
        }
      }

      const nextDeptId =
        body.departmentId !== undefined ? body.departmentId || null : existing.departmentId;
      const nextBatchId = body.batchId !== undefined ? body.batchId || null : existing.batchId;

      const updatedAdminInfo = {
        ...existing.administrativeInformation,
        ...body,
        departmentId: nextDeptId,
        departmentName,
        batchId: nextBatchId,
        batchName,
      };

      await candRef.update({
        departmentId: nextDeptId,
        batchId: nextBatchId,
        administrativeInformation: updatedAdminInfo,
        updatedAt: now,
      });

      if (nextDeptId && nextDeptId !== existing.departmentId) {
        await createNotification({
          recipientUid: uid,
          type: 'DEPARTMENT_ASSIGNED',
          title: 'Department Assigned',
          message: `You have been assigned to the ${departmentName} department.`,
          actionUrl: '/student/dashboard',
        });
        await recordAuditLog({
          eventType: 'DEPARTMENT_ASSIGNED',
          actorUid: req.auth!.uid,
          actorRole: 'ADMIN',
          targetUid: uid,
          action: `Assigned department ${departmentName}`,
          requestId: req.requestId,
          metadata: { departmentId: nextDeptId, departmentName },
        });
      }

      if (nextBatchId && nextBatchId !== existing.batchId) {
        await createNotification({
          recipientUid: uid,
          type: 'BATCH_ASSIGNED',
          title: 'Batch Assigned',
          message: `You have been assigned to batch ${batchName}.`,
          actionUrl: '/student/dashboard',
        });
        await recordAuditLog({
          eventType: 'BATCH_ASSIGNED',
          actorUid: req.auth!.uid,
          actorRole: 'ADMIN',
          targetUid: uid,
          action: `Assigned batch ${batchName}`,
          requestId: req.requestId,
          metadata: { batchId: nextBatchId, batchName },
        });
      }

      await recordAuditLog({
        eventType: 'CANDIDATE_ADMIN_INFO_UPDATED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        targetUid: uid,
        action: 'Updated candidate administrative information',
        requestId: req.requestId,
      });

      const updatedSnap = await candRef.get();
      sendSuccess(res, updatedSnap.data());
    } catch (err) {
      next(err);
    }
  }
);

// 5. Activate candidate account
adminCandidateRouter.post('/:uid/activate', async (req, res, next) => {
  try {
    const uid = String(req.params.uid);
    const userRef = adminDb.collection('users').doc(uid);
    const userSnap = await userRef.get();
    if (!userSnap.exists) throw Errors.notFound('Candidate not found');

    const now = new Date().toISOString();
    await adminAuth.updateUser(uid, { disabled: false });
    await userRef.update({ accountStatus: 'ACTIVE', updatedAt: now });

    await createNotification({
      recipientUid: uid,
      type: 'ACCOUNT_STATUS_UPDATED',
      title: 'Account Activated',
      message: 'Your Heal Bharat WorkDesk account has been activated.',
    });

    await recordAuditLog({
      eventType: 'ACCOUNT_ACTIVATED',
      actorUid: req.auth!.uid,
      actorRole: 'ADMIN',
      targetUid: uid,
      action: 'Activated candidate account',
      requestId: req.requestId,
    });

    sendSuccess(res, { accountStatus: 'ACTIVE' });
  } catch (err) {
    next(err);
  }
});

// 6. Deactivate candidate account & revoke sessions
adminCandidateRouter.post('/:uid/deactivate', async (req, res, next) => {
  try {
    const uid = String(req.params.uid);
    const userRef = adminDb.collection('users').doc(uid);
    const userSnap = await userRef.get();
    if (!userSnap.exists) throw Errors.notFound('Candidate not found');

    const now = new Date().toISOString();
    await adminAuth.updateUser(uid, { disabled: true });
    await adminAuth.revokeRefreshTokens(uid);
    await userRef.update({ accountStatus: 'DISABLED', updatedAt: now });

    await recordAuditLog({
      eventType: 'ACCOUNT_DEACTIVATED',
      actorUid: req.auth!.uid,
      actorRole: 'ADMIN',
      targetUid: uid,
      action: 'Deactivated candidate account and revoked sessions',
      requestId: req.requestId,
    });

    sendSuccess(res, { accountStatus: 'DISABLED' });
  } catch (err) {
    next(err);
  }
});

// 7. Admin Reset Password (never exposes existing password)
const resetPasswordBodySchema = z.object({
  newTemporaryPassword: passwordSchema.optional(),
  requirePasswordChange: z.boolean().default(true),
});

adminCandidateRouter.post(
  '/:uid/reset-password',
  validateBody(resetPasswordBodySchema),
  async (req, res, next) => {
    try {
      const uid = String(req.params.uid);
      const { newTemporaryPassword, requirePasswordChange } = req.body as z.infer<
        typeof resetPasswordBodySchema
      >;

      const userRef = adminDb.collection('users').doc(uid);
      const userSnap = await userRef.get();
      if (!userSnap.exists) throw Errors.notFound('Candidate not found');
      const user = userSnap.data() as UserRecord;

      const now = new Date().toISOString();
      let resetLink: string | undefined;

      if (newTemporaryPassword) {
        await adminAuth.updateUser(uid, { password: newTemporaryPassword });
        await adminAuth.revokeRefreshTokens(uid);
        await userRef.update({
          mustChangePassword: requirePasswordChange,
          updatedAt: now,
        });
      } else {
        try {
          resetLink = await adminAuth.generatePasswordResetLink(user.email);
        } catch {
          resetLink = undefined;
        }
      }

      await recordAuditLog({
        eventType: 'ADMIN_PASSWORD_RESET',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        targetUid: uid,
        action: newTemporaryPassword
          ? 'Administrator set a new temporary password and revoked sessions'
          : 'Administrator generated a password reset link',
        requestId: req.requestId,
      });

      sendSuccess(res, {
        message: newTemporaryPassword
          ? 'Temporary password updated and existing sessions revoked.'
          : 'Password reset link generated.',
        ...(resetLink ? { resetLink } : {}),
      });
    } catch (err) {
      next(err);
    }
  }
);

// 8. Send / Resend Invitation (rate-limited to prevent abuse)
adminCandidateRouter.post('/:uid/send-invitation', async (req, res, next) => {
  try {
    const uid = String(req.params.uid);
    const [userSnap, candSnap, prevInvitesSnap] = await Promise.all([
      adminDb.collection('users').doc(uid).get(),
      adminDb.collection('candidates').doc(uid).get(),
      adminDb.collection('accountInvitations').where('uid', '==', uid).get(),
    ]);

    if (!userSnap.exists || !candSnap.exists) {
      throw Errors.notFound('Candidate not found');
    }

    const recentInvite = prevInvitesSnap.docs
      .map((d) => d.data() as AccountInvitation)
      .find((inv) => Date.now() - new Date(inv.createdAt).getTime() < 60_000);
    if (recentInvite) {
      throw Errors.badRequest('Please wait 60 seconds before resending another invitation.');
    }

    const user = userSnap.data() as UserRecord;
    const candidate = candSnap.data() as CandidateRecord;
    const now = new Date().toISOString();
    const expiresAt = new Date(
      Date.now() + env.tempPasswordExpiryHours * 60 * 60 * 1000
    ).toISOString();

    const loginContinueUrl = `${getPortalBaseUrl()}/student/login`;
    let activationUrl = loginContinueUrl;
    try {
      activationUrl = await adminAuth.generatePasswordResetLink(user.email, {
        url: loginContinueUrl,
      });
    } catch {
      activationUrl = loginContinueUrl;
    }

    const emailConfigured = isEmailProviderConfigured();
    const emailResult = await sendWelcomeOnboardingEmail({
      candidateUid: uid,
      candidateId: candidate.candidateId,
      candidateEmail: user.email,
      candidateFullName: candidate.personalInformation?.fullLegalName || candidate.candidateId,
      activationUrl,
      idempotencyKey: `welcome_resend:${uid}:${now.slice(0, 16)}`,
    });

    const inviteId = crypto.randomUUID();
    const invitation: AccountInvitation = {
      id: inviteId,
      uid,
      email: user.email,
      candidateId: candidate.candidateId,
      status: emailResult.sent ? 'SENT' : 'NOT_CONFIGURED',
      deliveryConfigured: emailConfigured,
      expiresAt,
      createdBy: req.auth!.uid,
      createdAt: now,
      sentAt: emailResult.sent ? now : null,
    };

    await adminDb.collection('accountInvitations').doc(inviteId).set(invitation);

    await recordAuditLog({
      eventType: 'INVITATION_CREATED',
      actorUid: req.auth!.uid,
      actorRole: 'ADMIN',
      targetUid: uid,
      action: 'Sent Welcome & Onboarding Guide invitation email',
      requestId: req.requestId,
      metadata: {
        deliveryConfigured: emailConfigured,
        emailSent: emailResult.sent,
        status: emailResult.sent ? 'PROVIDER_ACCEPTED' : emailConfigured ? 'FAILED' : 'QUEUED',
      },
    });

    sendSuccess(res, {
      invitation,
      emailSent: emailResult.sent,
      deliveryConfigured: emailConfigured,
      status: emailResult.sent ? 'PROVIDER_ACCEPTED' : emailConfigured ? 'FAILED' : 'QUEUED',
      message: emailResult.message,
    });
  } catch (err) {
    next(err);
  }
});

// 9. Revoke candidate sessions
adminCandidateRouter.post('/:uid/revoke-sessions', async (req, res, next) => {
  try {
    const uid = String(req.params.uid);
    const userSnap = await adminDb.collection('users').doc(uid).get();
    if (!userSnap.exists) throw Errors.notFound('Candidate not found');

    await adminAuth.revokeRefreshTokens(uid);

    await recordAuditLog({
      eventType: 'SESSIONS_REVOKED',
      actorUid: req.auth!.uid,
      actorRole: 'ADMIN',
      targetUid: uid,
      action: 'Administrator revoked candidate sessions',
      requestId: req.requestId,
    });

    sendSuccess(res, { message: 'Candidate sessions revoked successfully.' });
  } catch (err) {
    next(err);
  }
});

// 10. Candidate activity timeline
adminCandidateRouter.get('/:uid/activity', async (req, res, next) => {
  try {
    const uid = String(req.params.uid);
    const logsSnap = await adminDb
      .collection('auditLogs')
      .where('targetUid', '==', uid)
      .orderBy('timestamp', 'desc')
      .limit(100)
      .get();

    const logs = logsSnap.docs.map((doc) => doc.data());
    sendSuccess(res, logs);
  } catch (err) {
    next(err);
  }
});
