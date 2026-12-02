# Production Readiness Checklist — Heal Bharat WorkDesk

| Item | Status | Notes |
| --- | --- | --- |
| Monorepo Typecheck, Lint, Unit/Integration Tests, Build | **VERIFIED** | Exit code 0; 22/22 tests passed (mocked Firebase Admin/Firestore) |
| Firestore & Storage Security Rules Authored | **VERIFIED** | `firestore.rules`, `storage.rules`, `firestore.indexes.json` |
| Firebase Project & Live Credentials | **NOT_CONFIGURED** | Populate `backend/.env` and `frontend/.env` before deploy |
| Administrator Provisioned & MFA Enrolled | **MANUAL_REVIEW_REQUIRED** | Run `npm run seed:admin` and enroll TOTP/SMS MFA in Firebase Auth |
| Firebase Emulator Rules & Browser E2E Tests | **NOT_CONFIGURED** | Run against Firebase Emulator Suite & Playwright in CI/staging |
| Company Info (`Heal Bharat Services LLP`, `ACR-1569`) | **VERIFIED** | Verified from `healbharatservices.com` |
| Company Logo & Official Policy/Agreement Text | **MANUAL_REVIEW_REQUIRED** | Admin must upload logo and publish approved policies/NDAs |
| Transactional Email Provider (SMTP/Brevo/Zoho) | **NOT_CONFIGURED** | Set `EMAIL_PROVIDER` and `SMTP_*` env vars |
| Production Malware Scanner (ClamAV) | **NOT_CONFIGURED** | Set `MALWARE_SCANNER_URL` (fails closed in production) |
| Cloud Scheduler & Managed Backups | **MANUAL_REVIEW_REQUIRED** | Configure Cloud Scheduler & daily Firestore exports |
