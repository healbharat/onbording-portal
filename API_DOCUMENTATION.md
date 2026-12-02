# API Documentation — Heal Bharat WorkDesk (`/api/v1`)

All endpoints return `{ success: boolean, data?: T, error?: { code, message, details }, meta?: { page, limit, total, totalPages, requestId } }`.
Protected endpoints require `Authorization: Bearer <Firebase_ID_Token>`.

## Public & Health
- `GET /api/v1/health` — Service health status
- `GET /api/v1/ready` — Database readiness probe
- `GET /api/v1/company/public-settings` — Public company branding & footer links
- `GET /api/v1/verify/document/:token` — Public QR authenticity verification (minimal non-PII)
- `POST /api/v1/verify/document/:token/check-hash` — SHA-256 document hash verification
- `POST /api/v1/webhooks/email-delivery` — HMAC-signed transactional email delivery webhook
- `POST /api/v1/internal/scheduler/run-reminders` — Cloud Scheduler reminder trigger (`X-Scheduler-Secret`)

## Authentication
- `GET /api/v1/auth/me`
- `POST /api/v1/auth/first-login`
- `POST /api/v1/auth/sync-email-verification`
- `POST /api/v1/auth/complete-password-change`
- `POST /api/v1/auth/sync-email-change`
- `POST /api/v1/auth/revoke-sessions`

## Admin Candidate, Dept & Batch Management
- `POST /api/v1/admin/candidates` · `GET /api/v1/admin/candidates` · `GET /api/v1/admin/candidates/:uid` · `PATCH /api/v1/admin/candidates/:uid`
- `POST /api/v1/admin/candidates/:uid/{activate,deactivate,reset-password,send-invitation,revoke-sessions}` · `GET /api/v1/admin/candidates/:uid/activity`
- `GET/POST/PATCH/DELETE /api/v1/admin/departments` · `POST /api/v1/admin/departments/:id/archive`
- `GET/POST/PATCH /api/v1/admin/batches` · `POST /api/v1/admin/batches/:id/{archive,assign-candidates,remove-candidates}`

## Onboarding, Offers, Policies, Documents & Agreements
- `GET/POST/PATCH /api/v1/admin/workflows` · `POST /api/v1/admin/workflows/:id/{publish,duplicate,archive,assign}`
- `GET /api/v1/admin/onboarding` · `GET /api/v1/admin/onboarding/:uid` · `POST /api/v1/admin/onboarding/:uid/{approve,request-correction,hold}` · `POST /api/v1/admin/onboarding/:uid/tasks/:taskId/waive`
- `GET/POST /api/v1/admin/offer-letters` · `POST /api/v1/admin/offer-letters/:id/{upload-pdf,issue,revise,revoke,extend-expiry}` · `GET /api/v1/admin/offer-letters/:id/pdf`
- `GET/POST/PATCH /api/v1/admin/policies` · `POST /api/v1/admin/policies/:id/{publish,archive}` · `GET /api/v1/admin/policies/:id/acceptances`
- `GET/POST/DELETE /api/v1/admin/document-requirements` · `GET /api/v1/admin/documents/queue` · `GET /api/v1/admin/documents/:docId` · `POST /api/v1/admin/documents/:docId/verify` · `GET /api/v1/admin/documents/:docId/download`
- `GET /api/v1/admin/agreements` · `POST/PATCH /api/v1/admin/agreements/templates` · `POST /api/v1/admin/agreements/templates/:id/{publish,assign}` · `GET /api/v1/admin/agreements/:agrId/pdf`

## Records Vault, Email, Reminders, Exit, Support, Reports & Ops
- `GET /api/v1/admin/records` · `GET /api/v1/admin/records/:uid` · `POST /api/v1/admin/records/export` · `GET /api/v1/admin/records/exports` · `GET /api/v1/admin/records/exports/:jobId/download`
- `GET/PATCH /api/v1/admin/email-templates` · `POST /api/v1/admin/email-templates/test` · `GET /api/v1/admin/email-logs`
- `GET/PATCH /api/v1/admin/reminders/rules` · `GET /api/v1/admin/reminders/jobs` · `POST /api/v1/admin/reminders/run`
- `GET /api/v1/admin/exit-management` · `PATCH /api/v1/admin/exit-management/:id` · `POST /api/v1/admin/exit-management/:id/generate-acknowledgement` · `GET /api/v1/admin/exit-management/:id/pdf`
- `GET /api/v1/admin/support-tickets` · `GET/PATCH /api/v1/admin/support-tickets/:id` · `POST /api/v1/admin/support-tickets/:id/reply`
- `GET /api/v1/admin/reports` · `GET /api/v1/admin/reports/export-csv`
- `GET/PATCH /api/v1/admin/system-settings` · `GET/PATCH /api/v1/admin/company-settings` · `GET/PATCH /api/v1/admin/privacy-requests`
- `GET /api/v1/admin/dashboard` · `GET /api/v1/admin/audit-logs` · `GET /api/v1/admin/roles-permissions` · `GET /api/v1/admin/system-health` · `GET /api/v1/admin/readiness`

## Student Portal Endpoints
- `GET/PATCH /api/v1/student/profile` · `POST /api/v1/student/profile/{save-draft,submit}` · `GET /api/v1/student/profile/progress` · `GET /api/v1/student/dashboard`
- `GET /api/v1/student/onboarding` · `GET /api/v1/student/onboarding/tasks` · `GET /api/v1/student/onboarding/tasks/:taskId` · `POST /api/v1/student/onboarding/tasks/:taskId/{start,submit}` · `POST /api/v1/student/onboarding/declaration` · `GET /api/v1/student/onboarding/completion{/pdf}`
- `GET /api/v1/student/offer-letter{/pdf,/acceptance-pdf}` · `POST /api/v1/student/offer-letter/:id/respond`
- `GET /api/v1/student/policies` · `POST /api/v1/student/policies/:id/acknowledge`
- `GET /api/v1/student/documents` · `POST /api/v1/student/documents/:requirementId/upload` · `POST /api/v1/student/documents/submit-dp04` · `GET /api/v1/student/documents/:docId/download`
- `GET /api/v1/student/agreements` · `POST /api/v1/student/agreements/:agrId/sign` · `GET /api/v1/student/agreements/:agrId/pdf`
- `GET /api/v1/student/records` · `GET/POST /api/v1/student/exit-request` · `GET/POST /api/v1/student/support` · `POST /api/v1/student/support/:id/reply` · `GET/POST /api/v1/student/privacy-requests` · `GET/PATCH /api/v1/student/notifications`
