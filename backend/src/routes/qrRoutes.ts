import { Router } from 'express';
import type { DocumentVerificationTokenRecord } from '@workdesk/shared';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { adminDb } from '../config/firebase.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { recordAuditLog } from '../services/auditService.js';
import { revokeDocumentVerificationToken } from '../services/qrVerificationService.js';
import { Errors } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export const qrRouter = Router();

const verifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
});

// Public minimal verification endpoint (never exposes PII)
qrRouter.get('/verify/document/:token', verifyLimiter, async (req, res, next) => {
  try {
    const token = String(req.params.token);
    const snap = await adminDb.collection('documentVerificationTokens').doc(token).get();
    if (!snap.exists) {
      throw Errors.notFound('Document verification token not found or invalid.');
    }

    const rec = snap.data() as DocumentVerificationTokenRecord;
    sendSuccess(res, {
      issuingOrganization: rec.issuingOrganization,
      documentType: rec.documentType,
      documentTitle: rec.documentTitle,
      documentReference: rec.documentReference,
      version: rec.version,
      issueDate: rec.issuedAt,
      authenticityStatus: rec.status,
    });
  } catch (err) {
    next(err);
  }
});

const hashCheckSchema = z.object({
  sha256: z.string().trim().min(64).max(64),
});

qrRouter.post(
  '/verify/document/:token/check-hash',
  verifyLimiter,
  validateBody(hashCheckSchema),
  async (req, res, next) => {
    try {
      const token = String(req.params.token);
      const { sha256 } = req.body as z.infer<typeof hashCheckSchema>;
      const snap = await adminDb.collection('documentVerificationTokens').doc(token).get();
      if (!snap.exists) throw Errors.notFound('Verification token not found.');

      const rec = snap.data() as DocumentVerificationTokenRecord;
      const matches = rec.sha256.toLowerCase() === sha256.toLowerCase();
      sendSuccess(res, {
        matches,
        authenticityStatus: rec.status,
        documentReference: rec.documentReference,
      });
    } catch (err) {
      next(err);
    }
  }
);

const revokeSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

qrRouter.post(
  '/admin/qr-tokens/:token/revoke',
  authenticate,
  requireRole('ADMIN'),
  validateBody(revokeSchema),
  async (req, res, next) => {
    try {
      const token = String(req.params.token);
      const { reason } = req.body as z.infer<typeof revokeSchema>;
      await revokeDocumentVerificationToken(token, req.auth!.uid, reason);

      await recordAuditLog({
        eventType: 'QR_TOKEN_REVOKED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        action: `Revoked QR verification token`,
        requestId: req.requestId,
        metadata: { tokenPrefix: token.slice(0, 8), reason },
      });

      sendSuccess(res, { status: 'REVOKED' });
    } catch (err) {
      next(err);
    }
  }
);
