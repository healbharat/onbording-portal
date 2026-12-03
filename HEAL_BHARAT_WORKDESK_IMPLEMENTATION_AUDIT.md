# Heal Bharat WorkDesk — Implementation & Onboarding Audit Report

**Audit Date:** 2026-12-03  
**Workspace:** `C:\onbording-portal`  
**Frontend URL:** `https://heal-bharat-workdesk.web.app`  
**Backend URL:** `https://heal-bharat-workdesk-backend.onrender.com`  
**Scope:** Read-only code, route, workflow, storage, signature, and email/notification audit.

---

## 1. Executive Summary & Classification

### IMPLEMENTED AND VERIFIED (Code + Automated Unit/Integration Tests)
- **Candidate Provisioning & Mandatory Welcome Email:** `POST /api/v1/admin/candidates` creates Firebase Auth user, assigns `STUDENT` custom claims, generates sequential Candidate ID (`candidateIdService.ts`), generates single-use Firebase password-reset activation link, sends/queues `Welcome to Heal Bharat Services LLP | Your WorkDesk Account Is Ready` email, redacts `oobCode` from logs, and creates in-app notification (`adminCandidateRoutes.ts`, `emailService.ts`).
- **Account Setup Gates:** Email verification (`/student/setup/verify-email`), password change (`/student/setup/change-password` + loop prevention on `/reset-password`), and 5-section Profile Wizard (`/student/setup/profile` & `/student/setup/review`) enforced by `requireSetupComplete` (`middleware/auth.ts`, `RouteGuards.tsx`).
- **One-Time Onboarding Setup Center:** `/admin/onboarding-setup` (`onboardingSetupService.ts`, `onboardingSetupRoutes.ts`, `OnboardingSetupCenterPage.tsx`) manages 8 draft templates (`DP02`, `DP03`, `DP04`, `DP06`, `DP07`, `DP08`, `DP09`, `DP10`), requires explicit Admin approval per template, gates standard workflow activation until all 8 are approved, and provides `POST /admin/onboarding-setup/migrate-unfinished`.
- **Automatic Onboarding Assignment on Offer Issue:** `POST /api/v1/admin/offer-letters/:id/issue` assigns `HB-DEFAULT-DP` + approved `NDA` and `INTERNSHIP_AGREEMENT` templates automatically (`offerRoutes.ts`).
- **Duplicate Offer Prevention & Cleanup:** `POST /api/v1/admin/offer-letters` returns `409 CONFLICT` if candidate already has an active offer; `POST /api/v1/admin/offer-letters/deduplicate` cleans up legacy duplicate drafts/issued offers (`offerRoutes.ts`, `OfferLettersPage.tsx`).
- **Strict Sequential `DP01–DP10` Enforcement:** `assertStudentStepUnlocked()`, `assertStudentStepUnlockedIfAssigned()`, and `Errors.stepLocked()` enforce order across `workflowRoutes.ts`, `policyAndTermsRoutes.ts`, `documentRoutes.ts`, and `agreementRoutes.ts`, plus `StepLockGuard` on `/student/documents` and `/student/agreements`.
- **Restricted JPEG-Only 50 KB Document Pipeline:** `DEFAULT_REQUIREMENTS` in `documentRoutes.ts` (`PASSPORT_PHOTO`, `IDENTITY_PROOF`), browser auto-compression (`imageCompression.ts`), backend magic-byte validation, Sharp decode/resize/EXIF strip/re-encode (`IMAGE_SANITIZED` in `storageService.ts`), and private Supabase Storage (`workdesk-private`).
- **Agreements & Electronic Signatures:** `TYPED_NAME` and `DRAWN_CANVAS` signing with SHA-256 hashes, clause verification, immutable `signatures` records, and signed PDF generation (`agreementRoutes.ts`, `pdfService.ts`, `StudentAgreementsPage.tsx`).
- **Admin Dashboard Action Queues & Student "Your Next Step" Card:** `GET /admin/dashboard` (`dashboardAndAuditRoutes.ts`) and `GET /student/dashboard` (`studentProfileRoutes.ts`).
- **Open-Redirect Prevention:** `getSafePostLoginPath()` in `LoginPage.tsx` and `resolveSafePortalUrl()` in `emailService.ts`.

### IMPLEMENTED BUT NOT LIVE-TESTED END-TO-END IN PRODUCTION
- **HTTPS (Port 443) Email Providers on Render Free:** `GMAIL_WEBHOOK`, `BREVO_API`, and `RESEND` were implemented in `env.ts` & `emailService.ts` and unit-tested with mocked `fetch`, but require Render Environment Variables to be configured and live-tested in production. *(Note: Local Gmail SMTP via `support.careerpluse@gmail.com` was live-tested and succeeded with `messageId=<d2f142bc-46ca-fe86-c4b3-2463e9dc99df@gmail.com>`.)*
- **Automated Reminder Scheduler Cron:** `POST /api/v1/internal/scheduler/run-reminders` (`reminderService.ts`, `emailAndReminderRoutes.ts`) exists in code, including `OFFER_EXPIRY_APPROACHING` and `JOINING_DATE_APPROACHING`, but requires an external Cloud Scheduler / cron job with `SCHEDULER_SECRET` to trigger automatically.

### ADMIN CONFIGURATION REQUIRED (Production Blockers Until Configured)
1. **Email Delivery on Render Free:** Render Free blocks outbound SMTP ports `25`, `465`, and `587` (`Connection timeout` observed in live `emailLogs`). Admin must configure `EMAIL_PROVIDER=GMAIL_WEBHOOK` (Google Apps Script Web App under `support.careerpluse@gmail.com`), `BREVO_API`, or `RESEND` in Render Environment Variables, then click **Process Outbox Queue** on `/admin/email-management`.
2. **One-Time Setup Activation:** Admin must approve all 8 templates on `/admin/onboarding-setup`, click **Activate Standard Onboarding Workflow**, and click **Migrate Unfinished Candidates** for any legacy candidates.

### MISSING OR DISABLED BY DESIGN
- **PDF & Non-JPEG Document Uploads:** Temporarily disabled (`fail-closed`) until an external ClamAV scanner (`MALWARE_SCANNER_URL`) is hosted on a `>= 2 GB RAM` instance (`storageService.ts`).
- **Licensed Government eSign / DSC:** Not implemented; electronic signatures are explicitly labelled as internal SHA-256 electronic acknowledgement records (`StudentAgreementsPage.tsx`).
- **Plaintext Passwords in Emails:** Intentionally omitted for security.

---

## 2. Actual Routes Inventory

### Student Routes (`frontend/src/App.tsx` & `StudentLayout.tsx`)
- Public/Auth: `/student/login`, `/forgot-password`, `/reset-password`, `/verify-email-callback`
- Mandatory Setup (`StudentSetupLayout`): `/student/setup/verify-email`, `/student/setup/change-password`, `/student/setup/profile`, `/student/setup/review`
- Portal (`requireSetupComplete`): `/student/dashboard`, `/student/profile`, `/student/onboarding`, `/student/onboarding/tasks/:taskId`, `/student/offer-letter`, `/student/documents`, `/student/agreements`, `/student/policies`, `/student/records`, `/student/notifications`, `/student/support`, `/student/exit-request`, `/student/settings`

### Admin Routes (`frontend/src/App.tsx` & `AdminLayout.tsx`)
- `/admin/login`, `/admin/dashboard`, `/admin/candidates`, `/admin/candidates/create`, `/admin/candidates/:uid`, `/admin/departments`, `/admin/batches`, `/admin/onboarding-setup`, `/admin/onboarding`, `/admin/offer-letters`, `/admin/onboarding-tasks`, `/admin/documents`, `/admin/agreements`, `/admin/policies`, `/admin/workflows`, `/admin/notifications`, `/admin/email-management`, `/admin/support`, `/admin/reminders`, `/admin/records-vault`, `/admin/reports`, `/admin/exit-management`, `/admin/privacy`, `/admin/audit-logs`, `/admin/system-settings`, `/admin/company-settings`, `/admin/account-settings`

---

## 3. DP01–DP10 Responsibility Matrix

| Code | Title | Student Action | Admin Action | System Action | Approval Required | Email Notification | Unlock Condition |
|---|---|---|---|---|---|---|---|
| **DP01** | Offer Letter Review & Acceptance | Review PDF, check acknowledgement, **Accept Offer** / **Decline Offer** | Create & Issue Offer on `/admin/offer-letters` | Auto-assigns `HB-DEFAULT-DP`, `NDA`, `INTERNSHIP_AGREEMENT`; generates Acceptance PDF | No | `OFFER_LETTER_ISSUED` (to Student); Offer Accepted/Declined (to Admin) | Offer accepted (`DP01` `COMPLETED`) → unlocks `DP02` |
| **DP02** | Company Guidelines Acknowledgement | Check clauses + confirmation, **Acknowledge & Continue** (`/student/policies`) | Approve `DP02` template once in Setup Center | Stores `policyAcceptances` record | No | `PENDING_TASK_REMINDER` on unlock | `DP02` `COMPLETED` → unlocks `DP03` |
| **DP03** | Terms & Conditions Acceptance | Check clauses + confirmation, **Acknowledge & Continue** (`/student/policies`) | Approve `DP03` template once in Setup Center | Stores `termsAcceptances` record | No | `PENDING_TASK_REMINDER` on unlock | `DP03` `COMPLETED` → unlocks `DP04` |
| **DP04** | Mandatory Document Upload | Upload 2 JPEGs (≤ 50 KB), click **Submit Documents for Verification** (`/student/documents`) | None at upload stage | Browser compression + Sharp sanitization (`IMAGE_SANITIZED`) → Supabase `workdesk-private` | No | `DOCUMENT_UPLOAD_CONFIRMATION` + Admin alert | `DP04` `COMPLETED` → unlocks `DP05` |
| **DP05** | Document Verification | Wait (*"Waiting for HR verification/approval."*), or re-upload if rejected | Verify / Reject / Request Re-upload / Waive on `/admin/documents` | Checks all mandatory docs `VERIFIED`/`WAIVED`; auto-completes `DP05` | **Yes (Admin)** | `DOCUMENT_VERIFICATION_COMPLETED` or `DOCUMENT_REJECTED` | All mandatory docs verified → unlocks `DP06` |
| **DP06** | Confidentiality & NDA Agreement | Check clauses, Typed/Drawn signature, **Submit Signed Agreement** (`/student/agreements`) | Approve `DP06` template once in Setup Center | Stores `signatures` + SHA-256 signed PDF | No | `NDA_SIGNING_REMINDER` on assign | `DP06` `COMPLETED` → unlocks `DP07` |
| **DP07** | Internship Agreement Signing | Check clauses, Typed/Drawn signature, **Submit Signed Agreement** (`/student/agreements`) | Approve `DP07` template once in Setup Center | Stores `signatures` + SHA-256 signed PDF | No | `AGREEMENT_SIGNING_REMINDER` on assign | `DP07` `COMPLETED` → unlocks `DP08` |
| **DP08** | Internship Completion & Exit Policy | Check clauses + confirmation, **Acknowledge & Continue** (`/student/policies`) | Approve `DP08` template once in Setup Center | Stores `policyAcceptances` record | No | `PENDING_TASK_REMINDER` on unlock | `DP08` `COMPLETED` → unlocks `DP09` |
| **DP09** | Final Candidate Declaration | Check 5 statements, type legal name, **Submit Final Declaration** (`/student/onboarding`) | Approve `DP09` checklist once in Setup Center | Generates Final Declaration PDF | No | Admin alert (`ADMIN_FINAL_DECLARATION_SUBMITTED`) | `DP09` `COMPLETED` → unlocks `DP10` |
| **DP10** | Final HR Approval & Joining Confirmation | Wait (*"Waiting for HR verification/approval."*), then download Completion PDF | Grant Final Approval on `/admin/onboarding/:uid` | Generates Completion Acknowledgement PDF, sets `onboardingStatus = 'COMPLETED'` (`100%`) | **Yes (Admin)** | `FINAL_ONBOARDING_APPROVAL` (to Student) | Onboarding finalized (`100%`) |

---

## 4. End-to-End Flow Diagram

```mermaid
flowchart TD
  A["Admin Creates Account (/admin/candidates/create)"] --> B["Welcome Email Queued + Activation Link"]
  B --> C["Student Sets Password & Verifies Email"]
  C --> D["Student Submits Profile Wizard (A-F)"]
  D --> E["Admin Issues Offer Letter -> Auto-Assigns DP01-DP10 + Agreements"]
  E --> F["DP01: Student Accepts Offer"]
  F --> G["DP02: Guidelines -> DP03: Terms & Conditions"]
  G --> H["DP04: Upload 2 JPEGs (<=50 KB) -> Submit"]
  H --> I{"DP05: Admin Document Verification"}
  I -- "Rejected / Re-upload" --> H
  I -- "All Verified" --> J["DP06: Sign NDA -> DP07: Sign Internship Agreement"]
  J --> K["DP08: Exit Policy -> DP09: Final Declaration"]
  K --> L["DP10: Admin Final HR Approval (100% Completed)"]
```

---

## 5. Email Events Audit Summary

All transactional emails use `emailService.ts` (`emailLogs` outbox with `idempotencyKey` deduplication, `QUEUED` / `PROVIDER_ACCEPTED` / `FAILED` tracking, manual retry via `POST /admin/email-logs/:id/retry`, and configurable toggles via `GET/PATCH /admin/notification-settings`).

- **Implemented & Unit-Tested (Mocked Transport):** `STUDENT_ACCOUNT_INVITATION` (Welcome & Onboarding Guide), `OFFER_LETTER_ISSUED`, `OFFER_REVOKED` (via `PENDING_TASK_REMINDER`), `PENDING_TASK_REMINDER` (task unlock & HR correction requests), `GMAIL_WEBHOOK` HTTPS bridge.
- **Implemented & Verified in Code (Not Individually Live-Tested in Production):** `PROFILE_SUBMISSION_CONFIRMATION`, `OFFER_ACCEPTANCE_CONFIRMATION`, `DOCUMENT_UPLOAD_CONFIRMATION`, `DOCUMENT_VERIFICATION_COMPLETED`, `DOCUMENT_REJECTED`, `NDA_SIGNING_REMINDER`, `AGREEMENT_SIGNING_REMINDER`, `FINAL_ONBOARDING_APPROVAL`, `EXIT_CLEARANCE_UPDATE`, `SUPPORT_TICKET_RESPONSE`, `OFFER_EXPIRY_REMINDER`, `JOINING_CONFIRMATION` (via `reminderService.ts` scheduler).

---

## 6. Key Source File References

- **Shared Constants & Schemas:** `shared/src/phase2Constants.ts`, `shared/src/phase3Constants.ts`, `shared/src/phase2Schemas.ts`, `shared/src/phase3Types.ts`
- **Backend Core & Middleware:** `backend/src/app.ts`, `backend/src/config/env.ts`, `backend/src/middleware/auth.ts`, `backend/src/utils/errors.ts`
- **Backend Services:** `backend/src/services/workflowEngineService.ts`, `backend/src/services/onboardingSetupService.ts`, `backend/src/services/emailService.ts`, `backend/src/services/notificationService.ts`, `backend/src/services/storageService.ts`, `backend/src/services/reminderService.ts`, `backend/src/services/pdfService.ts`
- **Backend Routes:** `backend/src/routes/adminCandidateRoutes.ts`, `backend/src/routes/authRoutes.ts`, `backend/src/routes/studentProfileRoutes.ts`, `backend/src/routes/offerRoutes.ts`, `backend/src/routes/policyAndTermsRoutes.ts`, `backend/src/routes/documentRoutes.ts`, `backend/src/routes/agreementRoutes.ts`, `backend/src/routes/workflowRoutes.ts`, `backend/src/routes/emailAndReminderRoutes.ts`, `backend/src/routes/exitManagementRoutes.ts`, `backend/src/routes/supportTicketRoutes.ts`, `backend/src/routes/dashboardAndAuditRoutes.ts`
- **Frontend Pages & Guards:** `frontend/src/App.tsx`, `frontend/src/layouts/StudentLayout.tsx`, `frontend/src/components/auth/RouteGuards.tsx`, `frontend/src/components/student/StepLockGuard.tsx`, `frontend/src/pages/auth/LoginPage.tsx`, `frontend/src/pages/auth/ResetPasswordPage.tsx`, `frontend/src/pages/student/*`, `frontend/src/pages/admin/CreateCandidatePage.tsx`, `frontend/src/pages/admin/OnboardingSetupCenterPage.tsx`, `frontend/src/pages/admin/OfferLettersPage.tsx`, `frontend/src/pages/admin/EmailManagementPage.tsx`
