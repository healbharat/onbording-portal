import { Router } from 'express';
import {
  calculateProfileCompletion,
  canTransitionOnboardingStatus,
  formatCandidateDisplayName,
  resolveAccountSetupStatus,
  studentProfileDraftSchema,
  studentProfileSubmitSchema,
  studentProfileUpdateSchema,
  type CandidateDocumentRecord,
  type CandidateRecord,
  type CandidateTaskItem,
  type OfferLetterData,
  type UserRecord,
  type WorkflowAssignmentRecord,
} from '@workdesk/shared';
import type { z } from 'zod';
import { adminDb } from '../config/firebase.js';
import { authenticate, requireRole, requireSetupComplete } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { recordAuditLog } from '../services/auditService.js';
import {
  createNotification,
  notifyAdmins,
  sendAdminEventEmailSafe,
  sendCandidateEventEmailSafe,
} from '../services/notificationService.js';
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
          'Your profile has been successfully completed. Our HR team will issue your offer letter and onboarding workflow shortly.',
        actionUrl: '/student/dashboard',
      });

      const candDisplayName = formatCandidateDisplayName({
        ...existing,
        ...updatedCandidate,
      } as CandidateRecord);

      await Promise.all([
        notifyAdmins({
          type: 'PROFILE_SUBMITTED',
          title: 'Candidate Profile Submitted',
          message: `${candDisplayName} (${existing.candidateId}) submitted their profile and is awaiting an Offer Letter.`,
          actionUrl: '/admin/offer-letters',
        }),
        sendCandidateEventEmailSafe({
          candidateUid: uid,
          eventKey: 'PROFILE_SUBMISSION_CONFIRMATION',
        }),
        sendAdminEventEmailSafe({
          eventKey: 'ADMIN_PROFILE_SUBMITTED',
          candidateUid: uid,
          subject: `Profile Submitted: ${candDisplayName} (${existing.candidateId})`,
          html: `<p>Candidate <strong>${candDisplayName}</strong> (${existing.candidateId}) has completed their profile and is awaiting an Offer Letter.</p>`,
          text: `Candidate ${candDisplayName} (${existing.candidateId}) has completed their profile and is awaiting an Offer Letter.`,
        }),
      ]);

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
    const [candSnap, notificationsSnap, activitySnap, assignSnap, offersSnap, docsSnap] =
      await Promise.all([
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
        adminDb
          .collection('workflowAssignments')
          .where('candidateUid', '==', uid)
          .where('status', '==', 'ACTIVE')
          .limit(1)
          .get(),
        adminDb.collection('offerLetters').where('candidateUid', '==', uid).get(),
        adminDb.collection('documents').where('candidateUid', '==', uid).get(),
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

    const activeAssignment = assignSnap.empty
      ? null
      : (assignSnap.docs[0]!.data() as WorkflowAssignmentRecord);

    let tasks: CandidateTaskItem[] = [];
    if (activeAssignment) {
      const tasksSnap = await adminDb
        .collection('candidateTasks')
        .where('assignmentId', '==', activeAssignment.id)
        .orderBy('order', 'asc')
        .get();
      tasks = tasksSnap.docs.map((d) => d.data() as CandidateTaskItem);
    }

    const docs = docsSnap.docs.map((d) => d.data() as CandidateDocumentRecord);
    const rejectedDoc = docs.find(
      (d) => d.status === 'REJECTED' || d.status === 'REUPLOAD_REQUIRED'
    );
    const offers = offersSnap.docs.map((d) => d.data() as OfferLetterData);
    const activeOffer = offers.find((o) => ['ISSUED', 'VIEWED', 'ACCEPTED'].includes(o.status));

    const STEP_ACTION_MAP: Record<
      string,
      { route: string | null; actionLabel: string | null; waitingMessage?: string }
    > = {
      DP01: { route: '/student/offer-letter', actionLabel: 'Review & Accept Offer Letter' },
      DP02: { route: '/student/onboarding', actionLabel: 'Review Company Guidelines' },
      DP03: { route: '/student/onboarding', actionLabel: 'Accept Terms & Conditions' },
      DP04: { route: '/student/documents', actionLabel: 'Upload Required Documents' },
      DP05: {
        route: null,
        actionLabel: null,
        waitingMessage:
          'Your uploaded documents are under HR verification. You will be notified as soon as verification finishes.',
      },
      DP06: { route: '/student/agreements', actionLabel: 'Review & Sign NDA' },
      DP07: { route: '/student/agreements', actionLabel: 'Review & Sign Internship Agreement' },
      DP08: { route: '/student/onboarding', actionLabel: 'Acknowledge Exit Policy' },
      DP09: { route: '/student/onboarding', actionLabel: 'Submit Final Candidate Declaration' },
      DP10: {
        route: null,
        actionLabel: null,
        waitingMessage:
          'All candidate steps are complete. Your onboarding is currently awaiting Final HR Approval.',
      },
    };

    let nextStep: {
      processCode: string | null;
      title: string;
      description: string;
      dueDate: string | null;
      actionLabel: string | null;
      actionUrl: string | null;
      waitingForAdmin: boolean;
      waitingReason: string | null;
      isCompleted: boolean;
      progressPercentage: number;
    };

    const progressPercentage =
      candidate.onboardingStatus === 'COMPLETED' ? 100 : (activeAssignment?.progressPercentage ?? 0);

    if (candidate.onboardingStatus === 'COMPLETED') {
      nextStep = {
        processCode: 'DP10',
        title: 'Onboarding Completed',
        description: 'Congratulations! HR has approved your onboarding.',
        dueDate: null,
        actionLabel: 'View Completion Record',
        actionUrl: '/student/onboarding',
        waitingForAdmin: false,
        waitingReason: null,
        isCompleted: true,
        progressPercentage: 100,
      };
    } else if (rejectedDoc) {
      nextStep = {
        processCode: 'DP04',
        title: `Action Required: Re-upload ${rejectedDoc.title}`,
        description:
          rejectedDoc.rejectionReason ||
          'HR requested a replacement for one of your uploaded documents.',
        dueDate: activeAssignment?.dueDate || null,
        actionLabel: 'Re-upload Document',
        actionUrl: '/student/documents',
        waitingForAdmin: false,
        waitingReason: null,
        isCompleted: false,
        progressPercentage,
      };
    } else if (!activeAssignment) {
      nextStep = {
        processCode: activeOffer ? 'DP01' : null,
        title: activeOffer ? 'Review Your Internship Offer Letter' : 'Awaiting Offer Letter',
        description: activeOffer
          ? `Your offer letter (${activeOffer.offerReferenceNumber}) is ready for review.`
          : 'Your profile is complete. HR will issue your official Offer Letter and activate your onboarding workflow shortly.',
        dueDate: activeOffer?.expiryDate || null,
        actionLabel: activeOffer ? 'Open Offer Letter' : null,
        actionUrl: activeOffer ? '/student/offer-letter' : null,
        waitingForAdmin: !activeOffer,
        waitingReason: activeOffer
          ? null
          : 'Waiting for HR administrator to issue your official Offer Letter.',
        isCompleted: false,
        progressPercentage,
      };
    } else {
      // Find first unlocked, non-completed task (never expose LOCKED tasks as actionable)
      const currentTask =
        tasks.find((t) =>
          ['ACTION_REQUIRED', 'IN_PROGRESS', 'NOT_STARTED', 'SUBMITTED', 'UNDER_REVIEW'].includes(
            t.status
          )
        ) || null;

      if (!currentTask) {
        nextStep = {
          processCode: null,
          title: 'Onboarding In Review',
          description: 'Your onboarding tasks are currently being processed by HR.',
          dueDate: activeAssignment.dueDate || null,
          actionLabel: 'View Onboarding Timeline',
          actionUrl: '/student/onboarding',
          waitingForAdmin: true,
          waitingReason: 'Waiting for HR administrator review.',
          isCompleted: false,
          progressPercentage,
        };
      } else {
        const meta = STEP_ACTION_MAP[currentTask.processCode] || {
          route: '/student/onboarding',
          actionLabel: `Open ${currentTask.processCode}`,
        };
        const waitingForAdmin = currentTask.responsibleParty === 'ADMIN' || !meta.route;
        nextStep = {
          processCode: currentTask.processCode,
          title: `${currentTask.processCode}: ${currentTask.title}`,
          description: currentTask.description,
          dueDate: currentTask.dueDate || activeAssignment.dueDate || null,
          actionLabel: waitingForAdmin ? null : meta.actionLabel,
          actionUrl: waitingForAdmin ? null : meta.route,
          waitingForAdmin,
          waitingReason: waitingForAdmin
            ? meta.waitingMessage ||
              'This stage is owned by your HR administrator. You will be notified once complete.'
            : null,
          isCompleted: false,
          progressPercentage,
        };
      }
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
      nextStep,
      progressPercentage,
    });
  } catch (err) {
    next(err);
  }
});
