import { Router } from 'express';
import {
  resolveAccountSetupStatus,
  resolveSetupStep,
  type CandidateRecord,
  type UserRecord,
} from '@workdesk/shared';
import { adminAuth, adminDb } from '../config/firebase.js';
import { authenticate } from '../middleware/auth.js';
import { recordAuditLog } from '../services/auditService.js';
import { createNotification } from '../services/notificationService.js';
import { Errors } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export const authRouter = Router();

authRouter.get('/me', authenticate, async (req, res, next) => {
  try {
    const { uid, user } = req.auth!;
    let candidate: CandidateRecord | null = null;

    if (user.role === 'STUDENT') {
      const candSnap = await adminDb.collection('candidates').doc(uid).get();
      if (candSnap.exists) {
        const data = candSnap.data() as CandidateRecord;
        // Never expose internalNotes to students
        const safeAdminInfo = { ...(data.administrativeInformation || {}) };
        delete safeAdminInfo.internalNotes;
        candidate = {
          ...data,
          administrativeInformation: safeAdminInfo,
        };
      }
    }

    sendSuccess(res, {
      user,
      candidate,
      setupStep: user.role === 'STUDENT' ? resolveSetupStep(user) : 'COMPLETED',
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/first-login', authenticate, async (req, res, next) => {
  try {
    const { uid, user, role } = req.auth!;
    const now = new Date().toISOString();
    const isFirstLogin = !user.firstLoginCompleted;

    const updates: Partial<UserRecord> = {
      firstLoginCompleted: true,
      firstLoginAt: user.firstLoginAt || now,
      lastLoginAt: now,
      updatedAt: now,
    };

    const updatedUser: UserRecord = { ...user, ...updates };
    updatedUser.accountSetupStatus = resolveAccountSetupStatus(updatedUser);

    await adminDb.collection('users').doc(uid).update({
      ...updates,
      accountSetupStatus: updatedUser.accountSetupStatus,
    });

    if (isFirstLogin) {
      await recordAuditLog({
        eventType: 'STUDENT_FIRST_LOGIN',
        actorUid: uid,
        actorRole: role,
        targetUid: uid,
        action: 'Recorded first successful login',
        requestId: req.requestId,
      });

      if (role === 'STUDENT') {
        await createNotification({
          recipientUid: uid,
          type: 'WELCOME',
          title: 'Welcome to Heal Bharat WorkDesk',
          message:
            'Please complete email verification, password update, and your candidate profile to unlock your dashboard.',
          actionUrl: '/student/setup/verify-email',
        });
      }
    }

    sendSuccess(res, {
      user: updatedUser,
      setupStep: role === 'STUDENT' ? resolveSetupStep(updatedUser) : 'COMPLETED',
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/sync-email-verification', authenticate, async (req, res, next) => {
  try {
    const { uid, user, role } = req.auth!;
    const authUser = await adminAuth.getUser(uid);
    const now = new Date().toISOString();

    if (!authUser.emailVerified) {
      sendSuccess(res, {
        emailVerified: false,
        user,
        setupStep: resolveSetupStep(user),
      });
      return;
    }

    const wasVerified = user.emailVerified;
    const updatedUser: UserRecord = {
      ...user,
      emailVerified: true,
      updatedAt: now,
    };
    updatedUser.accountSetupStatus = resolveAccountSetupStatus(updatedUser);

    await adminDb.collection('users').doc(uid).update({
      emailVerified: true,
      accountSetupStatus: updatedUser.accountSetupStatus,
      updatedAt: now,
    });

    if (!wasVerified) {
      if (role === 'STUDENT') {
        await adminDb.collection('candidates').doc(uid).update({
          currentSetupStep: resolveSetupStep(updatedUser),
          updatedAt: now,
        });
      }

      await recordAuditLog({
        eventType: 'EMAIL_VERIFIED',
        actorUid: uid,
        actorRole: role,
        targetUid: uid,
        action: 'Email address verified via Firebase Auth',
        requestId: req.requestId,
      });
    }

    sendSuccess(res, {
      emailVerified: true,
      user: updatedUser,
      setupStep: resolveSetupStep(updatedUser),
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/complete-password-change', authenticate, async (req, res, next) => {
  try {
    const { uid, user, role, token } = req.auth!;
    const recoveryOnly = Boolean((req.body as { recoveryOnly?: boolean } | undefined)?.recoveryOnly);

    // Idempotent return if already completed
    if (!user.mustChangePassword) {
      sendSuccess(res, {
        user,
        setupStep: role === 'STUDENT' ? resolveSetupStep(user) : 'COMPLETED',
      });
      return;
    }

    const authUser = await adminAuth.getUser(uid);

    // Verify using trusted Firebase Auth state:
    // After password update, Firebase updates tokensValidAfterTime and/or user re-authenticates (recent auth_time).
    const authTimeMs = (token.auth_time || 0) * 1000;
    const accountCreatedMs = new Date(user.createdAt).getTime();
    const tokensValidAfterMs = authUser.tokensValidAfterTime
      ? new Date(authUser.tokensValidAfterTime).getTime()
      : 0;

    const fifteenMinutesAgo = Date.now() - 15 * 60 * 1000;
    const hasRecentAuth = authTimeMs >= fifteenMinutesAgo && authTimeMs >= accountCreatedMs - 1000;
    const hasPostCreationTokenUpdate = tokensValidAfterMs > accountCreatedMs;
    const hasVerifiedPostCreationPasswordUpdate = tokensValidAfterMs > accountCreatedMs + 5000;

    if (recoveryOnly) {
      if (!hasVerifiedPostCreationPasswordUpdate || !hasRecentAuth) {
        throw Errors.badRequest(
          'No prior Firebase password update was detected. Please change your temporary password using the form.'
        );
      }
    } else if (!hasRecentAuth && !hasPostCreationTokenUpdate) {
      throw Errors.badRequest(
        'Password change could not be verified from authentication state. Please reauthenticate and update your password.'
      );
    }

    const now = new Date().toISOString();
    const updatedUser: UserRecord = {
      ...user,
      firstLoginCompleted: true,
      firstLoginAt: user.firstLoginAt || now,
      mustChangePassword: false,
      passwordChangedAt: now,
      updatedAt: now,
    };
    updatedUser.accountSetupStatus = resolveAccountSetupStatus(updatedUser);
    const nextSetupStep = role === 'STUDENT' ? resolveSetupStep(updatedUser) : 'COMPLETED';

    const batch = adminDb.batch();
    batch.update(adminDb.collection('users').doc(uid), {
      firstLoginCompleted: true,
      firstLoginAt: updatedUser.firstLoginAt,
      mustChangePassword: false,
      passwordChangedAt: now,
      accountSetupStatus: updatedUser.accountSetupStatus,
      updatedAt: now,
    });

    if (role === 'STUDENT') {
      const candRef = adminDb.collection('candidates').doc(uid);
      const candSnap = await candRef.get();
      if (candSnap.exists) {
        batch.update(candRef, {
          currentSetupStep: nextSetupStep,
          updatedAt: now,
        });
      }
    }

    await batch.commit();

    await recordAuditLog({
      eventType: 'PASSWORD_CHANGED',
      actorUid: uid,
      actorRole: role,
      targetUid: uid,
      action: recoveryOnly
        ? 'Recovered and completed mandatory password change state'
        : 'Completed mandatory password change',
      requestId: req.requestId,
    });

    sendSuccess(res, {
      user: updatedUser,
      setupStep: nextSetupStep,
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/sync-email-change', authenticate, async (req, res, next) => {
  try {
    const { uid, user, role } = req.auth!;
    const authUser = await adminAuth.getUser(uid);
    const newEmail = authUser.email;

    if (!newEmail) {
      throw Errors.badRequest('No email found on authentication record');
    }

    const now = new Date().toISOString();
    await adminDb.collection('users').doc(uid).update({
      email: newEmail,
      emailVerified: authUser.emailVerified,
      updatedAt: now,
    });

    if (role === 'STUDENT') {
      await adminDb.collection('candidates').doc(uid).update({
        'personalInformation.registeredEmail': newEmail,
        updatedAt: now,
      });
    }

    if (newEmail !== user.email) {
      await recordAuditLog({
        eventType: 'EMAIL_UPDATED',
        actorUid: uid,
        actorRole: role,
        targetUid: uid,
        action: 'Synchronized updated registered email from Firebase Auth',
        requestId: req.requestId,
        metadata: { previousEmail: user.email, newEmail },
      });
    }

    sendSuccess(res, { email: newEmail, emailVerified: authUser.emailVerified });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/revoke-sessions', authenticate, async (req, res, next) => {
  try {
    const { uid, role } = req.auth!;
    await adminAuth.revokeRefreshTokens(uid);

    await recordAuditLog({
      eventType: 'SESSIONS_REVOKED',
      actorUid: uid,
      actorRole: role,
      targetUid: uid,
      action: 'User revoked all active sessions',
      requestId: req.requestId,
    });

    sendSuccess(res, { message: 'All sessions have been revoked.' });
  } catch (err) {
    next(err);
  }
});
