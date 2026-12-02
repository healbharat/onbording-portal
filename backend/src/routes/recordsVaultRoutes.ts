import crypto from 'node:crypto';
import { PassThrough } from 'node:stream';
import { Router } from 'express';
import {
  createExportJobSchema,
  formatCandidateDisplayName,
  type CandidateAgreementRecord,
  type CandidateDocumentRecord,
  type CandidateRecord,
  type ExportJobRecord,
  type OfferLetterData,
  type UserRecord,
} from '@workdesk/shared';
import * as archiverPkg from 'archiver';
import type { z } from 'zod';

interface ZipArchiveInstance {
  pipe(dest: NodeJS.WritableStream): void;
  append(source: Buffer | string, data: { name: string }): void;
  finalize(): Promise<void>;
  on(event: string, listener: (err: Error) => void): void;
}
const { ZipArchive } = archiverPkg as unknown as {
  ZipArchive: new (options?: { zlib?: { level?: number } }) => ZipArchiveInstance;
};
import { adminDb } from '../config/firebase.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { recordAuditLog } from '../services/auditService.js';
import { assertStorageConfigured, readPrivateFile, savePrivateFile } from '../services/storageService.js';
import { Errors } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export const recordsVaultRouter = Router();

// List candidates for Records Vault
recordsVaultRouter.get('/admin/records', authenticate, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const search = String(req.query.search || '').trim().toLowerCase();
    const departmentId = String(req.query.departmentId || '').trim();
    const batchId = String(req.query.batchId || '').trim();
    const onboardingStatus = String(req.query.onboardingStatus || '').trim();

    const [usersSnap, candsSnap] = await Promise.all([
      adminDb.collection('users').where('role', '==', 'STUDENT').get(),
      adminDb.collection('candidates').get(),
    ]);

    const userMap = new Map(usersSnap.docs.map((d) => [d.id, d.data() as UserRecord]));

    let rows = candsSnap.docs.map((d) => {
      const c = d.data() as CandidateRecord;
      const u = userMap.get(c.uid);
      return {
        uid: c.uid,
        candidateId: c.candidateId,
        displayName: formatCandidateDisplayName(c),
        email: u?.email || c.personalInformation?.registeredEmail || '',
        departmentId: c.departmentId,
        departmentName: c.administrativeInformation?.departmentName || '',
        batchId: c.batchId,
        batchName: c.administrativeInformation?.batchName || '',
        onboardingStatus: c.onboardingStatus,
        createdAt: c.createdAt,
      };
    });

    if (search) {
      rows = rows.filter(
        (r) =>
          r.candidateId.toLowerCase().includes(search) ||
          r.displayName.toLowerCase().includes(search) ||
          r.email.toLowerCase().includes(search)
      );
    }
    if (departmentId) rows = rows.filter((r) => r.departmentId === departmentId);
    if (batchId) rows = rows.filter((r) => r.batchId === batchId);
    if (onboardingStatus) rows = rows.filter((r) => r.onboardingStatus === onboardingStatus);

    sendSuccess(res, rows);
  } catch (err) {
    next(err);
  }
});

// List export jobs (must come before /:uid so "exports" is not treated as a uid)
recordsVaultRouter.get('/admin/records/exports', authenticate, requireRole('ADMIN'), async (_req, res, next) => {
  try {
    const snap = await adminDb
      .collection('exportJobs')
      .orderBy('createdAt', 'desc')
      .limit(50)
      .get();
    sendSuccess(res, snap.docs.map((d) => d.data()));
  } catch (err) {
    next(err);
  }
});

// Create streaming ZIP export job
recordsVaultRouter.post(
  '/admin/records/export',
  authenticate,
  requireRole('ADMIN'),
  validateBody(createExportJobSchema),
  async (req, res, next) => {
    try {
      assertStorageConfigured();
      const { candidateUids } = req.body as z.infer<typeof createExportJobSchema>;
      const jobId = crypto.randomUUID();
      const now = new Date().toISOString();
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

      const job: ExportJobRecord = {
        id: jobId,
        requestedByUid: req.auth!.uid,
        candidateUids,
        exportType: candidateUids.length === 1 ? 'SINGLE_CANDIDATE_ZIP' : 'BULK_ZIP',
        status: 'PROCESSING',
        progressPercentage: 10,
        storagePath: null,
        fileSizeBytes: null,
        sha256: null,
        expiresAt,
        createdAt: now,
        completedAt: null,
      };

      await adminDb.collection('exportJobs').doc(jobId).set(job);

      // Build ZIP stream via archiver v8 ZipArchive
      const archive = new ZipArchive({ zlib: { level: 6 } });
      const pass = new PassThrough();
      const chunks: Buffer[] = [];
      pass.on('data', (chunk: Buffer) => chunks.push(chunk));

      const finishPromise = new Promise<Buffer>((resolve, reject) => {
        pass.on('end', () => resolve(Buffer.concat(chunks)));
        pass.on('error', reject);
        archive.on('error', reject);
      });

      archive.pipe(pass);

      for (const uid of candidateUids) {
        const [candSnap, offersSnap, docsSnap, agrSnap] = await Promise.all([
          adminDb.collection('candidates').doc(uid).get(),
          adminDb.collection('offerLetters').where('candidateUid', '==', uid).get(),
          adminDb.collection('documents').where('candidateUid', '==', uid).get(),
          adminDb.collection('candidateAgreements').where('candidateUid', '==', uid).get(),
        ]);

        if (!candSnap.exists) continue;
        const cand = candSnap.data() as CandidateRecord;
        const folder = cand.candidateId;

        archive.append(JSON.stringify(cand, null, 2), {
          name: `${folder}/01-Candidate-Profile/profile.json`,
        });

        for (const d of offersSnap.docs) {
          const offer = d.data() as OfferLetterData;
          if (offer.storagePath) {
            try {
              const { buffer } = await readPrivateFile(offer.storagePath);
              archive.append(buffer, {
                name: `${folder}/02-Offer-Letters/${offer.offerReferenceNumber}-v${offer.currentVersion}.pdf`,
              });
            } catch {
              // skip missing file
            }
          }
        }

        for (const d of docsSnap.docs) {
          const doc = d.data() as CandidateDocumentRecord;
          if (doc.latestStoragePath) {
            try {
              const { buffer } = await readPrivateFile(doc.latestStoragePath);
              archive.append(buffer, {
                name: `${folder}/03-Uploaded-Documents/${doc.documentType}-${doc.latestFileName || 'file'}`,
              });
            } catch {
              // skip missing file
            }
          }
        }

        for (const d of agrSnap.docs) {
          const agr = d.data() as CandidateAgreementRecord;
          if (agr.signedPdfStoragePath) {
            try {
              const { buffer } = await readPrivateFile(agr.signedPdfStoragePath);
              archive.append(buffer, {
                name: `${folder}/06-Signed-Agreements/${agr.agreementReference}-signed.pdf`,
              });
            } catch {
              // skip missing file
            }
          }
        }
      }

      await archive.finalize();
      const zipBuffer = await finishPromise;
      const storagePath = `exports/${jobId}/workdesk-records-${jobId.slice(0, 8)}.zip`;
      const { sha256 } = await savePrivateFile(storagePath, zipBuffer, 'application/zip');

      const completedAt = new Date().toISOString();
      await adminDb.collection('exportJobs').doc(jobId).update({
        status: 'COMPLETED',
        progressPercentage: 100,
        storagePath,
        fileSizeBytes: zipBuffer.length,
        sha256,
        completedAt,
      });

      await recordAuditLog({
        eventType: 'RECORD_EXPORT_CREATED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        action: `Created ZIP export for ${candidateUids.length} candidate(s)`,
        requestId: req.requestId,
        metadata: { jobId, candidateUids, sha256, size: zipBuffer.length },
      });

      const finalSnap = await adminDb.collection('exportJobs').doc(jobId).get();
      sendSuccess(res, finalSnap.data(), 201);
    } catch (err) {
      next(err);
    }
  }
);

recordsVaultRouter.get('/admin/records/exports/:jobId/download', authenticate, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const jobId = String(req.params.jobId);
    const snap = await adminDb.collection('exportJobs').doc(jobId).get();
    if (!snap.exists) throw Errors.notFound('Export job not found');

    const job = snap.data() as ExportJobRecord;
    if (job.expiresAt < new Date().toISOString()) {
      await snap.ref.update({ status: 'EXPIRED' });
      throw Errors.badRequest('This export archive has expired.');
    }
    if (!job.storagePath) throw Errors.notFound('Export file not available');

    const { buffer } = await readPrivateFile(job.storagePath);

    await recordAuditLog({
      eventType: 'RECORD_EXPORT_DOWNLOADED',
      actorUid: req.auth!.uid,
      actorRole: 'ADMIN',
      action: `Downloaded records export archive ${jobId}`,
      requestId: req.requestId,
      metadata: { jobId },
    });

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="healbharat-records-${jobId.slice(0, 8)}.zip"`
    );
    res.send(buffer);
  } catch (err) {
    next(err);
  }
});

// Get 8-folder Digital Record for a single candidate
recordsVaultRouter.get('/admin/records/:uid', authenticate, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const uid = String(req.params.uid);
    const [
      candSnap,
      offersSnap,
      offerAccSnap,
      docsSnap,
      verifSnap,
      polAccSnap,
      termsAccSnap,
      agrSnap,
      sigSnap,
      declSnap,
      appSnap,
      exitSnap,
    ] = await Promise.all([
      adminDb.collection('candidates').doc(uid).get(),
      adminDb.collection('offerLetters').where('candidateUid', '==', uid).get(),
      adminDb.collection('offerAcceptances').where('candidateUid', '==', uid).get(),
      adminDb.collection('documents').where('candidateUid', '==', uid).get(),
      adminDb.collection('documentVerifications').where('candidateUid', '==', uid).get(),
      adminDb.collection('policyAcceptances').where('candidateUid', '==', uid).get(),
      adminDb.collection('termsAcceptances').where('candidateUid', '==', uid).get(),
      adminDb.collection('candidateAgreements').where('candidateUid', '==', uid).get(),
      adminDb.collection('signatures').where('candidateUid', '==', uid).get(),
      adminDb.collection('declarations').where('candidateUid', '==', uid).get(),
      adminDb.collection('onboardingApprovals').where('candidateUid', '==', uid).get(),
      adminDb.collection('exitRequests').where('candidateUid', '==', uid).get(),
    ]);

    if (!candSnap.exists) throw Errors.notFound('Candidate not found');

    sendSuccess(res, {
      folder01Profile: candSnap.data(),
      folder02Offers: {
        offers: offersSnap.docs.map((d) => d.data()),
        acceptances: offerAccSnap.docs.map((d) => d.data()),
      },
      folder03Documents: docsSnap.docs.map((d) => d.data()),
      folder04Verifications: verifSnap.docs.map((d) => d.data()),
      folder05Policies: [
        ...polAccSnap.docs.map((d) => d.data()),
        ...termsAccSnap.docs.map((d) => d.data()),
      ],
      folder06Agreements: {
        agreements: agrSnap.docs.map((d) => d.data()),
        signatures: sigSnap.docs.map((d) => d.data()),
      },
      folder07FinalOnboarding: {
        declarations: declSnap.docs.map((d) => d.data()),
        approvals: appSnap.docs.map((d) => d.data()),
      },
      folder08ExitClearance: exitSnap.docs.map((d) => d.data()),
    });
  } catch (err) {
    next(err);
  }
});
