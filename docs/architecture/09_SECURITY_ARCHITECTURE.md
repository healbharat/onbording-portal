# 09 — Authentication, Authorization & Security Architecture

`VERIFIED IN SOURCE` across `backend/src/middleware/auth.ts`, `backend/src/app.ts`, `firestore.rules`, `backend/src/services/storageService.ts`, `emailService.ts`, and route handlers.

---

## 1. Security Trust Boundaries Diagram

```mermaid
flowchart TB
  subgraph Untrusted["Zone 0: Untrusted Client & Public Edge"]
    Browser["Student / Admin / Public Browser"]
    Webhook["External Webhook / Scheduler Callers"]
  end

  subgraph Edge["Zone 1: Firebase Edge"]
    Hosting["Firebase Hosting (Static SPA)"]
    Auth["Firebase Auth (ID Token Issuer)"]
  end

  subgraph Backend["Zone 2: Trusted Backend Boundary (Render Express API)"]
    MW["Helmet + CORS Allowlist + RateLimit(300/15m)"]
    TokenCheck["authenticate(): verifyIdToken(token, checkRevoked=true)\n+ users/{uid}.accountStatus == ACTIVE + Prod Admin MFA"]
    RBAC["requireRole('ADMIN'|'STUDENT') + requireSetupComplete()"]
    StepLock["assertStudentStepUnlocked() + Ownership Checks"]
    Sanitize["Magic Bytes + Sharp EXIF Strip + Fail-Closed AV Scan"]
  end

  subgraph PrivateData["Zone 3: Privileged Data Stores (No Direct Student Write)"]
    Firestore[("Cloud Firestore\n(firestore.rules: write=false)")]
    Supabase[("Supabase Storage\n(workdesk-private, Service Role Key)")]
  end

  Browser -->|Sign-In| Auth
  Browser -->|Bearer ID Token| MW --> TokenCheck --> RBAC --> StepLock --> Sanitize
  Webhook -->|x-webhook-secret / x-scheduler-secret| MW
  TokenCheck -->|firebase-admin| Firestore
  Sanitize -->|Service Role Key| Supabase
```

---

## 2. Core Security Controls (`VERIFIED IN SOURCE`)

- **ID Token & Revocation (`middleware/auth.ts:23-75`)**: `adminAuth.verifyIdToken(idToken, true)` checks signature, expiry, and token revocation (`revokeRefreshTokens`). Enforces `users/{uid}.accountStatus === 'ACTIVE'` and production Admin MFA (`REQUIRE_MFA_FOR_ADMINS_IN_PROD=true` -> `403 MFA_REQUIRED`).
- **CORS & Headers (`app.ts:37-49`)**: Strict `CORS_ORIGIN` allowlist with `credentials: true`; `helmet` sets security headers.
- **Rate Limiting (`app.ts:53-67`, `qrRoutes.ts:15-20`, `adminCandidateRoutes.ts:649-654`)**: 300 req/15m on `/api/v1`, 60 req/15m on public QR verify, 60s cooldown on invitation resend.
- **IDOR Prevention**: Student endpoints scope queries/checks by `req.auth.uid` (`candidateUid == req.auth.uid`, `requesterUid == req.auth.uid`, `recipientUid == req.auth.uid`) and filter out `isInternalNote` on support tickets (`supportTicketRoutes.ts:183-185`) and `internalNotes` on candidate reads.
- **PII-Free Public QR Verification (`qrRoutes.ts:23-72`)**: `documentVerificationTokens` exposes only document type, SHA-256 prefix/check, and validity status.
- **CSV Formula Injection Neutralization (`shared/src/phase3Utils.ts`, `reportsAndSystemRoutes.ts:172-222`)**: `sanitizeCsvCell` prefixes dangerous leading characters (`=`, `+`, `-`, `@`).

---

## 3. Security Findings & Gaps (`VERIFIED IN SOURCE`)

| Severity | Finding | File Reference |
|---|---|---|
| **Medium** | `rolesPermissions` (`SUPER_ADMIN`, `HR_MANAGER`, `DOCUMENT_REVIEWER`, `COMPLIANCE_AUDITOR`) is seeded/read-only; `requireRole('ADMIN')` grants all admins full access without granular permission checks. | `auth.ts:77-91`, `reportsAndSystemRoutes.ts:498-554` |
| **Medium** | `firestore.rules` permits authenticated owner reads on `candidates/{uid}` (exposing `internalNotes` if queried directly via client SDK) and authenticated reads on `policies`/`workflows`/`agreementTemplates` (including `DRAFT`/`ARCHIVED` items). | `firestore.rules:27-30, 54-77` |
| **Medium** | `POST /admin/offer-letters/:id/upload-pdf` checks PDF magic bytes but skips `scanFileBuffer`. | `offerRoutes.ts:345-385` |
| **Low** | `POST /student/onboarding/tasks/:taskId/start` checks `status !== 'LOCKED'` but does not verify `responsibleParty !== 'ADMIN'`. | `workflowRoutes.ts:1012-1047` |
| **Low** | `documentRoutes.ts` uses `assertStudentStepUnlockedIfAssigned('DP04')`, allowing uploads if no workflow assignment exists yet. | `documentRoutes.ts:555, 768` |
| **Low** | Webhook HMAC (`sig !== expected`) and scheduler secret (`secret !== env.schedulerSecret`) use `!==` instead of `crypto.timingSafeEqual`. | `emailAndReminderRoutes.ts:267, 380` |
| **Low** | `offer.pdf` in Supabase is not regenerated upon student acceptance (`ACCEPTED`), so storage-backed downloads omit the Page 6 acceptance stamp unlike the dynamic fallback. | `offerRoutes.ts:666-669, 895-899` |
