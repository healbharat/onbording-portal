# 14 — Implementation Status, Gaps & Technical Debt

`VERIFIED IN SOURCE` across `C:\onbording-portal`.

---

## 1. Status Classification Summary

- **VERIFIED IN LIVE ENVIRONMENT**:
  - Frontend SPA hosted at `https://heal-bharat-workdesk.web.app`.
  - Backend API health at `https://heal-bharat-workdesk-backend.onrender.com/api/v1/health` (`HTTP 200`).
- **VERIFIED IN SOURCE (Implemented & Covered by Automated Tests)**:
  - Monorepo (`shared`: 10 tests, `backend`: 27 tests, `frontend`: 10 tests — total 47 passing tests).
  - Admin candidate provisioning (`HB-CAN-YYYY-NNNNNN`), 4-step student setup, `requireSetupComplete`, `StepLockGuard`, strict `DP01–DP10` dependency enforcement, Setup Center 8-template approval + unfinished candidate migration, 6-page Canva `pdf-lib` Offer PDFs, Offer Eligibility filtering + atomic `offerLocks` + separate `revise` workflow, JPEG-only 50 KB Sharp sanitization + Supabase private storage, Records Vault ZIP exports, QR verification, Support tickets, Exit management, Privacy legal hold, and Email Outbox with HTTPS providers (`GMAIL_WEBHOOK`, `BREVO_API`, `RESEND`) + idempotency + `oobCode` redaction.
- **CONFIGURATION REQUIRED (Runtime Env Dependent)**:
  - Production email delivery requires `EMAIL_PROVIDER` set to an HTTPS provider (`GMAIL_WEBHOOK`, `BREVO_API`, or `RESEND`) because Render Free blocks outbound SMTP ports `465`/`587`.
  - Production non-JPEG uploads require `MALWARE_SCANNER_URL` (fails closed unless `ALLOW_BUILTIN_SCANNER_ONLY=true`).
  - Automated reminders require an external cron caller hitting `POST /api/v1/internal/scheduler/run-reminders` with `x-scheduler-secret`.
- **PLANNED / NOT IMPLEMENTED**:
  - Granular Admin sub-role enforcement (`rolesPermissions` is informational only).
  - In-process cron / background worker for outbox retries, 10 of 14 reminder rules, offer expiry transitions, and data-retention purges.

---

## 2. Prioritized Architecture Gaps & Risks

1. **Email Outbox & Reminder Automation (`backend/src/services/reminderService.ts:143-149`, `emailAndReminderRoutes.ts:241-253`)**:
   - `runReminderCycle` only evaluates 4 pre-onboarding rules (`YET_TO_LOGIN`, `EMAIL_VERIFICATION_PENDING`, `PASSWORD_CHANGE_PENDING`, `PROFILE_INCOMPLETE`); the remaining 10 `REMINDER_TYPES` are not evaluated.
   - `processPendingEmailOutbox` has no `/internal/scheduler/...` endpoint (manual admin trigger only).
2. **Firestore Client Rules vs Backend Stripping (`firestore.rules:27-30, 54-77`)**:
   - `candidates/{uid}` allows `isOwner(uid)` direct read, which would expose `internalNotes` if queried via Firebase client SDK (frontend does not do this, but rules permit it).
   - `policies`, `workflows`, `agreementTemplates` allow `isAuthenticated()` reads including `DRAFT`/`ARCHIVED` items.
3. **Accepted Offer PDF in Supabase (`offerRoutes.ts:666-669, 895-899`)**:
   - Stored `offer.pdf` is not regenerated when student accepts, so storage-backed downloads omit the Page 6 acceptance stamp.
4. **Admin Sub-Role Enforcement (`auth.ts:77-91`, `reportsAndSystemRoutes.ts:498-554`)**:
   - `SUPER_ADMIN`, `HR_MANAGER`, `DOCUMENT_REVIEWER`, `COMPLIANCE_AUDITOR` are seeded but not enforced.
5. **Minor Route & Security Hardening**:
   - `POST /admin/offer-letters/:id/upload-pdf` skips `scanFileBuffer` (`offerRoutes.ts:345-385`).
   - `POST /student/onboarding/tasks/:taskId/start` lacks `responsibleParty !== 'ADMIN'` check (`workflowRoutes.ts:1012-1047`).
   - `documentRoutes.ts` hardcodes `multer` `50 KB` limit (`:44-47`) even though custom requirements schema allows up to `5 MB`, and uses `assertStudentStepUnlockedIfAssigned('DP04')`.
   - `emailAndReminderRoutes.ts:267, 380` compares secrets with `!==` instead of `crypto.timingSafeEqual`.
   - `emailService.ts:615, 699` hardcodes `replyTo: 'support.careerpluse@gmail.com'`.
   - `firestore.indexes.json` omits a few multi-field queries (e.g., `workflowAssignments` `candidateUid + status`).
