# 10 — Deployment & Infrastructure Architecture

`VERIFIED IN SOURCE` and `VERIFIED IN LIVE ENVIRONMENT` (`heal-bharat-workdesk.web.app` and `heal-bharat-workdesk-backend.onrender.com/api/v1/health`).

---

## 1. Production Topology

```mermaid
flowchart LR
  Users["Admin & Student Browsers"] -->|HTTPS| FH["Firebase Hosting\nheal-bharat-workdesk.web.app\n(frontend/dist SPA)"]
  Users -->|Firebase Auth SDK| FA["Firebase Authentication\n(Project: heal-bharat-workdesk)"]
  FH -.->|VITE_API_BASE_URL| Render
  Users -->|HTTPS REST /api/v1 + Bearer Token| Render["Render Web Service (Docker: node:22-alpine)\nheal-bharat-workdesk-backend.onrender.com"]

  Render -->|firebase-admin (preferRest)| FS[("Cloud Firestore\n(Spark Free Plan)")]
  Render -->|verifyIdToken| FA
  Render -->|HTTPS + Service Role Key| Supa[("Supabase Storage\n(workdesk-private)")]
  Render -->|HTTPS Port 443| Email["Email Provider\n(Apps Script Webhook / Brevo / Resend)"]
  Cron["External Scheduler (Optional)"] -->|POST /internal/scheduler/run-reminders\nx-scheduler-secret| Render
```

---

## 2. Hosting, Build & Runtime Configuration

- **Source Control**: GitHub `https://github.com/healbharat/onbording-portal` (`main` branch). No `.github/workflows/*` or `render.yaml` files exist in the repository (`VERIFIED IN SOURCE`).
- **Frontend Hosting (`firebase.json:6-18`, `frontend/.env.production:1-3`)**:
  - Built via `npm run build --workspace=frontend` (`tsc -b && vite build`) into `frontend/dist`.
  - Deployed to Firebase Hosting (`heal-bharat-workdesk.web.app`) with SPA rewrite `** -> /index.html`.
  - Production API target: `VITE_API_BASE_URL=https://heal-bharat-workdesk-backend.onrender.com/api/v1`.
- **Backend Container (`backend/Dockerfile:1-29`)**:
  - Multi-stage `node:22-alpine` build compiling `@workdesk/shared` and `@workdesk/backend`, copying `backend/assets` (including `canva-offer-template.pdf`), exposing port `5000`, and running `node backend/dist/server.js`.
- **Firebase Admin Credentials (`backend/src/config/firebase.ts:44-131`)**:
  - Resolution order: existing app -> emulator -> `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY` -> `GOOGLE_APPLICATION_CREDENTIALS` / `/etc/secrets/firebase-admin.json` -> `applicationDefault()`.

---

## 3. Environment Variable Names (`backend/.env.example`, `env.ts`, `frontend/.env.example`)

- **Backend**: `NODE_ENV`, `PORT`, `APP_BASE_URL`, `CORS_ORIGIN`, `GOOGLE_APPLICATION_CREDENTIALS`, `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `FIREBASE_AUTH_EMULATOR_HOST`, `FIRESTORE_EMULATOR_HOST`, `STORAGE_PROVIDER`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET`, `TEMP_PASSWORD_EXPIRY_HOURS`, `REQUIRE_MFA_FOR_ADMINS_IN_PROD`, `INITIAL_ADMIN_EMAIL`, `INITIAL_ADMIN_PASSWORD`, `EMAIL_PROVIDER`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`, `EMAIL_FROM_NAME`, `EMAIL_WEBHOOK_SECRET`, `BREVO_API_KEY`, `RESEND_API_KEY`, `GMAIL_WEBHOOK_URL`, `GMAIL_WEBHOOK_SECRET`, `MALWARE_SCANNER_URL`, `MALWARE_SCANNER_SECRET`, `ALLOW_BUILTIN_SCANNER_ONLY`, `SCHEDULER_SECRET`.
- **Frontend**: `VITE_API_BASE_URL`, `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_USE_FIREBASE_EMULATORS`.

---

## 4. Health, Readiness, Background Jobs & Render Free Considerations

- **Health & Readiness**: `GET /api/v1/health` (static `200 OK`) and `GET /api/v1/ready` (checks Firestore `companySettings` read + storage status, returns `503` on DB failure).
- **Render Free Tier Constraints**:
  1. Outbound SMTP ports `465`/`587` are blocked on Render Free instances; HTTPS email APIs (`GMAIL_WEBHOOK`, `BREVO_API`, `RESEND`) must be used.
  2. No in-process cron/worker loop runs in `server.ts`. Reminder cycles require an external scheduler calling `POST /api/v1/internal/scheduler/run-reminders` (`x-scheduler-secret`), and email outbox retries require manual `POST /api/v1/admin/email-outbox/process`.
  3. Cold starts occur after idle periods on Render Free instances.
