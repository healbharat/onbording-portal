import crypto from 'node:crypto';
import { Router } from 'express';
import {
  createPrivacyRequestSchema,
  formatCandidateDisplayName,
  processPrivacyRequestSchema,
  sanitizeCsvCell,
  systemSettingsFullSchema,
  type AdminRolePermissionConfig,
  type CandidateAgreementRecord,
  type CandidateDocumentRecord,
  type CandidateRecord,
  type EmailDeliveryLogRecord,
  type ExitClearanceRecord,
  type OfferLetterData,
  type PolicyRecord,
  type PrivacyRequestRecord,
  type ReminderJobRecord,
  type SystemSettingsFullRecord,
  type UserRecord,
  type WorkflowAssignmentRecord,
  type WorkflowRecord,
} from '@workdesk/shared';
import type { z } from 'zod';
import {
  env,
  isEmailProviderConfigured,
  isMalwareScannerConfigured,
} from '../config/env.js';
import { adminAuth, adminDb, getFirebaseDiagnostics } from '../config/firebase.js';
import { authenticate, requireRole, requireSetupComplete } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { recordAuditLog } from '../services/auditService.js';
import { getCompanySettings } from '../services/companySettingsService.js';
import { deletePrivateFile, getStorageStatus } from '../services/storageService.js';
import { Errors } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export const reportsAndSystemRouter = Router();

// ============================================================================
// READINESS PROBE (Public minimal health/readiness without leaking secrets)
// ============================================================================

reportsAndSystemRouter.get('/ready', async (_req, res) => {
  try {
    await adminDb.collection('companySettings').limit(1).get();
    sendSuccess(res, { ready: true, storage: getStorageStatus(), timestamp: new Date().toISOString() });
  } catch (err) {
    const e = err as { code?: string | number; message?: string };
    const diag = typeof getFirebaseDiagnostics === 'function' ? getFirebaseDiagnostics() : undefined;
    console.error('[READY_CHECK_FAILED]', {
      code: e?.code ?? 'UNKNOWN',
      message: e?.message ?? 'Unknown Firestore error',
      diagnostics: diag,
    });
    res.status(503).json({ success: false, error: { code: 'NOT_READY', message: 'Database unavailable' } });
  }
});

reportsAndSystemRouter.get('/system/storage-status', (_req, res) => {
  sendSuccess(res, getStorageStatus());
});

// ============================================================================
// REPORTS & ANALYTICS (/api/v1/admin/reports)
// ============================================================================

reportsAndSystemRouter.get(
  '/admin/reports',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const departmentId = String(req.query.departmentId || '').trim();
      const batchId = String(req.query.batchId || '').trim();

      const [usersSnap, candsSnap, assignSnap, offersSnap, docsSnap, agrSnap, exitSnap] =
        await Promise.all([
          adminDb.collection('users').where('role', '==', 'STUDENT').get(),
          adminDb.collection('candidates').get(),
          adminDb.collection('workflowAssignments').get(),
          adminDb.collection('offerLetters').get(),
          adminDb.collection('documents').get(),
          adminDb.collection('candidateAgreements').get(),
          adminDb.collection('exitRequests').get(),
        ]);

      const users = usersSnap.docs.map((d) => d.data() as UserRecord);
      let candidates = candsSnap.docs.map((d) => d.data() as CandidateRecord);
      if (departmentId) candidates = candidates.filter((c) => c.departmentId === departmentId);
      if (batchId) candidates = candidates.filter((c) => c.batchId === batchId);

      const candUidSet = new Set(candidates.map((c) => c.uid));
      const filteredUsers = users.filter((u) => candUidSet.has(u.uid));
      const assignments = assignSnap.docs
        .map((d) => d.data() as WorkflowAssignmentRecord)
        .filter((a) => candUidSet.has(a.candidateUid));
      const offers = offersSnap.docs
        .map((d) => d.data() as OfferLetterData)
        .filter((o) => candUidSet.has(o.candidateUid));
      const docs = docsSnap.docs
        .map((d) => d.data() as CandidateDocumentRecord)
        .filter((d) => candUidSet.has(d.candidateUid));
      const agreements = agrSnap.docs
        .map((d) => d.data() as CandidateAgreementRecord)
        .filter((a) => candUidSet.has(a.candidateUid));
      const exits = exitSnap.docs
        .map((d) => d.data() as ExitClearanceRecord)
        .filter((e) => candUidSet.has(e.candidateUid));

      const completedAssigns = assignments.filter((a) => a.status === 'COMPLETED' && a.completedAt);
      const avgCompletionHours =
        completedAssigns.length > 0
          ? Math.round(
              completedAssigns.reduce(
                (acc, a) =>
                  acc +
                  (new Date(a.completedAt!).getTime() - new Date(a.assignedAt).getTime()) /
                    3600000,
                0
              ) / completedAssigns.length
            )
          : 0;

      const issuedOffers = offers.filter((o) => o.status !== 'DRAFT').length;
      const acceptedOffers = offers.filter((o) => o.status === 'ACCEPTED').length;
      const declinedOffers = offers.filter((o) => o.status === 'DECLINED').length;

      sendSuccess(res, {
        candidateReports: {
          totalRegistered: candidates.length,
          activeAccounts: filteredUsers.filter((u) => u.accountStatus === 'ACTIVE').length,
          disabledAccounts: filteredUsers.filter((u) => u.accountStatus === 'DISABLED').length,
          profileCompleted: candidates.filter((c) => c.profileStatus === 'COMPLETED').length,
        },
        onboardingReports: {
          totalAssignments: assignments.length,
          completed: assignments.filter((a) => a.status === 'COMPLETED').length,
          inProgress: assignments.filter((a) => a.status === 'ACTIVE').length,
          avgCompletionHours,
          offerAcceptanceRate:
            issuedOffers > 0 ? Math.round((acceptedOffers / issuedOffers) * 100) : 0,
          offerDeclineRate:
            issuedOffers > 0 ? Math.round((declinedOffers / issuedOffers) * 100) : 0,
        },
        documentReports: {
          totalUploaded: docs.length,
          pendingVerification: docs.filter((d) => d.status === 'UPLOADED' || d.status === 'UNDER_REVIEW').length,
          verified: docs.filter((d) => d.status === 'VERIFIED').length,
          rejected: docs.filter((d) => d.status === 'REJECTED').length,
          reuploadRequired: docs.filter((d) => d.status === 'REUPLOAD_REQUIRED').length,
        },
        agreementReports: {
          assigned: agreements.length,
          signed: agreements.filter((a) => a.status === 'SIGNED').length,
          pending: agreements.filter((a) => a.status === 'PENDING').length,
        },
        exitReports: {
          totalRequests: exits.length,
          closedClearances: exits.filter((e) => e.status === 'CLOSED').length,
          pendingHandovers: exits.filter((e) => e.status !== 'CLOSED').length,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// Formula-injection-safe CSV export
reportsAndSystemRouter.get(
  '/admin/reports/export-csv',
  authenticate,
  requireRole('ADMIN'),
  async (_req, res, next) => {
    try {
      const [usersSnap, candsSnap] = await Promise.all([
        adminDb.collection('users').where('role', '==', 'STUDENT').get(),
        adminDb.collection('candidates').get(),
      ]);
      const userMap = new Map(usersSnap.docs.map((d) => [d.id, d.data() as UserRecord]));

      const headers = [
        'Candidate ID',
        'Full Name',
        'Email',
        'Department',
        'Batch',
        'Account Status',
        'Profile %',
        'Onboarding Status',
        'Created At',
      ];
      const rows = candsSnap.docs.map((d) => {
        const c = d.data() as CandidateRecord;
        const u = userMap.get(c.uid);
        return [
          sanitizeCsvCell(c.candidateId),
          sanitizeCsvCell(formatCandidateDisplayName(c)),
          sanitizeCsvCell(u?.email || ''),
          sanitizeCsvCell(c.administrativeInformation?.departmentName || ''),
          sanitizeCsvCell(c.administrativeInformation?.batchName || ''),
          sanitizeCsvCell(u?.accountStatus || ''),
          sanitizeCsvCell(c.profileCompletionPercentage),
          sanitizeCsvCell(c.onboardingStatus),
          sanitizeCsvCell(c.createdAt),
        ].join(',');
      });

      const csv = [headers.join(','), ...rows].join('\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="workdesk-report-${new Date().toISOString().slice(0, 10)}.csv"`
      );
      res.send(csv);
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================================
// SYSTEM SETTINGS (/api/v1/admin/system-settings)
// ============================================================================

async function getFullSystemSettings(): Promise<SystemSettingsFullRecord> {
  const ref = adminDb.collection('systemSettings').doc('default');
  const snap = await ref.get();
  if (snap.exists && (snap.data() as SystemSettingsFullRecord).defaultTimezone) {
    return snap.data() as SystemSettingsFullRecord;
  }

  const initial: SystemSettingsFullRecord = {
    id: 'default',
    defaultTimezone: 'Asia/Kolkata',
    dateFormat: 'DD-MMM-YYYY',
    defaultOnboardingDeadlineDays: 14,
    defaultOfferExpiryDays: 7,
    maxUploadSizeMb: 5,
    allowedDocumentTypes: ['application/pdf', 'image/jpeg', 'image/png'],
    tempPasswordExpiryHours: env.tempPasswordExpiryHours,
    requireMfaForAdminsInProd: env.requireMfaForAdminsInProd,
    downloadUrlExpiryMinutes: 15,
    activeEmailProvider: (env.emailProvider || 'NONE') as SystemSettingsFullRecord['activeEmailProvider'],
    emailSenderName: env.emailFromName,
    emailSenderAddress: env.emailFrom,
    emailReplyTo: env.emailFrom,
    candidateRecordRetentionDays: 1095,
    rejectedDocumentRetentionDays: 90,
    archivedAccountRetentionDays: 730,
    exportExpiryHours: 24,
    auditLogRetentionDays: 1825,
    supportAttachmentRetentionDays: 365,
    backupRetentionDays: 90,
    updatedBy: 'SYSTEM',
    updatedAt: new Date().toISOString(),
  };
  await ref.set(initial, { merge: true });
  return initial;
}

reportsAndSystemRouter.get(
  '/admin/system-settings',
  authenticate,
  requireRole('ADMIN'),
  async (_req, res, next) => {
    try {
      const settings = await getFullSystemSettings();
      sendSuccess(res, settings);
    } catch (err) {
      next(err);
    }
  }
);

reportsAndSystemRouter.patch(
  '/admin/system-settings',
  authenticate,
  requireRole('ADMIN'),
  validateBody(systemSettingsFullSchema.partial()),
  async (req, res, next) => {
    try {
      await getFullSystemSettings();
      const now = new Date().toISOString();
      await adminDb.collection('systemSettings').doc('default').update({
        ...(req.body as Partial<SystemSettingsFullRecord>),
        updatedBy: req.auth!.uid,
        updatedAt: now,
      });

      await recordAuditLog({
        eventType: 'SYSTEM_SETTINGS_UPDATED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        action: 'Updated platform system & retention settings',
        requestId: req.requestId,
      });

      const updated = await getFullSystemSettings();
      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================================
// PRIVACY & DATA REQUESTS (/api/v1/student/privacy-requests & /admin/privacy-requests)
// ============================================================================

reportsAndSystemRouter.get(
  '/student/privacy-requests',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  async (req, res, next) => {
    try {
      const snap = await adminDb
        .collection('privacyRequests')
        .where('candidateUid', '==', req.auth!.uid)
        .get();
      sendSuccess(res, snap.docs.map((d) => d.data()));
    } catch (err) {
      next(err);
    }
  }
);

reportsAndSystemRouter.post(
  '/student/privacy-requests',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  validateBody(createPrivacyRequestSchema),
  async (req, res, next) => {
    try {
      const uid = req.auth!.uid;
      const body = req.body as z.infer<typeof createPrivacyRequestSchema>;
      const candSnap = await adminDb.collection('candidates').doc(uid).get();
      const candidate = candSnap.data() as CandidateRecord;

      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      const record: PrivacyRequestRecord = {
        id,
        candidateUid: uid,
        candidateId: candidate.candidateId,
        requestType: body.requestType,
        details: body.details,
        status: 'REQUESTED',
        legalHold: false,
        retentionNotes: '',
        reviewedByUid: null,
        adminRemarks: '',
        createdAt: now,
        updatedAt: now,
        completedAt: null,
      };

      await adminDb.collection('privacyRequests').doc(id).set(record);

      await recordAuditLog({
        eventType: 'PRIVACY_REQUEST_CREATED',
        actorUid: uid,
        actorRole: 'STUDENT',
        targetUid: uid,
        action: `Submitted privacy request (${body.requestType})`,
        requestId: req.requestId,
      });

      sendSuccess(res, record, 201);
    } catch (err) {
      next(err);
    }
  }
);

reportsAndSystemRouter.get(
  '/admin/privacy-requests',
  authenticate,
  requireRole('ADMIN'),
  async (_req, res, next) => {
    try {
      const snap = await adminDb
        .collection('privacyRequests')
        .orderBy('createdAt', 'desc')
        .get();
      sendSuccess(res, snap.docs.map((d) => d.data()));
    } catch (err) {
      next(err);
    }
  }
);

reportsAndSystemRouter.patch(
  '/admin/privacy-requests/:id',
  authenticate,
  requireRole('ADMIN'),
  validateBody(processPrivacyRequestSchema),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const body = req.body as z.infer<typeof processPrivacyRequestSchema>;
      const ref = adminDb.collection('privacyRequests').doc(id);
      const snap = await ref.get();
      if (!snap.exists) throw Errors.notFound('Privacy request not found');

      const existing = snap.data() as PrivacyRequestRecord;
      if (existing.legalHold && body.status === 'COMPLETED' && existing.requestType === 'DATA_DELETION') {
        throw Errors.conflict('Cannot delete records while an active Legal Hold is set.');
      }

      const now = new Date().toISOString();
      if (
        body.status === 'COMPLETED' &&
        (existing.requestType === 'DATA_DELETION' || existing.requestType === 'ACCOUNT_CLOSURE')
      ) {
        if (!body.confirmDeletion) {
          throw Errors.badRequest('Explicit administrative confirmation (confirmDeletion=true) is required.');
        }

        // Delete uploaded documents from storage and anonymize candidate PII
        const docsSnap = await adminDb
          .collection('documents')
          .where('candidateUid', '==', existing.candidateUid)
          .get();
        for (const d of docsSnap.docs) {
          const doc = d.data() as CandidateDocumentRecord;
          if (doc.latestStoragePath) {
            await deletePrivateFile(doc.latestStoragePath).catch(() => null);
          }
          await d.ref.update({
            latestStoragePath: null,
            latestFileName: '[DELETED_PER_PRIVACY_REQUEST]',
            status: 'SUPERSEDED',
          });
        }

        await adminDb.collection('candidates').doc(existing.candidateUid).update({
          'personalInformation.firstName': 'Anonymized',
          'personalInformation.lastName': 'Candidate',
          'personalInformation.fullLegalName': 'Anonymized Candidate',
          'personalInformation.mobileNumber': '',
          'personalInformation.dateOfBirth': '',
          addressInformation: {},
          updatedAt: now,
        });

        await adminAuth.updateUser(existing.candidateUid, { disabled: true }).catch(() => null);
        await adminDb.collection('users').doc(existing.candidateUid).update({
          accountStatus: 'ARCHIVED',
          updatedAt: now,
        });

        await recordAuditLog({
          eventType: 'DATA_ANONYMIZED',
          actorUid: req.auth!.uid,
          actorRole: 'ADMIN',
          targetUid: existing.candidateUid,
          action: 'Executed privacy data deletion & anonymization workflow',
          requestId: req.requestId,
        });
      }

      await ref.update({
        status: body.status,
        legalHold: body.legalHold ?? existing.legalHold,
        retentionNotes: body.retentionNotes ?? existing.retentionNotes,
        adminRemarks: body.adminRemarks ?? existing.adminRemarks,
        reviewedByUid: req.auth!.uid,
        completedAt: body.status === 'COMPLETED' ? now : existing.completedAt,
        updatedAt: now,
      });

      await recordAuditLog({
        eventType: 'PRIVACY_REQUEST_PROCESSED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        targetUid: existing.candidateUid,
        action: `Processed privacy request (${body.status})`,
        requestId: req.requestId,
      });

      const updated = await ref.get();
      sendSuccess(res, updated.data());
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================================
// ROLES & PERMISSIONS (/api/v1/admin/roles-permissions)
// ============================================================================

const DEFAULT_SUB_ROLES: AdminRolePermissionConfig[] = [
  {
    id: 'SUPER_ADMIN',
    roleKey: 'SUPER_ADMIN',
    displayName: 'Super Administrator',
    description: 'Full access to all WorkDesk modules, system settings, and security controls.',
    permissions: ['*'],
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'HR_MANAGER',
    roleKey: 'HR_MANAGER',
    displayName: 'HR Manager',
    description: 'Manage candidates, workflows, offer letters, document verification, and final approvals.',
    permissions: ['candidates:manage', 'workflows:manage', 'offers:manage', 'documents:verify', 'onboarding:approve'],
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'DOCUMENT_REVIEWER',
    roleKey: 'DOCUMENT_REVIEWER',
    displayName: 'Document Reviewer',
    description: 'Review and verify uploaded candidate documents (DP05).',
    permissions: ['documents:verify', 'candidates:read'],
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'COMPLIANCE_AUDITOR',
    roleKey: 'COMPLIANCE_AUDITOR',
    displayName: 'Compliance Auditor',
    description: 'Read-only access to audit logs, reports, and digital records vault.',
    permissions: ['audit:read', 'reports:read', 'records:read'],
    updatedAt: new Date().toISOString(),
  },
];

reportsAndSystemRouter.get(
  '/admin/roles-permissions',
  authenticate,
  requireRole('ADMIN'),
  async (_req, res, next) => {
    try {
      const snap = await adminDb.collection('rolesPermissions').get();
      if (snap.empty) {
        const batch = adminDb.batch();
        for (const r of DEFAULT_SUB_ROLES) {
          batch.set(adminDb.collection('rolesPermissions').doc(r.id), r);
        }
        await batch.commit();
        sendSuccess(res, DEFAULT_SUB_ROLES);
        return;
      }
      sendSuccess(res, snap.docs.map((d) => d.data()));
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================================
// SYSTEM HEALTH & PRODUCTION READINESS (/api/v1/admin/system-health & /readiness)
// ============================================================================

reportsAndSystemRouter.get(
  '/admin/system-health',
  authenticate,
  requireRole('ADMIN'),
  async (_req, res, next) => {
    try {
      let firestoreOk = false;
      try {
        await adminDb.collection('companySettings').limit(1).get();
        firestoreOk = true;
      } catch {
        firestoreOk = false;
      }

      const [emailLogsSnap, reminderJobsSnap] = await Promise.all([
        adminDb.collection('emailLogs').get(),
        adminDb.collection('reminderJobs').get(),
      ]);

      const emailLogs = emailLogsSnap.docs.map((d) => d.data() as EmailDeliveryLogRecord);
      const reminderJobs = reminderJobsSnap.docs.map((d) => d.data() as ReminderJobRecord);

      sendSuccess(res, {
        status: firestoreOk ? 'HEALTHY' : 'DEGRADED',
        environment: env.nodeEnv,
        timestamp: new Date().toISOString(),
        services: {
          firestore: firestoreOk ? 'CONNECTED' : 'ERROR',
          emailProvider: isEmailProviderConfigured() ? `CONFIGURED (${env.emailProvider})` : 'NOT_CONFIGURED',
          malwareScanner: isMalwareScannerConfigured() ? 'CONFIGURED' : 'NOT_CONFIGURED',
          schedulerSecret: env.schedulerSecret ? 'CONFIGURED' : 'NOT_CONFIGURED',
        },
        queues: {
          pendingEmails: emailLogs.filter((e) => e.status === 'QUEUED').length,
          failedEmails: emailLogs.filter((e) => e.status === 'FAILED').length,
          failedReminders: reminderJobs.filter((j) => j.status === 'FAILED').length,
          totalRemindersSent: reminderJobs.filter((j) => j.status === 'SENT').length,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

reportsAndSystemRouter.get(
  '/admin/readiness',
  authenticate,
  requireRole('ADMIN'),
  async (_req, res, next) => {
    try {
      const [company, wfSnap, polSnap, agrSnap] = await Promise.all([
        getCompanySettings(),
        adminDb.collection('workflows').where('status', '==', 'PUBLISHED').get(),
        adminDb.collection('policies').where('status', '==', 'PUBLISHED').get(),
        adminDb.collection('agreementTemplates').where('status', '==', 'PUBLISHED').get(),
      ]);

      const workflows = wfSnap.docs.map((d) => d.data() as WorkflowRecord);
      const policies = polSnap.docs.map((d) => d.data() as PolicyRecord);

      const checks = [
        {
          key: 'firebase_project',
          label: 'Firebase Project Configured',
          status: env.firebaseProjectId ? 'VERIFIED' : 'NOT_CONFIGURED',
        },
        {
          key: 'admin_mfa',
          label: 'Administrator MFA Enforcement in Production',
          status: env.requireMfaForAdminsInProd ? 'CONFIGURED_NOT_TESTED' : 'NOT_CONFIGURED',
        },
        {
          key: 'company_info',
          label: 'Company Information Verified',
          status: company.companyLegalName ? 'VERIFIED' : 'NOT_CONFIGURED',
        },
        {
          key: 'company_logo',
          label: 'Company Logo Configured',
          status: company.logoUrl ? 'VERIFIED' : 'NOT_CONFIGURED',
        },
        {
          key: 'default_workflow',
          label: 'Default DP01–DP10 Workflow Published',
          status: workflows.length > 0 ? 'VERIFIED' : 'NOT_CONFIGURED',
        },
        {
          key: 'mandatory_policies',
          label: 'Mandatory Company Policies & Terms Published',
          status: policies.length >= 2 ? 'VERIFIED' : 'NOT_CONFIGURED',
        },
        {
          key: 'agreement_templates',
          label: 'NDA & Internship Agreement Templates Published',
          status: agrSnap.size >= 2 ? 'VERIFIED' : 'NOT_CONFIGURED',
        },
        {
          key: 'email_provider',
          label: 'Transactional Email Provider Configured',
          status: isEmailProviderConfigured() ? 'CONFIGURED_NOT_TESTED' : 'NOT_CONFIGURED',
        },
        {
          key: 'malware_scanner',
          label: 'Production Malware Scanner Configured',
          status: env.malwareScannerUrl ? 'CONFIGURED_NOT_TESTED' : 'NOT_CONFIGURED',
        },
        {
          key: 'scheduler_auth',
          label: 'Cloud Scheduler Authentication Configured',
          status: env.schedulerSecret ? 'CONFIGURED_NOT_TESTED' : 'NOT_CONFIGURED',
        },
        {
          key: 'backup_policy',
          label: 'Firestore & Storage Managed Backup Schedule',
          status: 'MANUAL_REVIEW_REQUIRED',
        },
      ];

      sendSuccess(res, { checks, generatedAt: new Date().toISOString() });
    } catch (err) {
      next(err);
    }
  }
);
