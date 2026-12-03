# HEAL BHARAT WORKDESK — MASTER SOFTWARE ARCHITECTURE REPORT

**Company:** Heal Bharat Services LLP  
**Repository:** `C:\onbording-portal` (`https://github.com/healbharat/onbording-portal`)  
**Frontend (Live):** `https://heal-bharat-workdesk.web.app` (`VERIFIED IN LIVE ENVIRONMENT`)  
**Backend (Live):** `https://heal-bharat-workdesk-backend.onrender.com` (`VERIFIED IN LIVE ENVIRONMENT`)  
**Audit Mode:** Read-Only Source & Configuration Audit  

---

## 1. Executive Architecture Summary

Heal Bharat WorkDesk is an npm-workspace TypeScript monorepo (`shared`, `backend`, `frontend`) implementing an enterprise candidate and intern onboarding portal:

- **Client Edge (`frontend/`)**: React 19 + TypeScript + Vite + React Query + Tailwind CSS SPA deployed on **Firebase Hosting** (`firebase.json:6-18`). Uses **Firebase Auth Client SDK** (`frontend/src/lib/firebase.ts:15`) strictly for authentication and ID token retrieval; **Cloud Firestore Client SDK (`db`) is initialized (`L16`) but never queried anywhere in `frontend/src/`** (`VERIFIED IN SOURCE`).
- **Authoritative API & Enforcement Layer (`backend/`)**: Node 22 + Express 4 (`backend/src/server.ts`, `app.ts`, `Dockerfile`) deployed on **Render**. Acts as the single gateway for all Firestore mutations, RBAC (`ADMIN` / `STUDENT`), 4-step mandatory student setup (`requireSetupComplete`), strict `DP01–DP10` dependency locking (`workflowEngineService.ts`), Sharp JPEG sanitization (`storageService.ts`), `pdf-lib` Canva-overlay PDF generation (`pdfService.ts`), and transactional email dispatch (`emailService.ts`).
- **Shared Contract (`shared/`)**: `@workdesk/shared` exports canonical types, Zod schemas, `DP01–DP10` definitions, DFS cycle validation, and HTML/CSV sanitizers.
- **Persistence & Storage**: **Cloud Firestore** (33 collections, client writes denied in `firestore.rules`, 20 composite indexes) via `firebase-admin` (`preferRest: true`), paired with **Supabase Private Storage** (`workdesk-private` bucket accessed exclusively via `SUPABASE_SERVICE_ROLE_KEY` on the backend) to stay within the Firebase Spark Free Plan.

---

## 2. Detailed Documentation Index (`docs/architecture/`)

1. [01_SYSTEM_OVERVIEW.md](file:///C:/onbording-portal/docs/architecture/01_SYSTEM_OVERVIEW.md) — System scope, architectural pattern, verification legend, overall diagram.
2. [02_TECHNOLOGY_STACK.md](file:///C:/onbording-portal/docs/architecture/02_TECHNOLOGY_STACK.md) — Monorepo config, exact dependency versions, full source tree.
3. [03_FRONTEND_ARCHITECTURE.md](file:///C:/onbording-portal/docs/architecture/03_FRONTEND_ARCHITECTURE.md) — Firebase Auth vs REST API, `AuthContext`, `ProtectedRoute`, `StepLockGuard`, all Public/Auth/Setup/Student/Admin modules.
4. [04_BACKEND_ARCHITECTURE.md](file:///C:/onbording-portal/docs/architecture/04_BACKEND_ARCHITECTURE.md) — `server.ts`, middleware chain, rate limiters, Multer uploaders, 17 route modules, 11 services.
5. [05_FIRESTORE_DATA_MODEL.md](file:///C:/onbording-portal/docs/architecture/05_FIRESTORE_DATA_MODEL.md) — Firebase usage, 33 Firestore collections, ID conventions, rules, 20 composite indexes, logical ER diagram.
6. [06_SUPABASE_STORAGE_ARCHITECTURE.md](file:///C:/onbording-portal/docs/architecture/06_SUPABASE_STORAGE_ARCHITECTURE.md) — Service-role isolation, 50 KB JPEG-only pipeline, browser compression vs Sharp EXIF stripping, object paths, proxy downloads.
7. [07_DP01_DP10_WORKFLOW.md](file:///C:/onbording-portal/docs/architecture/07_DP01_DP10_WORKFLOW.md) — Setup Center, Offer-triggered auto-assignment, DP01–DP10 table, bypass prevention, state machine & swimlanes.
8. [08_EMAIL_NOTIFICATION_ARCHITECTURE.md](file:///C:/onbording-portal/docs/architecture/08_EMAIL_NOTIFICATION_ARCHITECTURE.md) — HTTPS & SMTP providers, `emailLogs` outbox, idempotency, `oobCode` redaction, retry backoff, sequence diagrams.
9. [09_SECURITY_ARCHITECTURE.md](file:///C:/onbording-portal/docs/architecture/09_SECURITY_ARCHITECTURE.md) — Trust boundaries, token revocation, prod Admin MFA, IDOR/CSV/QR protections, prioritized security findings.
10. [10_DEPLOYMENT_INFRASTRUCTURE.md](file:///C:/onbording-portal/docs/architecture/10_DEPLOYMENT_INFRASTRUCTURE.md) — Production topology, Docker & Firebase Hosting config, env var inventory, Render Free constraints.
11. [11_DATA_FLOW_DIAGRAMS.md](file:///C:/onbording-portal/docs/architecture/11_DATA_FLOW_DIAGRAMS.md) — Level 0, Level 1, and Level 2 Data Flow Diagrams.
12. [12_API_ENDPOINT_INVENTORY.md](file:///C:/onbording-portal/docs/architecture/12_API_ENDPOINT_INVENTORY.md) — Complete `/api/v1` endpoint inventory grouped by Public, Auth, Student, and Admin domains.
13. [13_ROLES_PERMISSIONS_MATRIX.md](file:///C:/onbording-portal/docs/architecture/13_ROLES_PERMISSIONS_MATRIX.md) — `ADMIN` vs `STUDENT` vs Public RBAC matrix and sub-role status.
14. [14_IMPLEMENTATION_STATUS_AND_GAPS.md](file:///C:/onbording-portal/docs/architecture/14_IMPLEMENTATION_STATUS_AND_GAPS.md) — Evidence-based status classification, automated test counts, and architectural gaps.
15. [15_COMPLETE_ARCHITECTURE_SUMMARY.md](file:///C:/onbording-portal/docs/architecture/15_COMPLETE_ARCHITECTURE_SUMMARY.md) — Executive summary.

---

## 3. Mermaid Diagram Suite

All 14 architecture, workflow, security, deployment, and data-flow diagrams are consolidated in [HEAL_BHARAT_WORKDESK_ARCHITECTURE_DIAGRAMS.mmd](file:///C:/onbording-portal/HEAL_BHARAT_WORKDESK_ARCHITECTURE_DIAGRAMS.mmd).

---

## 4. Testing & Live Verification Snapshot

- **Automated Tests (`VERIFIED IN SOURCE`)**:
  - `@workdesk/shared`: 3 files, 10 tests (`shared.test.ts`, `phase2.test.ts`, `phase3.test.ts`)
  - `@workdesk/backend`: 6 files, 27 tests (`api.test.ts`, `phase2.test.ts`, `phase3.test.ts`, `onboardingSetup.test.ts`, `emailNotifications.test.ts`, `strictOnboardingAndEmail.test.ts`)
  - `@workdesk/frontend`: 1 file, 10 tests (`ui.test.tsx`)
  - Note: Backend tests use mocked Firestore/Auth and `TestMemoryStorageProvider`.
- **Live Endpoints (`VERIFIED IN LIVE ENVIRONMENT`)**:
  - Frontend: `https://heal-bharat-workdesk.web.app`
  - Backend Health: `GET https://heal-bharat-workdesk-backend.onrender.com/api/v1/health` -> `HTTP 200` (`status: "ok"`)
