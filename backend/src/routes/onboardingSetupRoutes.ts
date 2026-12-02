import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole, requireSetupComplete } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import {
  activateStandardOnboardingWorkflow,
  approveOnboardingSetupTemplate,
  getOrInitOnboardingSetup,
  migrateUnfinishedCandidatesOnboarding,
  ONBOARDING_SETUP_TEMPLATE_KEYS,
  saveOnboardingSetupTemplateDraft,
  type OnboardingSetupTemplateKey,
} from '../services/onboardingSetupService.js';
import { Errors } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export const onboardingSetupRouter = Router();

const draftTemplateSchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(500).optional(),
  content: z.string().trim().min(10).max(25000),
  clauses: z.array(z.string().trim().min(1).max(1000)).min(1),
});

function parseTemplateKey(raw: string): OnboardingSetupTemplateKey {
  const upper = raw.toUpperCase() as OnboardingSetupTemplateKey;
  if (!ONBOARDING_SETUP_TEMPLATE_KEYS.includes(upper)) {
    throw Errors.badRequest(`Invalid onboarding setup template key: ${raw}`);
  }
  return upper;
}

onboardingSetupRouter.get(
  '/admin/onboarding-setup',
  authenticate,
  requireRole('ADMIN'),
  async (_req, res, next) => {
    try {
      const setup = await getOrInitOnboardingSetup();
      sendSuccess(res, setup);
    } catch (err) {
      next(err);
    }
  }
);

onboardingSetupRouter.post(
  '/admin/onboarding-setup/templates/:key/draft',
  authenticate,
  requireRole('ADMIN'),
  validateBody(draftTemplateSchema),
  async (req, res, next) => {
    try {
      const key = parseTemplateKey(String(req.params.key));
      const body = req.body as z.infer<typeof draftTemplateSchema>;
      const setup = await saveOnboardingSetupTemplateDraft({
        key,
        title: body.title,
        description: body.description,
        content: body.content,
        clauses: body.clauses,
        actorUid: req.auth!.uid,
        requestId: req.requestId,
      });
      sendSuccess(res, setup);
    } catch (err) {
      next(err);
    }
  }
);

onboardingSetupRouter.post(
  '/admin/onboarding-setup/templates/:key/approve',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const key = parseTemplateKey(String(req.params.key));
      const setup = await approveOnboardingSetupTemplate({
        key,
        actorUid: req.auth!.uid,
        requestId: req.requestId,
      });
      sendSuccess(res, setup);
    } catch (err) {
      next(err);
    }
  }
);

onboardingSetupRouter.post(
  '/admin/onboarding-setup/activate',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const setup = await activateStandardOnboardingWorkflow({
        actorUid: req.auth!.uid,
        requestId: req.requestId,
      });
      sendSuccess(res, setup);
    } catch (err) {
      next(err);
    }
  }
);

onboardingSetupRouter.post(
  '/admin/onboarding-setup/migrate-unfinished',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const result = await migrateUnfinishedCandidatesOnboarding({
        actorUid: req.auth!.uid,
        requestId: req.requestId,
      });
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  }
);

// Student read-only access to approved DP09 declaration template
onboardingSetupRouter.get(
  '/student/onboarding-setup/declaration-template',
  authenticate,
  requireRole('STUDENT'),
  requireSetupComplete,
  async (_req, res, next) => {
    try {
      const setup = await getOrInitOnboardingSetup();
      const dp09 = setup.templates.DP09;
      if (!dp09 || dp09.status !== 'APPROVED') {
        sendSuccess(res, { approved: false, template: null });
        return;
      }
      sendSuccess(res, {
        approved: true,
        template: {
          title: dp09.title,
          content: dp09.content,
          clauses: dp09.clauses,
          version: dp09.version,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);
