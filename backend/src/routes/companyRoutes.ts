import { Router } from 'express';
import { companySettingsUpdateSchema } from '@workdesk/shared';
import type { z } from 'zod';
import { adminDb } from '../config/firebase.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { recordAuditLog } from '../services/auditService.js';
import { getCompanySettings, invalidateCompanySettingsCache } from '../services/companySettingsService.js';
import { sendSuccess } from '../utils/response.js';

export const companyRouter = Router();

// Public settings for login pages & dynamic footer
companyRouter.get('/company/public-settings', async (_req, res, next) => {
  try {
    const settings = await getCompanySettings();
    sendSuccess(res, settings);
  } catch (err) {
    next(err);
  }
});

// Admin company settings
companyRouter.get(
  '/admin/company-settings',
  authenticate,
  requireRole('ADMIN'),
  async (_req, res, next) => {
    try {
      const settings = await getCompanySettings();
      sendSuccess(res, settings);
    } catch (err) {
      next(err);
    }
  }
);

companyRouter.patch(
  '/admin/company-settings',
  authenticate,
  requireRole('ADMIN'),
  validateBody(companySettingsUpdateSchema),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof companySettingsUpdateSchema>;
      const now = new Date().toISOString();

      await getCompanySettings(); // ensure doc exists
      await adminDb.collection('companySettings').doc('default').update({
        ...body,
        updatedAt: now,
        updatedBy: req.auth!.uid,
      });
      invalidateCompanySettingsCache();

      await recordAuditLog({
        eventType: 'COMPANY_SETTINGS_UPDATED',
        actorUid: req.auth!.uid,
        actorRole: 'ADMIN',
        action: 'Updated company settings and branding configuration',
        requestId: req.requestId,
      });

      const updated = await getCompanySettings();
      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  }
);
