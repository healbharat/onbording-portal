# 08 — Email & Notification Architecture

`VERIFIED IN SOURCE` from `backend/src/services/emailService.ts`, `backend/src/services/notificationService.ts`, `backend/src/config/env.ts`, and `backend/src/routes/emailAndReminderRoutes.ts`.

---

## 1. Email Providers & Transport Selection (`env.ts:34-99`, `emailService.ts:293-434`)

`EMAIL_PROVIDER` selects the transport at runtime (`NODE_ENV === 'test'` defaults to `'NONE'`):
- **HTTPS APIs (Port 443 — compatible with Render Free Tier)**:
  - `GMAIL_WEBHOOK`: POSTs JSON payload to `GMAIL_WEBHOOK_URL` (Google Apps Script Web App) with `x-webhook-secret: GMAIL_WEBHOOK_SECRET`.
  - `BREVO_API`: POSTs to `https://api.brevo.com/v3/smtp/email` with `api-key: BREVO_API_KEY`.
  - `RESEND`: POSTs to `https://api.resend.com/emails` with `Authorization: Bearer RESEND_API_KEY`.
- **SMTP Transports (Nodemailer `^10.6.2`, `family: 4` IPv4)**:
  - `GMAIL`, `SMTP`, `ZOHO_SMTP`, `BREVO` (SMTP). `GMAIL` on port `465` automatically falls back to STARTTLS port `587` on timeout/connection error (`emailService.ts:414-431`). Note: Render Free instances block outbound SMTP ports `465`/`587`, making HTTPS providers (`GMAIL_WEBHOOK`, `BREVO_API`, `RESEND`) required in production on Render Free.

---

## 2. Outbox, Idempotency, Redaction & Retries (`emailService.ts:520-774`)

- **Outbox (`emailLogs`)**: Every email write creates/updates a document in `emailLogs` with `status` (`QUEUED`, `PROCESSING`, `PROVIDER_ACCEPTED`, `DELIVERED`, `FAILED`), `retryCount`, `nextRetryAt`, `provider`, and `idempotencyKey`.
- **Unconfigured Provider Resilience**: If `EMAIL_PROVIDER=NONE` or credentials are missing, emails stay `QUEUED` without failing the triggering API call (`emailService.ts:596-610`).
- **Idempotency**: Checks `emailLogs` for matching `idempotencyKey` in `['PROVIDER_ACCEPTED', 'DELIVERED', 'QUEUED', 'PROCESSING']` (`L529-548`).
- **Token Redaction**: `oobCode=...` query parameters are redacted before persisting rendered HTML/text to `emailLogs` (`L568`).
- **Deep Link Protection**: `resolveSafePortalUrl` (`L155-191`) restricts CTA links to relative paths (`/path`, rejecting `//`) or allowlisted origins (`APP_BASE_URL`, `heal-bharat-workdesk.web.app`, `heal-bharat-workdesk.firebaseapp.com`).
- **Retries**: `retryEmailLogById` uses exponential backoff `min(60, 5 * 2^retryCount)` minutes; `processPendingEmailOutbox` processes up to `maxItems` (default 20) with `retryCount < 5` when manually triggered via `POST /admin/email-outbox/process`.
- **22 Email Event Keys** (`shared/src/phase3Constants.ts`): Covers account invitation, profile submission, offer issued/accepted/declined, doc upload/verified/rejected, workflow assigned, task unlocked reminders, NDA/internship signing, final declaration, DP10 approval, exit clearance, and support tickets — each toggleable in `notificationSettings/default`.

---

## 3. Key Email Sequences

### Sequence A: Admin Creates Candidate → Student First Login & Profile Setup

```mermaid
sequenceDiagram
  autonumber
  actor Admin
  participant API as Express Backend
  participant FA as Firebase Auth
  participant FS as Firestore (users/candidates/emailLogs)
  participant EP as HTTPS Email Provider
  actor Student

  Admin->>API: POST /admin/candidates (email, tempPassword, requirePasswordChange)
  API->>FA: createUser + setCustomUserClaims(STUDENT) + generatePasswordResetLink
  API->>FS: Tx candidateCounters + Batch users/{uid}, candidates/{uid}, accountInvitations
  API->>FS: Write emailLogs (QUEUED, redacted oobCode) + notifications
  API->>EP: Dispatch STUDENT_ACCOUNT_INVITATION (HTTPS)
  EP-->>Student: Welcome Email (Candidate ID, Login URL, Setup Link)
  Student->>FA: Open Portal & Sign In with Temp Password (or Reset Link)
  Student->>API: POST /auth/first-login -> Verify Email -> Change Password -> Submit Profile
```

### Sequence B: Admin Issues Offer → Student DP01 Acceptance

```mermaid
sequenceDiagram
  autonumber
  actor Admin
  participant API as Express Backend
  participant FS as Firestore
  participant EP as HTTPS Email Provider
  actor Student

  Admin->>API: POST /admin/offer-letters/:id/issue
  API->>FS: Auto-assign HB-DEFAULT-DP + NDA/Internship Agreements + update offer (ISSUED)
  API->>EP: Dispatch OFFER_LETTER_ISSUED + WORKFLOW_ASSIGNED
  EP-->>Student: Offer Letter Email (CTA: /student/offer-letter)
  Student->>API: Login -> GET /student/offer-letter (marks VIEWED)
  Student->>API: POST /student/offer-letter/:id/respond (ACCEPTED + signatureName)
  API->>FS: Save offerAcceptances, complete DP01, unlock DP02
  API->>EP: Dispatch OFFER_ACCEPTANCE_CONFIRMATION + ADMIN_OFFER_ACCEPTED
```
