# Heal Bharat WorkDesk

Enterprise Candidate Onboarding & Management Portal for **Heal Bharat Services LLP** (LLPIN: `ACR-1569`, Official Website: https://healbharatservices.com).

## Overview (Phase 1)

Heal Bharat WorkDesk is a Workday-inspired enterprise HR onboarding and candidate management platform built with:

- **Frontend:** React 19, Vite, TypeScript, Tailwind CSS, Shadcn-style UI components, Lucide React, React Router, React Hook Form, Zod, TanStack Query, Recharts
- **Backend:** Node.js, Express.js, TypeScript, Firebase Admin SDK, Helmet, CORS, Express Rate Limit, REST API (`/api/v1`)
- **Shared:** `@workdesk/shared` TypeScript interfaces, Zod schemas, status transition guards, and profile completion calculator
- **Firebase Services:** Firebase Authentication, Cloud Firestore, Firebase Cloud Storage, Firebase Hosting

## Project Folder Structure

```text
c:\onbording-portal
├── package.json
├── firebase.json
├── firestore.rules
├── firestore.indexes.json
├── storage.rules
├── README.md
├── PHASE_1_COMPLETION_REPORT.md
├── shared/
│   ├── package.json
│   ├── tsconfig.json
│   ├── src/
│   │   ├── constants.ts
│   │   ├── types.ts
│   │   ├── schemas.ts
│   │   ├── utils.ts
│   │   └── index.ts
│   └── tests/
│       └── shared.test.ts
├── backend/
│   ├── package.json
│   ├── tsconfig.json
│   ├── .env.example
│   ├── src/
│   │   ├── config/
│   │   │   ├── env.ts
│   │   │   └── firebase.ts
│   │   ├── middleware/
│   │   │   ├── auth.ts
│   │   │   ├── errorHandler.ts
│   │   │   ├── requestContext.ts
│   │   │   └── validate.ts
│   │   ├── services/
│   │   │   ├── auditService.ts
│   │   │   ├── candidateIdService.ts
│   │   │   ├── companySettingsService.ts
│   │   │   ├── emailService.ts
│   │   │   └── notificationService.ts
│   │   ├── routes/
│   │   │   ├── adminCandidateRoutes.ts
│   │   │   ├── authRoutes.ts
│   │   │   ├── batchRoutes.ts
│   │   │   ├── companyRoutes.ts
│   │   │   ├── dashboardAndAuditRoutes.ts
│   │   │   ├── departmentRoutes.ts
│   │   │   └── studentProfileRoutes.ts
│   │   ├── scripts/
│   │   │   └── provisionAdmin.ts
│   │   ├── app.ts
│   │   └── server.ts
│   └── tests/
│       └── api.test.ts
└── frontend/
    ├── package.json
    ├── tsconfig.json
    ├── vite.config.ts
    ├── vitest.config.ts
    ├── tailwind.config.js
    ├── .env.example
    ├── index.html
    ├── src/
    │   ├── components/
    │   │   ├── auth/RouteGuards.tsx
    │   │   └── ui/ (Button, Input, Select, Textarea, Card, Badge, Dialog, Skeleton, EmptyState, PageHeader, StatusBadge, CompanyFooter)
    │   ├── context/AuthContext.tsx
    │   ├── layouts/ (AdminLayout.tsx, StudentLayout.tsx, StudentSetupLayout.tsx)
    │   ├── lib/ (api.ts, firebase.ts, utils.ts)
    │   ├── pages/
    │   │   ├── admin/ (AdminDashboardPage, AllCandidatesPage, CreateCandidatePage, CandidateDetailPage, DepartmentsPage, BatchesPage, AuditLogsPage, CompanySettingsPage, AdminAccountSettingsPage)
    │   │   ├── auth/ (LoginPage, ForgotPasswordPage, ResetPasswordPage, StatusPages)
    │   │   ├── shared/ (UpcomingModulePage)
    │   │   └── student/ (VerifyEmailStepPage, ChangePasswordStepPage, ProfileWizardStepPage, StudentDashboardPage, StudentProfilePage, StudentSettingsPage, StudentNotificationsPage)
    │   ├── App.tsx
    │   └── main.tsx
    └── tests/
        ├── setup.ts
        └── ui.test.tsx
```

## Setup & Installation

### 1. Install Dependencies

```bash
npm install
npm run build --workspace=shared
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` in both `backend/` and `frontend/`:

- `backend/.env.example` -> `backend/.env`
- `frontend/.env.example` -> `frontend/.env`

#### Backend Environment Variables

| Variable | Description |
| --- | --- |
| `NODE_ENV` | `development` or `production` |
| `PORT` | Express API port (default `5000`) |
| `CORS_ORIGIN` | Allowed frontend origin(s), comma-separated |
| `FIREBASE_PROJECT_ID` | Firebase Project ID |
| `GOOGLE_APPLICATION_CREDENTIALS` | Path to service account JSON (optional if using individual keys or emulators) |
| `FIREBASE_CLIENT_EMAIL` | Service account client email |
| `FIREBASE_PRIVATE_KEY` | Service account private key |
| `STORAGE_PROVIDER` | External object storage provider (`none` or `supabase`, default `none` for Firebase Spark Free Plan) |
| `SUPABASE_URL` | Supabase project URL (required when `STORAGE_PROVIDER=supabase`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key (required when `STORAGE_PROVIDER=supabase`) |
| `SUPABASE_STORAGE_BUCKET` | Private Supabase Storage bucket name (default `workdesk-private`) |
| `FIREBASE_AUTH_EMULATOR_HOST` | Emulator host e.g. `127.0.0.1:9099` (leave blank in prod) |
| `FIRESTORE_EMULATOR_HOST` | Emulator host e.g. `127.0.0.1:8080` (leave blank in prod) |
| `TEMP_PASSWORD_EXPIRY_HOURS` | Temporary credential expiry policy in hours (default `72`) |
| `REQUIRE_MFA_FOR_ADMINS_IN_PROD` | Enforce MFA for admins when `NODE_ENV=production` (`true`) |
| `INITIAL_ADMIN_EMAIL` | Used once by `npm run seed:admin` |
| `INITIAL_ADMIN_PASSWORD` | Used once by `npm run seed:admin` |

#### Frontend Environment Variables

| Variable | Description |
| --- | --- |
| `VITE_API_BASE_URL` | Backend API base URL (default `http://localhost:5000/api/v1`) |
| `VITE_FIREBASE_API_KEY` | Firebase Web API Key |
| `VITE_FIREBASE_AUTH_DOMAIN` | Firebase Auth Domain |
| `VITE_FIREBASE_PROJECT_ID` | Firebase Project ID |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Firebase Messaging Sender ID |
| `VITE_FIREBASE_APP_ID` | Firebase App ID |
| `VITE_USE_FIREBASE_EMULATORS` | Set `true` for local Firebase Emulator Suite |

> **Firebase Spark Free Plan Mode:** Firebase Cloud Storage is intentionally disabled so the project stays 100% on the Firebase Spark Free Plan (Auth + Firestore + Hosting). Generated PDFs (Offer Letters, Offer Acknowledgements, Signed Agreements, Onboarding Completion Certificates, Exit Acknowledgements) are generated on-demand and streamed directly for download without storing files or Base64 in Firestore. File uploads (candidate documents, profile photos, ticket attachments) are gracefully disabled until `STORAGE_PROVIDER=supabase` is configured.

### 3. Provision the First Administrator

There is no public administrator registration. Provision the first admin securely via:

```bash
# Ensure INITIAL_ADMIN_EMAIL and INITIAL_ADMIN_PASSWORD are set in backend/.env
npm run seed:admin
```

### 4. Run Locally

```bash
# Start both backend and frontend in development mode
npm run dev
```

### 5. Deploy Firebase Rules & Indexes

```bash
firebase deploy --only firestore:rules,firestore:indexes,storage
```

## API Endpoints (`/api/v1`)

### Authentication
- `GET /api/v1/auth/me` — Get current user, candidate profile, and setup step
- `POST /api/v1/auth/first-login` — Record login timestamps and first-login audit event
- `POST /api/v1/auth/sync-email-verification` — Verify email status from Firebase Auth
- `POST /api/v1/auth/complete-password-change` — Verify recent auth/token update and clear `mustChangePassword`
- `POST /api/v1/auth/sync-email-change` — Sync updated email from Firebase Auth
- `POST /api/v1/auth/revoke-sessions` — Revoke all refresh tokens for current user

### Admin Candidate Management
- `POST /api/v1/admin/candidates` — Create candidate account + `HB-CAN-YYYY-000001` ID + rollback on failure
- `GET /api/v1/admin/candidates` — Search, filter, sort, and paginate candidates
- `GET /api/v1/admin/candidates/:uid` — Get full candidate details
- `PATCH /api/v1/admin/candidates/:uid` — Update administrative info, department, batch, designation, internal notes
- `POST /api/v1/admin/candidates/:uid/activate` — Activate account
- `POST /api/v1/admin/candidates/:uid/deactivate` — Disable account and revoke sessions
- `POST /api/v1/admin/candidates/:uid/reset-password` — Set temporary password or generate reset link
- `POST /api/v1/admin/candidates/:uid/send-invitation` — Create invitation record (honest SMTP status)
- `POST /api/v1/admin/candidates/:uid/revoke-sessions` — Revoke candidate sessions
- `GET /api/v1/admin/candidates/:uid/activity` — View candidate audit timeline

### Student Profile & Dashboard
- `GET /api/v1/student/profile` — Get student's own profile (internal notes omitted)
- `POST /api/v1/student/profile/save-draft` — Save profile draft during setup wizard
- `POST /api/v1/student/profile/submit` — Submit completed profile & unlock dashboard (`LOCKED` -> `AWAITING_ASSIGNMENT`)
- `PATCH /api/v1/student/profile` — Update allowed profile fields after completion
- `GET /api/v1/student/profile/progress` — Get profile completion percentage & status
- `GET /api/v1/student/dashboard` — Get student dashboard (guarded by setup completion)

### Departments, Batches, Company Settings, Dashboard & Audit
- `GET/POST/PATCH/DELETE /api/v1/admin/departments` + `POST /api/v1/admin/departments/:id/archive`
- `GET/POST/PATCH /api/v1/admin/batches` + `POST .../archive`, `.../assign-candidates`, `.../remove-candidates`
- `GET /api/v1/company/public-settings`
- `GET/PATCH /api/v1/admin/company-settings`
- `GET /api/v1/admin/dashboard`
- `GET /api/v1/admin/audit-logs`
- `GET/PATCH /api/v1/student/notifications` + `POST /api/v1/student/notifications/read-all`
- `GET/PATCH /api/v1/admin/notifications`

## Running Tests & Builds

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```

## Phase 2 Modules & Usage

Phase 2 extends **Heal Bharat WorkDesk** with the complete **DP01–DP10 Enterprise Onboarding & Document Management System**:

### Admin Phase 2 Routes
- `/admin/workflows` — Dynamic Workflow Builder (create, edit, duplicate, publish, archive, circular dependency validation, default DP01–DP10 template, assign to candidates/departments/batches).
- `/admin/onboarding` — Real-time Onboarding Management Dashboard (14 KPIs, progress tracking, current DP stage, DP10 Final HR Approval).
- `/admin/offer-letters` — Offer Letter Management (generate PDF drafts from verified candidate data, upload custom PDFs, issue, revise, revoke, extend expiry).
- `/admin/policies` — Versioned Company Policies, Terms & Conditions, and Exit Policies.
- `/admin/documents` — Split-screen Document Verification Workspace (queue, secure PDF/image preview, approve/reject/re-upload/waive, requirement configurator).
- `/admin/agreements` — NDA & Internship Agreement template builder, variable interpolation, candidate assignment, and signed PDF retrieval.

### Student Phase 2 Routes
- `/student/onboarding` & `/student/onboarding/tasks/:taskId` — Vertical DP01–DP10 task stepper, locked prerequisites, DP08 formal withdrawal, DP09 Final Candidate Declaration, and Onboarding Completion screen.
- `/student/offer-letter` — View offer PDF, accept (generates acceptance acknowledgement PDF) or decline.
- `/student/policies` — Review and acknowledge DP02 Company Guidelines, DP03 Terms & Conditions, and DP08 Exit Policy.
- `/student/documents` — DP04 Mandatory Document Upload (magic-byte validation, malware scan, versioning, re-upload on rejection).
- `/student/agreements` — DP06 NDA & DP07 Internship Agreement electronic signing (typed legal name or drawn signature canvas, signed PDF generation).
- `/student/records` — Personal Records Center with category filters and authorized downloads.

## Phase 3 Modules, Security & Deployment Documentation

- **Digital Records Vault:** `/admin/records` (8-folder archive + streaming ZIP export)
- **QR Document Verification:** `/verify/document/:token`
- **Email Management & Reminders:** `/admin/email-management`, `/admin/reminders`
- **Exit & Clearance Management:** `/admin/exit-management`, `/student/exit-request`
- **Help & Support Tickets:** `/admin/support-tickets`, `/student/support`
- **Reports, Privacy & Ops:** `/admin/reports`, `/admin/privacy-requests`, `/admin/system-settings`, `/admin/system-health`, `/admin/readiness`

### Documentation Index
- [FINAL_PROJECT_REPORT.md](./FINAL_PROJECT_REPORT.md)
- [PHASE_3_COMPLETION_REPORT.md](./PHASE_3_COMPLETION_REPORT.md)
- [SECURITY_AUDIT_REPORT.md](./SECURITY_AUDIT_REPORT.md)
- [PRODUCTION_DEPLOYMENT_GUIDE.md](./PRODUCTION_DEPLOYMENT_GUIDE.md)
- [FIREBASE_SETUP_GUIDE.md](./FIREBASE_SETUP_GUIDE.md)
- [BACKUP_AND_RECOVERY_GUIDE.md](./BACKUP_AND_RECOVERY_GUIDE.md)
- [API_DOCUMENTATION.md](./API_DOCUMENTATION.md)
- [DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md)
- [ADMIN_USER_GUIDE.md](./ADMIN_USER_GUIDE.md)
- [STUDENT_USER_GUIDE.md](./STUDENT_USER_GUIDE.md)
- [PRODUCTION_READINESS_CHECKLIST.md](./PRODUCTION_READINESS_CHECKLIST.md)
