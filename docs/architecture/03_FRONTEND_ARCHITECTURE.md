# 03 — Frontend Architecture

`VERIFIED IN SOURCE` across `frontend/src/App.tsx`, `frontend/src/context/AuthContext.tsx`, `frontend/src/components/auth/RouteGuards.tsx`, `frontend/src/components/student/StepLockGuard.tsx`, `frontend/src/lib/`, `frontend/src/layouts/`, and `frontend/src/pages/`.

---

## 1. Core Design & Data Transport

1. **Firebase Auth Client SDK (`frontend/src/lib/firebase.ts:1-30`)**:
   - Initializes `auth = getAuth(app)` (`L15`) and `db = getFirestore(app)` (`L16`), plus optional emulator bindings (`127.0.0.1:9099` / `8080`) when `VITE_USE_FIREBASE_EMULATORS === 'true'` (`L18-23`).
   - **Important**: `db` is never imported anywhere in `frontend/src/`. All reads and writes go through the Express REST API (`api.ts`).
   - Firebase Auth SDK handles `signInWithEmailAndPassword`, `signOut`, `sendPasswordResetEmail`, `verifyPasswordResetCode`, `confirmPasswordReset`, `applyActionCode`, `sendEmailVerification`, `reauthenticateWithCredential`, `updatePassword`, `verifyBeforeUpdateEmail`, and `getIdToken()`.
2. **REST Client (`frontend/src/lib/api.ts:4-83`)**:
   - Base URL: `VITE_API_BASE_URL || '/api/v1'`; in production builds, localhost values fall back to `https://heal-bharat-workdesk-backend.onrender.com/api/v1` (`L5-8`).
   - `apiRequest<T>()` attaches `Authorization: Bearer <idToken>` (`L39-41`), parses `{ success, data, meta, error }`, and throws `ApiClientError(message, status, code, details)`.
   - `fetchAuthorizedBlob()` (`L65-83`) fetches protected PDFs, attachments, ZIP exports, and CSVs as `Blob` URLs (`URL.createObjectURL`).
   - Multipart uploads (`StudentDocumentsPage.tsx:57-65`, `StudentSupportPage.tsx:57-70`) use `fetch()` with `FormData` and `auth.currentUser.getIdToken()`.
3. **Server State (`frontend/src/App.tsx:200-208`)**:
   - `@tanstack/react-query` `QueryClient` with `retry: 1`, `staleTime: 60_000`, `refetchOnWindowFocus: false`.

---

## 2. Session Hydration, Route Guards & Step Locks

- **`AuthContext` (`frontend/src/context/AuthContext.tsx:28-151`)**:
  - Listens to `onAuthStateChanged`; fetches `GET /auth/me` (`L54-58`) using `fetchSeqRef` to drop stale responses.
  - Handles `ACCOUNT_DISABLED` (`setAccountDisabled(true)`), `401` / `SESSION_REVOKED` (forced `signOut` + `queryClient.clear()`), and exposes `user`, `candidate`, `setupStep`, `refreshSession`, and `logout`.
- **`ProtectedRoute` (`frontend/src/components/auth/RouteGuards.tsx:18-62`)**:
  - Loading → `FullPageLoader`.
  - `accountDisabled` or `user.accountStatus !== 'ACTIVE'` → `/account-disabled`.
  - Unauthenticated → `/admin/login` or `/student/login` (preserving `state.from`).
  - Role mismatch → `/unauthorized`.
  - `allowedRole === 'STUDENT' && requireSetupComplete` → enforces:
    1. `!user.emailVerified` → `/student/setup/verify-email`
    2. `user.mustChangePassword` → `/student/setup/change-password`
    3. `!user.profileCompleted` → `/student/setup/profile`
- **`StepLockGuard` (`frontend/src/components/student/StepLockGuard.tsx:28-106`)**:
  - Queries `GET /student/onboarding/access?step=${step}`.
  - On `STEP_LOCKED`, displays lock reason and an **Open Current Step** link to `details.redirectRoute || '/student/onboarding'`.
  - On `waitingForAdmin`, displays an amber waiting-for-HR banner.

---

## 3. Frontend Component Architecture Diagram

```mermaid
flowchart TB
  App["App.tsx\nQueryClientProvider + AuthProvider + BrowserRouter"]

  subgraph PublicAndAuth["Public & Auth Pages"]
    Landing["LandingRedirectPage (/)"]
    Login["LoginPage (/admin/login, /student/login)"]
    PwdReset["ForgotPasswordPage & ResetPasswordPage"]
    VerifyCb["VerifyEmailCallbackPage (/verify-email)"]
    PubQR["VerifyDocumentPage (/verify/document/:token)"]
    Status["UnauthorizedPage & AccountDisabledPage"]
  end

  subgraph SetupFlow["Student Setup (ProtectedRoute: STUDENT)"]
    SetupLayout["StudentSetupLayout (4-step bar)"]
    S1["VerifyEmailStepPage"]
    S2["ChangePasswordStepPage"]
    S3["ProfileWizardStepPage (/profile, /review)"]
  end

  subgraph StudentPortal["Student Portal (ProtectedRoute: STUDENT + requireSetupComplete)"]
    StuLayout["StudentLayout (Nav + 120s Notification Poll)"]
    StuPages["Dashboard, Profile, Onboarding, OfferLetter,\nPolicies, Records, Notifications, Support, Exit, Settings"]
    GuardDoc["StepLockGuard(DP04) -> StudentDocumentsPage"]
    GuardAgr["StepLockGuard(DP06) -> StudentAgreementsPage"]
  end

  subgraph AdminPortal["Admin Portal (ProtectedRoute: ADMIN)"]
    AdmLayout["AdminLayout (Sidebar + 120s Notification Poll)"]
    AdmPages["Dashboard, Candidates, CreateCandidate, CandidateDetail,\nDepartments, Batches, SetupCenter, Onboarding, OfferLetters,\nWorkflows, DocumentsVerification, Agreements, Policies,\nEmailManagement, SupportTickets, Reminders, RecordsVault,\nReports, ExitManagement, Privacy, Roles, SystemSettings, Health, Readiness"]
  end

  App --> PublicAndAuth & SetupFlow & StudentPortal & AdminPortal
  SetupLayout --> S1 & S2 & S3
  StuLayout --> StuPages & GuardDoc & GuardAgr
  AdmLayout --> AdmPages
```

---

## 4. Complete Module Inventory

### Public & Auth Routes
- `/` (`StatusPages.tsx:10-54`) — Role-based redirect.
- `/admin/login`, `/student/login` (`LoginPage.tsx:34-286`) — Firebase `signInWithEmailAndPassword` + `POST /auth/first-login`.
- `/forgot-password` (`ForgotPasswordPage.tsx:17-110`) — Firebase `sendPasswordResetEmail`.
- `/reset-password` (`ResetPasswordPage.tsx:29-176`) — `verifyPasswordResetCode`, `confirmPasswordReset`, `signInWithEmailAndPassword`, `POST /auth/first-login`, `POST /auth/complete-password-change`.
- `/verify-email` (`StatusPages.tsx:105-154`) — Firebase `applyActionCode`.
- `/verify/document/:token` (`VerifyDocumentPage.tsx:21-84`) — `GET /verify/document/:token`.
- `/unauthorized`, `/account-disabled` (`StatusPages.tsx:56-103`).

### Student Setup Routes (`StudentSetupLayout.tsx`)
- `/student/setup/verify-email` (`VerifyEmailStepPage.tsx:11-133`) — `sendEmailVerification`, `reload()`, `POST /auth/sync-email-verification`.
- `/student/setup/change-password` (`ChangePasswordStepPage.tsx:33-266`) — `reauthenticateWithCredential`, `updatePassword`, `POST /auth/complete-password-change` (with 400ms token-propagation retry & `recoveryOnly` fallback).
- `/student/setup/profile`, `/student/setup/review` (`ProfileWizardStepPage.tsx:35-1108`) — `POST /student/profile/save-draft`, `POST /student/profile/submit`.

### Student Portal Routes (`StudentLayout.tsx`)
- `/student/dashboard` (`StudentDashboardPage.tsx:42-295`) — `GET /student/dashboard`.
- `/student/profile` (`StudentProfilePage.tsx:15-360`) — `GET /student/profile`, `PATCH /student/profile`.
- `/student/onboarding`, `/student/onboarding/tasks/:taskId` (`StudentOnboardingPage.tsx:50-549`) — `GET /student/onboarding`, `/tasks/:id/start`, `/tasks/:id/submit`, `/declaration`, `/withdrawal`, `/completion/pdf`.
- `/student/offer-letter` (`StudentOfferLetterPage.tsx:17-254`) — `GET /student/offer-letter`, `POST /student/offer-letter/:id/respond`, PDF blobs.
- `/student/documents` (`StudentDocumentsPage.tsx:24-252`, guarded by `StepLockGuard(DP04)`) — `GET /student/documents`, `POST /student/documents/:reqId/upload`, `POST /student/documents/submit-dp04`, blob download.
- `/student/agreements` (`StudentAgreementsPage.tsx:17-331`, guarded by `StepLockGuard(DP06)`) — `GET /student/agreements`, `POST /student/agreements/:id/sign`, PDF blob.
- `/student/policies` (`StudentPoliciesPage.tsx:15-251`) — `GET /student/policies`, `POST /student/policies/:id/acknowledge` (UI locks derived from `/student/onboarding`).
- `/student/records` (`StudentRecordsPage.tsx:43-207`) — `GET /student/records` + authorized PDF/document blob downloads.
- `/student/notifications` (`StudentNotificationsPage.tsx:11-88`) — `GET/PATCH/POST /student/notifications*`.
- `/student/support` (`StudentSupportPage.tsx:24-271`) — `GET/POST /student/support*` (multipart attachment).
- `/student/exit-request` (`StudentExitRequestPage.tsx:16-196`) — `GET/POST /student/exit-request`, PDF blob.
- `/student/settings` (`StudentSettingsPage.tsx:20-251`) — Password/email update + `POST /auth/revoke-sessions`.

### Admin Portal Routes (`AdminLayout.tsx`)
- `/admin/dashboard` (`AdminDashboardPage.tsx:91-488`) — `GET /admin/dashboard`.
- `/admin/candidates` (`AllCandidatesPage.tsx:68-731`) — `GET /admin/candidates`, activate/deactivate/revoke.
- `/admin/candidates/create` (`CreateCandidatePage.tsx:58-362`) — `POST /admin/candidates`, `send-invitation`.
- `/admin/candidates/:uid` (`CandidateDetailPage.tsx:71-716` + `CandidateOnboardingTabs.tsx:37-395`) — Profile edit, account actions, onboarding review (`approve`, `request-correction`, `hold`, `waive`).
- `/admin/departments` (`DepartmentsPage.tsx:28+`) — CRUD + archive.
- `/admin/batches` (`BatchesPage.tsx:32+`) — CRUD + archive + candidate assignment.
- `/admin/onboarding-setup` (`OnboardingSetupCenterPage.tsx:50-397`) — 8-template draft/approve, workflow activation, unfinished candidate migration.
- `/admin/onboarding` (`OnboardingManagementPage.tsx:49-226`) — Onboarding overview (`GET /admin/onboarding`).
- `/admin/offer-letters` (`OfferLettersPage.tsx:24-799`) — Eligible-candidates dropdown, draft/issue/revise/revoke/deduplicate, PDF preview.
- `/admin/onboarding-tasks` & `/admin/workflows` (`WorkflowsPage.tsx:26-539`) — Workflow builder, publish, duplicate, archive, assign.
- `/admin/documents` (`DocumentsVerificationPage.tsx:39-617`) — Split-screen queue with search, status pills, candidate/type/batch filters, preview, verify/reject/reupload/waive.
- `/admin/agreements` (`AgreementsPage.tsx:23-318`) — Templates, publish, assign, signed PDF download.
- `/admin/policies` (`PoliciesPage.tsx:19+`) — Policy CRUD, publish, archive.
- `/admin/email-management` (`EmailManagementPage.tsx:51-481`) — Email status, event toggles, templates, test email, outbox logs, retry/process.
- `/admin/support-tickets` (`AdminSupportTicketsPage.tsx:22+`) — Ticket queue, replies, internal notes, attachments.
- `/admin/reminders` (`AutomatedRemindersPage.tsx:13-145`) — Rules, manual run, job history.
- `/admin/records` (`AdminRecordsVaultPage.tsx:27+`) — 8-folder candidate vault, ZIP export/download.
- `/admin/reports` (`ReportsAnalyticsPage.tsx:55-222`) — Funnel analytics & CSV export.
- `/admin/exit-management` (`ExitManagementPage.tsx:17-233`) — Exit clearance checklist & PDF.
- `/admin/privacy-requests`, `/admin/roles-permissions`, `/admin/system-health`, `/admin/readiness` (`PrivacyAndOpsPages.tsx:15-273`).
- `/admin/audit-logs` (`AuditLogsPage.tsx:16+`), `/admin/company-settings` (`CompanySettingsPage.tsx:17-252`), `/admin/system-settings` (`SystemSettingsPage.tsx:13-182`), `/admin/account-settings` & `/admin/notifications` (`AdminAccountSettingsPage.tsx:13-141`).
