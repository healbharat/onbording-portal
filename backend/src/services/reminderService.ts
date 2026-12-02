import crypto from 'node:crypto';
import {
  REMINDER_TYPES,
  type CandidateRecord,
  type ReminderJobRecord,
  type ReminderRuleRecord,
  type ReminderType,
  type UserRecord,
} from '@workdesk/shared';
import { adminDb } from '../config/firebase.js';
import { recordAuditLog } from './auditService.js';
import { sendTemplatedEmail } from './emailService.js';
import { createNotification } from './notificationService.js';

const RULE_DEFAULTS: Record<ReminderType, { title: string; description: string }> = {
  YET_TO_LOGIN: {
    title: 'Account Created — Yet to Login',
    description: 'Remind candidates who have not completed their first login.',
  },
  EMAIL_VERIFICATION_PENDING: {
    title: 'Email Verification Pending',
    description: 'Remind candidates who have not verified their email address.',
  },
  PASSWORD_CHANGE_PENDING: {
    title: 'Temporary Password Change Pending',
    description: 'Remind candidates who still have mustChangePassword = true.',
  },
  PROFILE_INCOMPLETE: {
    title: 'Profile Incomplete',
    description: 'Remind candidates who have not submitted their profile.',
  },
  OFFER_ACCEPTANCE_PENDING: {
    title: 'Offer Acceptance Pending (DP01)',
    description: 'Remind candidates with issued/viewed offers awaiting response.',
  },
  OFFER_EXPIRY_APPROACHING: {
    title: 'Offer Expiry Approaching',
    description: 'Remind candidates whose offer expiry date is within 48 hours.',
  },
  DOCUMENTS_NOT_UPLOADED: {
    title: 'Mandatory Documents Not Uploaded (DP04)',
    description: 'Remind candidates with pending DP04 document upload.',
  },
  DOCUMENT_REUPLOAD_REQUIRED: {
    title: 'Document Re-upload Required',
    description: 'Remind candidates whose documents require correction.',
  },
  DOCUMENT_VERIFICATION_PENDING_HR: {
    title: 'Document Verification Pending with HR (DP05)',
    description: 'Alert administrators about documents awaiting review.',
  },
  NDA_SIGNING_PENDING: {
    title: 'NDA Signing Pending (DP06)',
    description: 'Remind candidates with unsigned NDAs.',
  },
  AGREEMENT_SIGNING_PENDING: {
    title: 'Internship Agreement Signing Pending (DP07)',
    description: 'Remind candidates with unsigned Internship Agreements.',
  },
  FINAL_DECLARATION_PENDING: {
    title: 'Final Declaration Pending (DP09)',
    description: 'Remind candidates ready for DP09 final declaration.',
  },
  FINAL_HR_APPROVAL_PENDING: {
    title: 'Final HR Approval Pending (DP10)',
    description: 'Alert administrators when DP10 is ready for final approval.',
  },
  JOINING_DATE_APPROACHING: {
    title: 'Joining Date Approaching',
    description: 'Remind candidates whose internship start date is within 72 hours.',
  },
};

export async function ensureDefaultReminderRules(actorUid = 'SYSTEM'): Promise<ReminderRuleRecord[]> {
  const snap = await adminDb.collection('reminderRules').get();
  if (!snap.empty) {
    return snap.docs.map((d) => d.data() as ReminderRuleRecord);
  }

  const now = new Date().toISOString();
  const batch = adminDb.batch();
  const created: ReminderRuleRecord[] = [];
  for (const rt of REMINDER_TYPES) {
    const meta = RULE_DEFAULTS[rt];
    const rec: ReminderRuleRecord = {
      id: rt,
      reminderType: rt,
      title: meta.title,
      description: meta.description,
      active: true,
      delayHours: 24,
      frequencyHours: 48,
      maxReminders: 3,
      sendEmail: true,
      sendInApp: true,
      escalateToAdmin: false,
      updatedBy: actorUid,
      updatedAt: now,
    };
    batch.set(adminDb.collection('reminderRules').doc(rt), rec);
    created.push(rec);
  }
  await batch.commit();
  return created;
}

/**
 * Evaluates active reminder rules against live Firestore state,
 * preventing duplicates and automatically stopping for completed/withdrawn/declined candidates.
 */
export async function runReminderCycle(actorUid = 'SCHEDULER', requestId = 'scheduler'): Promise<{
  evaluatedRules: number;
  dispatchedCount: number;
  cancelledCount: number;
}> {
  const rules = await ensureDefaultReminderRules(actorUid);
  const [usersSnap, candsSnap, jobsSnap] = await Promise.all([
    adminDb.collection('users').where('role', '==', 'STUDENT').get(),
    adminDb.collection('candidates').get(),
    adminDb.collection('reminderJobs').get(),
  ]);

  const users = usersSnap.docs.map((d) => d.data() as UserRecord);
  const userMap = new Map(users.map((u) => [u.uid, u]));
  const candidates = candsSnap.docs.map((d) => d.data() as CandidateRecord);
  const existingJobs = jobsSnap.docs.map((d) => d.data() as ReminderJobRecord);

  let dispatchedCount = 0;
  const cancelledCount = 0;
  const now = new Date();
  const nowIso = now.toISOString();

  for (const rule of rules.filter((r) => r.active)) {
    for (const cand of candidates) {
      const user = userMap.get(cand.uid);
      if (!user || user.accountStatus !== 'ACTIVE') continue;

      // Never send reminders to completed, declined, or withdrawn candidates
      if (['COMPLETED', 'DECLINED', 'WITHDRAWN'].includes(cand.onboardingStatus)) {
        continue;
      }

      let eligible = false;
      if (rule.reminderType === 'YET_TO_LOGIN' && !user.firstLoginCompleted) eligible = true;
      if (rule.reminderType === 'EMAIL_VERIFICATION_PENDING' && !user.emailVerified) eligible = true;
      if (rule.reminderType === 'PASSWORD_CHANGE_PENDING' && user.emailVerified && user.mustChangePassword) eligible = true;
      if (rule.reminderType === 'PROFILE_INCOMPLETE' && !user.mustChangePassword && !user.profileCompleted) eligible = true;

      if (!eligible) continue;

      const sentForRule = existingJobs.filter(
        (j) => j.candidateUid === cand.uid && j.ruleId === rule.id && j.status === 'SENT'
      );
      if (sentForRule.length >= rule.maxReminders) continue;

      const lastSent = sentForRule.sort((a, b) => (a.sentAt! < b.sentAt! ? 1 : -1))[0];
      if (lastSent?.sentAt) {
        const elapsedHours = (now.getTime() - new Date(lastSent.sentAt).getTime()) / 3600000;
        if (elapsedHours < rule.frequencyHours) continue;
      } else {
        const sinceCreatedHours = (now.getTime() - new Date(user.createdAt).getTime()) / 3600000;
        if (sinceCreatedHours < rule.delayHours) continue;
      }

      const jobId = crypto.randomUUID();
      const job: ReminderJobRecord = {
        id: jobId,
        ruleId: rule.id,
        reminderType: rule.reminderType,
        candidateUid: cand.uid,
        status: 'SENT',
        attempts: 1,
        lastError: null,
        scheduledAt: nowIso,
        sentAt: nowIso,
      };

      if (rule.sendInApp) {
        await createNotification({
          recipientUid: cand.uid,
          type: 'GENERAL',
          title: `Reminder: ${rule.title}`,
          message: rule.description,
          actionUrl: '/student/dashboard',
        });
      }

      if (rule.sendEmail) {
        await sendTemplatedEmail({
          eventKey: 'PENDING_TASK_REMINDER',
          to: user.email,
          variables: {
            candidateName: cand.personalInformation?.fullLegalName || user.email,
            candidateId: cand.candidateId,
            taskName: rule.title,
          },
          candidateUid: cand.uid,
        });
      }

      await adminDb.collection('reminderJobs').doc(jobId).set(job);
      dispatchedCount += 1;
    }
  }

  if (dispatchedCount > 0) {
    await recordAuditLog({
      eventType: 'REMINDER_DISPATCHED',
      actorUid,
      actorRole: actorUid === 'SCHEDULER' ? 'SYSTEM' : 'ADMIN',
      action: `Dispatched ${dispatchedCount} automated reminder(s)`,
      requestId,
      metadata: { dispatchedCount, cancelledCount },
    });
  }

  return {
    evaluatedRules: rules.filter((r) => r.active).length,
    dispatchedCount,
    cancelledCount,
  };
}
