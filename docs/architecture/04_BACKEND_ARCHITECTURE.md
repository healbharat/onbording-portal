# 04 — Backend Architecture

`VERIFIED IN SOURCE` across `backend/src/server.ts`, `backend/src/app.ts`, `backend/src/config/`, `backend/src/middleware/`, `backend/src/routes/`, and `backend/src/services/`.

---

## 1. Entrypoint & Express Middleware Chain

- **Entrypoint (`backend/src/server.ts:1-10`)**: Calls `createApp()` and binds `env.port` (default `5000`). Note: `backend/src/index.ts` does not exist.
- **Middleware Order (`backend/src/app.ts:33-105`)**:
  1. `app.set('trust proxy', 1)` (`L34`) — preserves client IP behind Render/Cloudflare for rate limiting.
  2. `requestContextMiddleware` (`middleware/requestContext.ts:1-20`, `app.ts:36`) — extracts `x-request-id` (max 64 chars) or generates `crypto.randomUUID()`, attaches `req.requestId` and sets response header `x-request-id`.
  3. `helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } })` (`app.ts:37-41`).
  4. `cors({ origin: env.corsOrigin, credentials: true, methods: ['GET','POST','PATCH','PUT','DELETE','OPTIONS'], allowedHeaders: ['Content-Type','Authorization','X-Request-Id'] })` (`app.ts:42-49`).
  5. `express.json({ limit: '1mb' })` & `express.urlencoded({ extended: false, limit: '1mb' })` (`app.ts:50-51`).
  6. Global Rate Limiter on `/api/v1` (`app.ts:53-67`): `express-rate-limit` — 15-minute window, max `300` requests in non-test (`5000` in test), returns `429 RATE_LIMITED`.
  7. Route-scoped Auth & Validation:
     - `authenticate` (`middleware/auth.ts:23-75`): Verifies Firebase ID token with revocation check (`verifyIdToken(token, true)`), loads `users/{uid}`, checks `accountStatus === 'ACTIVE'`, and enforces MFA for `ADMIN` in production when `REQUIRE_MFA_FOR_ADMINS_IN_PROD=true` (`403 MFA_REQUIRED`).
     - `requireRole(...roles)` (`middleware/auth.ts:77-91`): Checks `req.auth.role`.
     - `requireSetupComplete` (`middleware/auth.ts:93-116`): For `STUDENT`, requires `emailVerified && !mustChangePassword && profileCompleted` (`403 SETUP_INCOMPLETE`).
     - `validateBody(schema)` / `validateQuery(schema)` (`middleware/validate.ts:1-26`): Zod parsing.
     - Route-scoped `multer.memoryStorage()` uploaders: 50 KB (`documentRoutes.ts:44-47`), 5 MB (`supportTicketRoutes.ts:35`), 10 MB (`offerRoutes.ts:42`).
  8. 404 Handler (`app.ts:98-102`) & Global `errorHandler` (`middleware/errorHandler.ts:1-88`): Maps `AppError`, `MulterError`, `ZodError`, and Firebase Auth token errors (`SESSION_REVOKED`, `TOKEN_EXPIRED`, `EMAIL_ALREADY_EXISTS`) to `{ success: false, error: { code, message, details }, meta: { requestId } }`.

---

## 2. Backend Layered Architecture Diagram

```mermaid
flowchart TB
  Req["Incoming HTTPS Request (/api/v1/*)"] --> Proxy["Trust Proxy + RequestId + Helmet + CORS + JSON(1MB) + RateLimit(300/15m)"]
  Proxy --> AuthMW["Auth & RBAC Layer\nauthenticate() -> requireRole() -> requireSetupComplete()"]
  AuthMW --> ValMW["Validation & Upload Layer\nvalidateBody / validateQuery (Zod) + Multer (Memory)"]

  ValMW --> Routes["17 Express Route Modules\n(auth, adminCandidate, department, batch, studentProfile,\ncompany, dashboardAndAudit, onboardingSetup, policyAndTerms,\noffer, document, agreement, workflow, exitManagement,\nsupportTicket, qr, recordsVault, emailAndReminder, reportsAndSystem)"]

  Routes --> Services["11 Business Service Modules\nworkflowEngine, onboardingSetup, pdfService, storageService,\nemailService, notificationService, auditService, candidateIdService,\ncompanySettingsService, qrVerificationService, reminderService"]

  Services --> Shared["@workdesk/shared\n(Types, Zod Schemas, DP01-DP10 Rules, Sanitization)"]
  Services --> Clients["External Provider Clients\nfirebase-admin (Auth + Firestore) | Supabase Storage REST | Nodemailer / HTTPS Email"]
```

---

## 3. Route Domains & Service Mapping

| Domain | Route File | Mount / Prefix | Primary Services Used | Primary Firestore Collections |
|---|---|---|---|---|
| Health | `app.ts` | `/api/v1/health` | None | None |
| Auth & Session | `authRoutes.ts` | `/api/v1/auth/*` | `auditService`, `shared/utils` | `users`, `candidates`, `auditLogs`, `notifications` |
| Admin Candidates | `adminCandidateRoutes.ts` | `/api/v1/admin/candidates/*` | `candidateIdService`, `emailService`, `notificationService`, `auditService` | `users`, `candidates`, `candidateCounters`, `accountInvitations`, `departments`, `batches`, `auditLogs`, `emailLogs` |
| Departments & Batches | `departmentRoutes.ts`, `batchRoutes.ts` | `/api/v1/admin/departments/*`, `/batches/*` | `notificationService`, `auditService` | `departments`, `batches`, `candidates`, `notifications`, `auditLogs` |
| Student Profile & Dash | `studentProfileRoutes.ts` | `/api/v1/student/profile*`, `/dashboard` | `notificationService`, `emailService`, `auditService` | `candidates`, `users`, `workflowAssignments`, `candidateTasks`, `offerLetters`, `documents`, `notifications` |
| Company Settings | `companyRoutes.ts` | `/api/v1/company/*`, `/admin/company-settings` | `companySettingsService`, `auditService` | `companySettings`, `auditLogs` |
| Dashboards & Notifs | `dashboardAndAuditRoutes.ts` | `/api/v1/admin/dashboard`, `/audit-logs`, `/*/notifications*` | `shared` | `users`, `candidates`, `auditLogs`, `notifications`, `offerLetters`, `documents`, `workflowAssignments`, `candidateTasks` |
| Onboarding Setup | `onboardingSetupRoutes.ts` | `/api/v1/admin/onboarding-setup/*`, `/student/.../declaration-template` | `onboardingSetupService`, `workflowEngineService`, `emailService` | `onboardingSetup`, `policies`, `agreementTemplates`, `documentRequirements`, `workflows`, `workflowVersions`, `workflowAssignments`, `candidateTasks`, `candidateAgreements` |
| Policies & Terms | `policyAndTermsRoutes.ts` | `/api/v1/admin/policies*`, `/student/policies*` | `workflowEngineService`, `pdfService` (`computeSha256`), `auditService` | `policies`, `policyVersions`, `policyAcceptances`, `termsAcceptances`, `candidateTasks`, `workflowAssignments` |
| Offer Letters | `offerRoutes.ts` | `/api/v1/admin/offer-letters*`, `/student/offer-letter*` | `pdfService`, `storageService`, `onboardingSetupService`, `workflowEngineService`, `emailService`, `notificationService` | `offerLetters`, `offerLocks`, `offerVersions`, `offerAcceptances`, `candidates`, `users`, `companySettings` |
| Documents (DP04/05) | `documentRoutes.ts` | `/api/v1/admin/document*`, `/student/documents*` | `storageService`, `workflowEngineService`, `emailService`, `notificationService`, `auditService` | `documentRequirements`, `documents`, `documentVersions`, `documentVerifications`, `candidateTasks` |
| Agreements (DP06/07) | `agreementRoutes.ts` | `/api/v1/admin/agreements*`, `/student/agreements*` | `workflowEngineService`, `pdfService`, `storageService`, `emailService`, `notificationService` | `agreementTemplates`, `candidateAgreements`, `signatures`, `candidateTasks` |
| Workflows & DP08–10 | `workflowRoutes.ts` | `/api/v1/admin/workflows*`, `/admin/onboarding*`, `/student/onboarding*`, `/student/records`, `/student/withdrawal` | `workflowEngineService`, `pdfService`, `storageService`, `emailService`, `notificationService`, `auditService` | `workflows`, `workflowVersions`, `workflowAssignments`, `candidateTasks`, `declarations`, `onboardingApprovals`, `exitRequests` |
| Exit Management | `exitManagementRoutes.ts` | `/api/v1/student/exit-request*`, `/admin/exit-management*` | `pdfService`, `storageService`, `emailService`, `notificationService`, `auditService` | `exitRequests`, `candidates`, `workflowAssignments`, `auditLogs` |
| Support Tickets | `supportTicketRoutes.ts` | `/api/v1/student/support*`, `/admin/support-tickets*` | `storageService`, `notificationService`, `emailService`, `auditService` | `supportTickets`, `ticketCounters`, `ticketMessages`, `auditLogs` |
| QR Verification | `qrRoutes.ts` | `/api/v1/verify/document/*`, `/admin/qr-tokens/*` | `qrVerificationService`, `auditService` | `documentVerificationTokens`, `auditLogs` |
| Records Vault | `recordsVaultRoutes.ts` | `/api/v1/admin/records*` | `storageService`, `auditService` | `exportJobs`, `candidates`, `offerLetters`, `documents`, `candidateAgreements`, `declarations`, `onboardingApprovals`, `exitRequests` |
| Email & Reminders | `emailAndReminderRoutes.ts` | `/api/v1/admin/email-*`, `/reminders/*`, `/webhooks/email-delivery`, `/internal/scheduler/run-reminders` | `emailService`, `reminderService`, `auditService` | `emailTemplates`, `emailLogs`, `notificationSettings`, `reminderRules`, `reminderJobs`, `auditLogs` |
| Reports, Privacy, Ops | `reportsAndSystemRoutes.ts` | `/api/v1/ready`, `/system/storage-status`, `/admin/reports*`, `/student/privacy-requests`, `/admin/privacy-requests*`, `/admin/roles-permissions`, `/admin/system-*`, `/admin/readiness` | `storageService`, `companySettingsService`, `auditService` | `privacyRequests`, `rolesPermissions`, `systemSettings`, `candidates`, `users`, `documents` |
