# 15 — Complete Architecture Summary

**Heal Bharat WorkDesk** (`C:\onbording-portal`) is a production-deployed, monorepo-structured onboarding and compliance platform for **Heal Bharat Services LLP**.

- **Frontend (`@workdesk/frontend`)**: React 19 + TypeScript + Vite + React Query + Tailwind CSS SPA on **Firebase Hosting** (`https://heal-bharat-workdesk.web.app`). Uses Firebase Auth strictly for identity/ID tokens and communicates exclusively with the `/api/v1` REST backend (zero direct Firestore client queries).
- **Backend (`@workdesk/backend`)**: Node 22 + Express 4 + TypeScript Docker container on **Render** (`https://heal-bharat-workdesk-backend.onrender.com`). Enforces Helmet, CORS allowlisting, rate limiting, Firebase ID token verification with revocation checks, RBAC (`ADMIN` / `STUDENT`), 4-step mandatory student setup gating, strict `DP01–DP10` dependency locking, `pdf-lib` Canva-overlay PDF generation, Sharp JPEG sanitization, and transactional email outbox dispatching.
- **Shared (`@workdesk/shared`)**: Canonical TypeScript types, Zod schemas, `DP01–DP10` constants, dependency-cycle validators, and HTML/CSV sanitizers.
- **Data & Storage**: **Cloud Firestore** (33 collections, client writes denied in `firestore.rules`, 20 composite indexes) via `firebase-admin`, paired with **Supabase Private Storage** (`workdesk-private` bucket via `SUPABASE_SERVICE_ROLE_KEY`) to remain within the Firebase Spark Free Plan.
- **Email & Automation**: Firestore `emailLogs` outbox with idempotency keys, `oobCode` redaction, and multi-provider support (`GMAIL_WEBHOOK`, `BREVO_API`, `RESEND`, and Nodemailer SMTP). Automated reminders expose an external scheduler webhook (`POST /api/v1/internal/scheduler/run-reminders`).

For the full consolidated report and complete Mermaid diagram suite, see:
- [HEAL_BHARAT_WORKDESK_ARCHITECTURE_MASTER_REPORT.md](file:///C:/onbording-portal/HEAL_BHARAT_WORKDESK_ARCHITECTURE_MASTER_REPORT.md)
- [HEAL_BHARAT_WORKDESK_ARCHITECTURE_DIAGRAMS.mmd](file:///C:/onbording-portal/HEAL_BHARAT_WORKDESK_ARCHITECTURE_DIAGRAMS.mmd)
