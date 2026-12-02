# Heal Bharat WorkDesk — Security Audit Report

**Organization:** Heal Bharat Services LLP (ACR-1569)  
**Audit Date:** December 2, 2026  
**Scope:** `@workdesk/shared`, `@workdesk/backend`, `@workdesk/frontend`, `firestore.rules`, `storage.rules`

---

## 1. Application Security Controls Implemented & Verified

| Control | Severity Addressed | Implementation | Verification |
| --- | --- | --- | --- |
| Firebase ID Token & Session Revocation | Critical | `authenticate` middleware calls `adminAuth.verifyIdToken(idToken, true)` | Tested in `backend/tests/api.test.ts` (revoked & expired tokens rejected with 401) |
| Account Disabled Enforcement | Critical | `authenticate` checks `user.accountStatus === 'ACTIVE'` | Tested in `backend/tests/api.test.ts` |
| Production Admin MFA Enforcement | High | `authenticate` checks `decoded.firebase?.sign_in_second_factor` when `NODE_ENV=production` & `REQUIRE_MFA_FOR_ADMINS_IN_PROD=true` | Implemented in `backend/src/middleware/auth.ts` |
| Setup Bypass Prevention | High | `requireSetupComplete` enforces `emailVerified && !mustChangePassword && profileCompleted` | Tested in `backend/tests/api.test.ts` |
| IDOR & Cross-Candidate Isolation | Critical | Ownership checks (`candidateUid === req.auth.uid`) on documents, agreements, offers, tickets, exit records | Tested in `backend/tests/phase2.test.ts` & `phase3.test.ts` |
| Internal HR Notes Isolation | High | `internalNotes` stripped on student profile/dashboard; `isInternalNote` filtered on student ticket view | Tested in `backend/tests/phase2.test.ts` & `phase3.test.ts` |
| Locked Task Bypass Prevention | High | `workflowEngineService.ts` checks `areTaskDependenciesSatisfied()` server-side | Tested in `backend/tests/phase2.test.ts` |
| Signed Document & Offer Immutability | High | `ACCEPTED` offers, `SIGNED` agreements, `VERIFIED` documents reject mutations with 409 | Tested in `backend/tests/phase2.test.ts` |
| File Upload Magic-Byte & Malware Scan | Critical | `detectMimeTypeFromMagicBytes` + `scanFileBuffer` (fail-closed in production without scanner) | Tested in `backend/tests/phase2.test.ts` (executable `.pdf` rejected with 400) |
| Stored XSS in Email Templates | High | `renderSafeEmailTemplate` HTML-escapes all interpolated variables via `escapeHtml` | Tested in `shared/tests/phase3.test.ts` |
| CSV Formula Injection | Medium | `sanitizeCsvCell` neutralizes `=`, `+`, `-`, `@`, tab, CR prefixes | Tested in `shared/tests/phase3.test.ts` |
| Firestore & Storage Rules | Critical | Default-deny; `allow write: if false` on all sensitive collections; private storage paths | Rules authored in `firestore.rules` & `storage.rules` (Emulator execution pending) |

---

## 2. Dependency Security Audit (`npm audit`)

Executed `npm audit` across the monorepo (total 747 packages):
- **Reported Vulnerabilities:** 19 total (2 Critical, 5 High, 12 Moderate).
- **Breakdown:**
  - `tinypool` (Critical, devDependency via `vitest` — not shipped in production runtime).
  - `@vitest/mocker` (Moderate, devDependency via `vitest` — not shipped in production runtime).
  - `@grpc/grpc-js` (High, transitive via `firebase` client SDK).
  - `uuid` (Moderate, transitive via `firebase-admin` / `gaxios`).
  - `zod` (High, `<4.6.6` memory exhaustion on oversized collections; mitigated by `express.json({ limit: '1mb' })` and bounded array schemas).
  - `minimatch` (Moderate, transitive via `archiver` / `readdir-glob`).
- **Recommendation:** All `npm audit fix --force` remediations require major-version upgrades (`firebase@9`, `vitest@5`, `firebase-admin@14`, `zod@4`). Schedule a dedicated dependency-upgrade sprint with full regression testing before upgrading major versions.

---

## 3. Open Items Requiring Production Configuration
1. Run Firebase Emulator Suite rules tests against `firestore.rules` and `storage.rules` in CI.
2. Configure `MALWARE_SCANNER_URL` (private ClamAV HTTP bridge) before deploying with `NODE_ENV=production`.
3. Enroll TOTP/SMS MFA on all administrator Firebase Auth accounts.
