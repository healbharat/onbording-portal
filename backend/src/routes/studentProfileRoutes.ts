import { Router } from 'express';
import {
  calculateProfileCompletion,
  canTransitionOnboardingStatus,
  resolveAccountSetupStatus,
  studentProfileDraftSchema,
  studentProfileSubmitSchema,
  studentProfileUpdateSchema,
  type CandidateRecord,
  type UserRecord,
} from '@workdesk/shared';
import type { z } from 'zod';
import { adminDb } from '../config/firebase.js';
import { authenticate, requireRole, requireSetupComplete } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { recordAuditLog } from '../services/auditService.js';
import { createNotification } from '../services/notificationService.js';
import { Errors } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export const studentProfileRouter = Router();

studentProfileRouter.use(authenticate, requireRole('STUDENT'));

function sanitizeCandidateForStudent(candidate: CandidateRecord): CandidateRecord {
  const safeAdminInfo = { ...(candidate.administrativeInformation || {}) };
  delete safeAdminInfo.internalNotes;
  return {
    ...candidate,
    administrativeInformation: safeAdminInfo,
  };
}

// Get student profile (allowed during setup wizard to resume draft)
studentProfileRouter.get('/profile', async (req, res, next) => {
  try {
    const uid = req.auth!.uid;
    const candSnap = await adminDb.collection('candidates').doc(uid).get();
    if (!candSnap.exists) throw Errors.notFound('Candidate profile not found');

    const candidate = candSnap.data() as CandidateRecord;
    sendSuccess(res, sanitizeCandidateForStudent(candidate));
  } catch (err) {
    next(err);
  }
});

// Get profile completion progress
studentProfileRouter.get('/profile/progress', async (req, res, next) => {
  try {
    const uid = req.auth!.uid;
    const candSnap = await adminDb.collection('candidates').doc(uid).get();
    if (!candSnap.exists) throw Errors.notFound('Candidate profile not found');

    const candidate = candSnap.data() as CandidateRecord;
    sendSuccess(res, {
      profileCompletionPercentage: candidate.profileCompletionPercentage,
      profileStatus: candidate.profileStatus,
      onboardingStatus: candidate.onboardingStatus,
      currentSetupStep: candidate.currentSetupStep,
    });
  } catch (err) {
    next(err);
  }
});

// Save draft during setup wizard
studentProfileRouter.post(
  '/profile/save-draft',
  validateBody(studentProfileDraftSchema),
  async (req, res, next) => {
    try {
      const { uid, user } = req.auth!;
      if (!user.emailVerified || user.mustChangePassword) {
        throw Errors.setupIncomplete(
          !user.emailVerified ? 'VERIFY_EMAIL' : 'CHANGE_PASSWORD',
          'Complete email verification and password change before editing your profile.'
        );
      }

      const candRef = adminDb.collection('candidates').doc(uid);
      const candSnap = await candRef.get();
      if (!candSnap.exists) throw Errors.notFound('Candidate profile not found');

      const existing = candSnap.data() as CandidateRecord;
      const body = req.body as z.infer<typeof studentProfileDraftSchema>;
      const now = new Date().toISOString();

      const merged: CandidateRecord = {
        ...existing,
        personalInformation: {
          ...existing.personalInformation,
          ...body.personalInformation,
          registeredEmail: user.email, // Keep registered email synced & protected
        },
        addressInformation: {
          ...existing.addressInformation,
          ...body.addressInformation,
        },
        educationalInformation: {
          ...existing.educationalInformation,
          ...body.educationalInformation,
        },
        professionalInformation: {
          ...existing.professionalInformation,
          ...body.professionalInformation,
        },
        emergencyContact: {
          ...existing.emergencyContact,
          ...body.emergencyContact,
        },
        updatedAt: now,
      };

      const completion = calculateProfileCompletion(merged);
      const nextStatus = existing.profileStatus === 'COMPLETED' ? 'COMPLETED' : 'DRAFT';

      await candRef.update({
        personalInformation: merged.personalInformation,
        addressInformation: merged.addressInformation,
        educationalInformation: merged.educationalInformation,
        professionalInformation: merged.professionalInformation,
        emergencyContact: merged.emergencyContact,
        profileCompletionPercentage: completion,
        profileStatus: nextStatus,
        updatedAt: now,
      });

      const updatedSnap = await candRef.get();
      sendSuccess(res, sanitizeCandidateForStudent(updatedSnap.data() as CandidateRecord));
    } catch (err) {
      next(err);
    }
  }
);

// Submit completed profile
studentProfileRouter.post(
  '/profile/submit',
  validateBody(studentProfileSubmitSchema),
  async (req, res, next) => {
    try {
      const { uid, user } = req.auth!;
      if (!user.emailVerified || user.mustChangePassword) {
        throw Errors.setupIncomplete(
          !user.emailVerified ? 'VERIFY_EMAIL' : 'CHANGE_PASSWORD',
          'Complete email verification and password change before submitting your profile.'
        );
      }

      const candRef = adminDb.collection('candidates').doc(uid);
      const candSnap = await candRef.get();
      if (!candSnap.exists) throw Errors.notFound('Candidate profile not found');

      const existing = candSnap.data() as CandidateRecord;
      const body = req.body as z.infer<typeof studentProfileSubmitSchema>;
      const now = new Date().toISOString();

      const nextOnboardingStatus =
        existing.onboardingStatus === 'LOCKED' &&
        canTransitionOnboardingStatus('LOCKED', 'AWAITING_ASSIGNMENT')
          ? 'AWAITING_ASSIGNMENT'
          : existing.onboardingStatus;

      const updatedCandidate: Partial<CandidateRecord> = {
        personalInformation: {
          ...existing.personalInformation,
          ...body.personalInformation,
          registeredEmail: user.email,
        },
        addressInformation: body.addressInformation,
        educationalInformation: body.educationalInformation,
        professionalInformation: body.professionalInformation,
        emergencyContact: body.emergencyContact || {},
        declarationAccepted: true,
        declarationAcceptedAt: now,
        profileStatus: 'COMPLETED',
        onboardingStatus: nextOnboardingStatus,
        currentSetupStep: 'COMPLETED',
        submittedAt: existing.submittedAt || now,
        updatedAt: now,
      };

      const completion = calculateProfileCompletion({
        ...existing,
        ...updatedCandidate,
      });

      updatedCandidate.profileCompletionPercentage = completion;

      const updatedUser: UserRecord = {
        ...user,
        profileCompleted: true,
        profileCompletedAt: user.profileCompletedAt || now,
        updatedAt: now,
      };
      updatedUser.accountSetupStatus = resolveAccountSetupStatus(updatedUser);

      const batch = adminDb.batch();
      batch.update(candRef, updatedCandidate);
      batch.update(adminDb.collection('users').doc(uid), {
        profileCompleted: true,
        profileCompletedAt: updatedUser.profileCompletedAt,
        accountSetupStatus: updatedUser.accountSetupStatus,
        updatedAt: now,
      });
      await batch.commit();

      await createNotification({
        recipientUid: uid,
        type: 'PROFILE_SUBMITTED',
        title: 'Profile Submitted Successfully',
        message:
          'Your profile has been successfully completed. Our HR team will assign your onboarding tasks shortly.',
        actionUrl: '/student/dashboard',
      });

      await recordAuditLog({
        eventType: 'PROFILE_SUBMITTED',
        actorUid: uid,
        actorRole: 'STUDENT',
        targetUid: uid,
        action: 'Submitted completed candidate profile',
        requestId: req.requestId,
        metadata: { candidateId: existing.candidateId, completion },
      });

      const finalSnap = await candRef.get();
      sendSuccess(res, {
        user: updatedUser,
        candidate: sanitizeCandidateForStudent(finalSnap.data() as CandidateRecord),
      });
    } catch (err) {
      next(err);
    }
  }
);

// Update own profile after setup completion (protected fields stripped by Zod schema)
studentProfileRouter.patch(
  '/profile',
  requireSetupComplete,
  validateBody(studentProfileUpdateSchema),
  async (req, res, next) => {
    try {
      const { uid, user } = req.auth!;
      const candRef = adminDb.collection('candidates').doc(uid);
      const candSnap = await candRef.get();
      if (!candSnap.exists) throw Errors.notFound('Candidate profile not found');

      const existing = candSnap.data() as CandidateRecord;
      const body = req.body as z.infer<typeof studentProfileUpdateSchema>;
      const now = new Date().toISOString();

      const merged: CandidateRecord = {
        ...existing,
        personalInformation: {
          ...existing.personalInformation,
          ...body.personalInformation,
          registeredEmail: user.email,
        },
        addressInformation: {
          ...existing.addressInformation,
          ...body.addressInformation,
        },
        educationalInformation: {
          ...existing.educationalInformation,
          ...body.educationalInformation,
        },
        professionalInformation: {
          ...existing.professionalInformation,
          ...body.professionalInformation,
        },
        emergencyContact: {
          ...existing.emergencyContact,
          ...body.emergencyContact,
        },
        updatedAt: now,
      };

      const completion = calculateProfileCompletion(merged);

      const identityChanged =
        (body.personalInformation?.fullLegalName &&
          body.personalInformation.fullLegalName !== existing.personalInformation?.fullLegalName) ||
        (body.personalInformation?.dateOfBirth &&
          body.personalInformation.dateOfBirth !== existing.personalInformation?.dateOfBirth);

      await candRef.update({
        personalInformation: merged.personalInformation,
        addressInformation: merged.addressInformation,
        educationalInformation: merged.educationalInformation,
        professionalInformation: merged.professionalInformation,
        emergencyContact: merged.emergencyContact,
        profileCompletionPercentage: completion,
        ...(identityChanged ? { reverificationRequired: true } : {}),
        updatedAt: now,
      });

      if (identityChanged) {
        await recordAuditLog({
          eventType: 'REVERIFICATION_TRIGGERED',
          actorUid: uid,
          actorRole: 'STUDENT',
          targetUid: uid,
          action: 'Identity-related profile fields updated; re-verification flagged for HR',
          requestId: req.requestId,
        });
      }

      await recordAuditLog({
        eventType: 'PROFILE_UPDATED',
        actorUid: uid,
        actorRole: 'STUDENT',
        targetUid: uid,
        action: 'Updated candidate profile information',
        requestId: req.requestId,
      });

      const updatedSnap = await candRef.get();
      sendSuccess(res, sanitizeCandidateForStudent(updatedSnap.data() as CandidateRecord));
    } catch (err) {
      next(err);
    }
  }
);

// Student Dashboard (only accessible after full setup completion)
studentProfileRouter.get('/dashboard', requireSetupComplete, async (req, res, next) => {
  try {
    const { uid, user } = req.auth!;
    const [candSnap, notificationsSnap, activitySnap] = await Promise.all([
      adminDb.collection('candidates').doc(uid).get(),
      adminDb
        .collection('notifications')
        .where('recipientUid', '==', uid)
        .orderBy('createdAt', 'desc')
        .limit(10)
        .get(),
      adminDb
        .collection('auditLogs')
        .where('targetUid', '==', uid)
        .orderBy('timestamp', 'desc')
        .limit(10)
        .get(),
    ]);

    if (!candSnap.exists) throw Errors.notFound('Candidate profile not found');
    const candidate = sanitizeCandidateForStudent(candSnap.data() as CandidateRecord);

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

    const notifications = notificationsSnap.docs.map((d) => d.data());
    const recentActivity = activitySnap.docs.map((d) => d.data());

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
      notifications,
      recentActivity,
    });
  } catch (err) {
    next(err);
  }
});
