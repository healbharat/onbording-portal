# 12 — Complete API Endpoint Inventory (`/api/v1`)

`VERIFIED IN SOURCE` across all 17 route files in `backend/src/routes/` and `backend/src/app.ts`.

---

## 1. Public & System Health Endpoints

| Method | Path | Auth | File |
|---|---|---|---|
| `GET` | `/api/v1/health` | Public | `app.ts:69-76` |
| `GET` | `/api/v1/ready` | Public | `reportsAndSystemRoutes.ts:45-59` |
| `GET` | `/api/v1/system/storage-status` | Public | `reportsAndSystemRoutes.ts:61-63` |
| `GET` | `/api/v1/company/public-settings` | Public | `companyRoutes.ts:14-21` |
| `GET` | `/api/v1/verify/document/:token` | Public (`verifyLimiter` 60/15m) | `qrRoutes.ts:23-44` |
| `POST` | `/api/v1/verify/document/:token/check-hash` | Public (`verifyLimiter` 60/15m) | `qrRoutes.ts:50-72` |
| `POST` | `/api/v1/webhooks/email-delivery` | HMAC (`x-webhook-signature`) | `emailAndReminderRoutes.ts:256-292` |
| `POST` | `/api/v1/internal/scheduler/run-reminders` | Secret (`x-scheduler-secret`) | `emailAndReminderRoutes.ts:377-388` |

---

## 2. Auth & Session Endpoints (`authRoutes.ts`)

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/auth/me` | `authenticate` | Hydrate user, candidate, and `setupStep` |
| `POST` | `/api/v1/auth/first-login` | `authenticate` | Mark first login + welcome notification |
| `POST` | `/api/v1/auth/sync-email-verification` | `authenticate` | Sync Firebase `emailVerified` to Firestore |
| `POST` | `/api/v1/auth/complete-password-change` | `authenticate` | Clear `mustChangePassword` + audit |
| `POST` | `/api/v1/auth/sync-email-change` | `authenticate` | Sync updated Firebase email to Firestore |
| `POST` | `/api/v1/auth/revoke-sessions` | `authenticate` | Revoke Firebase refresh tokens |

---

## 3. Student Endpoints (`requireRole('STUDENT')` + `requireSetupComplete` unless noted)

| Domain | Method & Path | File |
|---|---|---|
| Profile (Setup-exempt) | `GET /student/profile`, `GET /student/profile/progress`, `POST /student/profile/save-draft`, `POST /student/profile/submit` | `studentProfileRoutes.ts:45-272` |
| Profile & Dashboard | `PATCH /student/profile`, `GET /student/dashboard` | `studentProfileRoutes.ts:275-581` |
| Notifications | `GET /student/notifications`, `PATCH /student/notifications/:id/read`, `POST /student/notifications/read-all` | `dashboardAndAuditRoutes.ts:395-466` |
| Offer Letter (DP01) | `GET /student/offer-letter`, `GET /student/offer-letter/pdf`, `POST /student/offer-letter/:id/respond`, `GET /student/offer-letter/acceptance-pdf` | `offerRoutes.ts:687-1001` |
| Policies (DP02/03/08) | `GET /student/policies`, `POST /student/policies/:id/acknowledge` | `policyAndTermsRoutes.ts:205-323` |
| Documents (DP04) | `GET /student/documents`, `POST /student/documents/:requirementId/upload` (50KB), `GET /student/documents/:docId/download`, `POST /student/documents/submit-dp04` | `documentRoutes.ts:510-832` |
| Agreements (DP06/07) | `GET /student/agreements`, `POST /student/agreements/:agrId/sign`, `GET /student/agreements/:agrId/pdf` | `agreementRoutes.ts:317-478` |
| Onboarding & DP09/10 | `GET /student/onboarding`, `GET /student/onboarding/tasks`, `GET /student/onboarding/tasks/:taskId`, `POST /student/onboarding/tasks/:taskId/start`, `GET /student/onboarding/access`, `POST /student/onboarding/tasks/:taskId/submit`, `GET /student/onboarding/progress`, `GET /student/onboarding-setup/declaration-template`, `POST /student/onboarding/declaration`, `GET /student/onboarding/completion`, `GET /student/onboarding/completion/pdf`, `GET /student/records` | `workflowRoutes.ts:900-1395`, `onboardingSetupRoutes.ts:127-153` |
| Withdrawal & Exit | `POST /student/withdrawal`, `GET /student/withdrawal`, `GET /student/exit-request`, `POST /student/exit-request`, `GET /student/exit-request/:id/pdf` | `workflowRoutes.ts:1398-1481`, `exitManagementRoutes.ts:47-174` |
| Support Tickets | `GET /student/support`, `POST /student/support` (5MB), `GET /student/support/:id`, `POST /student/support/:id/reply` | `supportTicketRoutes.ts:53-244` |
| Privacy Requests | `GET /student/privacy-requests`, `POST /student/privacy-requests` | `reportsAndSystemRoutes.ts:313-378` |

---

## 4. Admin Endpoints (`authenticate, requireRole('ADMIN')`)

| Domain | Method & Path | File |
|---|---|---|
| Dashboard & Audit | `GET /admin/dashboard`, `GET /admin/audit-logs`, `GET /admin/notifications`, `PATCH /admin/notifications/:id/read` | `dashboardAndAuditRoutes.ts:23-513` |
| Candidates | `POST /admin/candidates`, `GET /admin/candidates`, `GET /admin/candidates/:uid`, `PATCH /admin/candidates/:uid`, `POST /admin/candidates/:uid/(activate\|deactivate\|reset-password\|send-invitation\|revoke-sessions)`, `GET /admin/candidates/:uid/activity` | `adminCandidateRoutes.ts:33-765` |
| Departments & Batches | `GET/POST /admin/departments`, `PATCH/DELETE /admin/departments/:id`, `POST /admin/departments/:id/archive`; `GET/POST /admin/batches`, `GET/PATCH /admin/batches/:id`, `POST /admin/batches/:id/(archive\|assign-candidates\|remove-candidates)` | `departmentRoutes.ts:16-167`, `batchRoutes.ts:17-273` |
| Onboarding Setup | `GET /admin/onboarding-setup`, `POST /admin/onboarding-setup/templates/:key/(draft\|approve)`, `POST /admin/onboarding-setup/(activate\|migrate-unfinished)` | `onboardingSetupRoutes.ts:34-124` |
| Offer Letters | `GET /admin/offer-letters`, `GET /admin/offer-letters/eligible-candidates`, `POST /admin/offer-letters/deduplicate`, `POST /admin/offer-letters`, `POST /admin/offer-letters/:id/(upload-pdf\|issue\|revise\|revoke\|extend-expiry)`, `GET /admin/offer-letters/:id/pdf` | `offerRoutes.ts:48-681` |
| Policies | `GET/POST /admin/policies`, `PATCH /admin/policies/:id`, `POST /admin/policies/:id/(publish\|archive)`, `GET /admin/policies/:id/acceptances` | `policyAndTermsRoutes.ts:30-199` |
| Documents | `GET/POST /admin/document-requirements`, `DELETE /admin/document-requirements/:id`, `GET /admin/documents/queue`, `GET /admin/documents/:docId`, `GET /admin/documents/:docId/download`, `POST /admin/documents/:docId/verify` | `documentRoutes.ts:205-504` |
| Agreements | `GET /admin/agreements`, `POST /admin/agreements/templates`, `PATCH /admin/agreements/templates/:id`, `POST /admin/agreements/templates/:id/(publish\|assign)`, `GET /admin/agreements/:agrId/pdf` | `agreementRoutes.ts:66-311` |
| Workflows & DP10 | `GET/POST /admin/workflows`, `GET/PATCH /admin/workflows/:id`, `POST /admin/workflows/:id/(publish\|duplicate\|archive\|assign)`, `GET /admin/onboarding`, `GET /admin/onboarding/:uid`, `POST /admin/onboarding/:uid/tasks/:taskId/waive`, `POST /admin/onboarding/:uid/(approve\|request-correction\|hold)` | `workflowRoutes.ts:63-894` |
| Email & Reminders | `GET /admin/email-templates`, `PATCH /admin/email-templates/:eventKey`, `POST /admin/email-templates/test`, `GET /admin/email-status`, `GET/PATCH /admin/notification-settings`, `GET /admin/email-logs`, `POST /admin/email-logs/:id/retry`, `POST /admin/email-outbox/process`, `GET/PATCH /admin/reminders/rules`, `GET /admin/reminders/jobs`, `POST /admin/reminders/run` | `emailAndReminderRoutes.ts:37-374` |
| Support & Exit | `GET /admin/support-tickets`, `GET /admin/support-tickets/:id`, `POST /admin/support-tickets/:id/reply`, `PATCH /admin/support-tickets/:id`, `GET /admin/support-tickets/:id/attachment`, `GET /admin/exit-management`, `PATCH /admin/exit-management/:id`, `POST /admin/exit-management/:id/generate-acknowledgement`, `GET /admin/exit-management/:id/pdf` | `supportTicketRoutes.ts:250-428`, `exitManagementRoutes.ts:180-341` |
| Vault, Reports, Ops | `GET /admin/records`, `GET /admin/records/exports`, `POST /admin/records/export`, `GET /admin/records/exports/:jobId/download`, `GET /admin/records/:uid`, `GET /admin/reports`, `GET /admin/reports/export-csv`, `GET/PATCH /admin/company-settings`, `GET/PATCH /admin/system-settings`, `GET /admin/privacy-requests`, `PATCH /admin/privacy-requests/:id`, `GET /admin/roles-permissions`, `GET /admin/system-health`, `GET /admin/readiness`, `POST /admin/qr-tokens/:token/revoke` | `recordsVaultRoutes.ts`, `reportsAndSystemRoutes.ts`, `companyRoutes.ts`, `qrRoutes.ts` |
