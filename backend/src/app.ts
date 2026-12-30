import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler } from './middleware/errorHandler.js';
import { requestContextMiddleware } from './middleware/requestContext.js';
import { adminCandidateRouter } from './routes/adminCandidateRoutes.js';
import { agreementRouter } from './routes/agreementRoutes.js';
import { authRouter } from './routes/authRoutes.js';
import { batchRouter } from './routes/batchRoutes.js';
import { companyRouter } from './routes/companyRoutes.js';
import { dashboardAndAuditRouter } from './routes/dashboardAndAuditRoutes.js';
import { departmentRouter } from './routes/departmentRoutes.js';
import { documentRouter } from './routes/documentRoutes.js';
import { emailAndReminderRouter } from './routes/emailAndReminderRoutes.js';
import { exitManagementRouter } from './routes/exitManagementRoutes.js';
import { hrStaffRouter } from './routes/hrStaffRoutes.js';
import { interviewRouter } from './routes/interviewRoutes.js';
import { offerRouter } from './routes/offerRoutes.js';
import { onboardingSetupRouter } from './routes/onboardingSetupRoutes.js';
import { policyRouter } from './routes/policyAndTermsRoutes.js';
import { qrRouter } from './routes/qrRoutes.js';
import { recordsVaultRouter } from './routes/recordsVaultRoutes.js';
import { reportsAndSystemRouter } from './routes/reportsAndSystemRoutes.js';
import { studentProfileRouter } from './routes/studentProfileRoutes.js';
import { supportTicketRouter } from './routes/supportTicketRoutes.js';
import { workflowRouter } from './routes/workflowRoutes.js';
import { Errors } from './utils/errors.js';
import { sendSuccess } from './utils/response.js';

export function createApp() {
  const app = express();

  // Trust Render / Cloudflare reverse proxy so req.ip and express-rate-limit work accurately
  app.set('trust proxy', 1);

  app.use(requestContextMiddleware);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(
    cors({
      origin: env.corsOrigin,
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: env.nodeEnv === 'test' ? 5000 : 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many requests, please try again later.',
      },
    },
  });

  app.use('/api/v1', apiLimiter);

  app.get('/api/v1/health', (_req, res) => {
    sendSuccess(res, {
      status: 'ok',
      service: 'heal-bharat-workdesk-api',
      version: 'v1',
      gitCommit: process.env.RENDER_GIT_COMMIT || process.env.GIT_COMMIT || null,
      pdfTemplateVersion: 'v3-adaptive-a4',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/admin/candidates', adminCandidateRouter);
  app.use('/api/v1/admin/departments', departmentRouter);
  app.use('/api/v1/admin/batches', batchRouter);
  app.use('/api/v1/student', studentProfileRouter);
  app.use('/api/v1', workflowRouter);
  app.use('/api/v1', offerRouter);
  app.use('/api/v1', onboardingSetupRouter);
  app.use('/api/v1', policyRouter);
  app.use('/api/v1', documentRouter);
  app.use('/api/v1', agreementRouter);
  app.use('/api/v1', qrRouter);
  app.use('/api/v1', recordsVaultRouter);
  app.use('/api/v1', emailAndReminderRouter);
  app.use('/api/v1', exitManagementRouter);
  app.use('/api/v1', hrStaffRouter);
  app.use('/api/v1', interviewRouter);
  app.use('/api/v1', supportTicketRouter);
  app.use('/api/v1', reportsAndSystemRouter);
  app.use('/api/v1', companyRouter);
  app.use('/api/v1', dashboardAndAuditRouter);

  app.use((_req, _res, next) => {
    next(Errors.notFound('API endpoint not found'));
  });

  app.use(errorHandler);

  return app;
}
