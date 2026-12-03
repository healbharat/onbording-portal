# 01 — System Overview

**Project:** Heal Bharat WorkDesk  
**Company:** Heal Bharat Services LLP  
**Frontend URL:** `https://heal-bharat-workdesk.web.app` (`VERIFIED IN LIVE ENVIRONMENT`)  
**Backend URL:** `https://heal-bharat-workdesk-backend.onrender.com` (`VERIFIED IN LIVE ENVIRONMENT`)  
**Repository:** `C:\onbording-portal` (`https://github.com/healbharat/onbording-portal`)

---

## 1. Purpose & Scope

Heal Bharat WorkDesk is a full-stack, role-separated **Candidate & Intern Onboarding Portal** built as an npm workspace monorepo (`shared`, `backend`, `frontend`). It manages the complete lifecycle from Admin candidate provisioning and mandatory 4-step student account setup through the strict sequential **DP01–DP10** onboarding workflow, private identity document verification, electronic agreement signing, offer letter PDF generation, transactional email notifications, digital records vaulting, support ticketing, exit clearance, and privacy/GDPR-style deletion requests.

---

## 2. High-Level Architectural Pattern

- **Frontend SPA (`frontend/`)**: React 19 + TypeScript + Vite single-page application hosted on **Firebase Hosting** (`firebase.json:6-18`). Uses **Firebase Auth Client SDK** (`frontend/src/lib/firebase.ts:15`) strictly for authentication (sign-in, password reset, email verification, ID token retrieval). **Firestore Client SDK (`db`) is initialized (`firebase.ts:16`) but never imported or queried by any frontend page** (`VERIFIED IN SOURCE`). All application data flows through the backend REST API (`/api/v1`).
- **Backend API (`backend/`)**: Express.js 4 + TypeScript server (`backend/src/server.ts`, `backend/src/app.ts`) deployed as a containerized Node 22 service (`backend/Dockerfile`) on **Render**. Acts as the sole authoritative write gateway and policy enforcement engine (RBAC, DP01–DP10 dependency locking, Sharp image sanitization, `pdf-lib` PDF generation, and transactional email dispatch).
- **Shared Package (`shared/`)**: `@workdesk/shared` workspace exporting canonical TypeScript interfaces, Zod schemas, state-transition helpers, DP01–DP10 workflow definitions, and sanitization utilities consumed by both `backend` and `frontend`.
- **Database & Auth (`Firebase Spark Free Plan`)**:
  - **Firebase Authentication**: Identity provider + custom claims (`role: 'ADMIN' | 'STUDENT'`).
  - **Cloud Firestore**: NoSQL document database accessed via `firebase-admin` (`preferRest: true` in production, `backend/src/config/firebase.ts:129-131`). Client writes are universally denied (`firestore.rules`).
- **Private Object Storage (`Supabase Storage`)**: Private bucket `workdesk-private` accessed **only** by the backend using `SUPABASE_SERVICE_ROLE_KEY` (`backend/src/services/storageService.ts:46-145`). Used instead of Firebase Cloud Storage so Firebase remains on the Spark Free Plan (`backend/.env.example:14`).
- **Transactional Email (`emailService.ts`)**: Supports HTTPS APIs (`GMAIL_WEBHOOK` via Google Apps Script, `BREVO_API`, `RESEND`) and SMTP (`GMAIL`, `SMTP`, `ZOHO_SMTP`, `BREVO`) with Firestore `emailLogs` outbox, idempotency keys, and retry backoff.

---

## 3. Overall System Architecture Diagram

```mermaid
flowchart LR
  subgraph Clients["User Browsers"]
    SB["Student Browser"]
    AB["Admin Browser"]
    PB["Public Verifier Browser"]
  end

  subgraph FirebaseEdge["Firebase (Client & Hosting)"]
    FH["Firebase Hosting\n(heal-bharat-workdesk.web.app)\nSPA + Assets"]
    FA["Firebase Auth\n(Email/Password + ID Tokens)"]
  end

  subgraph RenderBackend["Render Container (Node 22 + Express)"]
    API["Express API (/api/v1)\nHelmet, CORS, RateLimit, Auth/RBAC"]
    WF["Workflow Engine (DP01-DP10)\n+ Onboarding Setup"]
    PDF["PDF Engine (pdf-lib)\n+ 6-Page Canva Template"]
    SHARP["Sharp JPEG Sanitizer\n+ Magic-Byte / AV Scanner"]
    MAIL["Email Outbox Dispatcher\n+ Reminder Service"]
  end

  subgraph DataAndExternal["Managed Data & External Services"]
    FS[("Cloud Firestore\n(Admin SDK, preferRest)")]
    SBucket[("Supabase Private Storage\n(workdesk-private bucket)")]
    EP["HTTPS Email Provider\n(Apps Script / Brevo / Resend / SMTP)"]
  end

  SB & AB & PB -->|HTTPS| FH
  SB & AB -->|Sign-In / Token Refresh| FA
  SB & AB & PB -->|REST + Bearer ID Token| API

  API --> WF & PDF & SHARP & MAIL
  API & WF & MAIL -->|firebase-admin| FS
  API -->|verifyIdToken| FA
  PDF & SHARP -->|Service Role Key| SBucket
  MAIL -->|HTTPS / SMTP| EP
```

---

## 4. Verification Legend Used Across This Audit

| Status Tag | Meaning |
|---|---|
| `VERIFIED IN SOURCE` | Directly observed in `C:\onbording-portal` source files and tests. |
| `VERIFIED IN LIVE ENVIRONMENT` | Observed live at `heal-bharat-workdesk.web.app` / `heal-bharat-workdesk-backend.onrender.com` (`/api/v1/health`). |
| `IMPLEMENTED BUT NOT LIVE-TESTED` | Implemented in source code with unit/integration tests, not exercised end-to-end on live production in this audit. |
| `CONFIGURATION REQUIRED` | Depends on runtime environment variables or Admin Setup Center activation in production. |
| `PLANNED / NOT IMPLEMENTED` | Types, schemas, or UI placeholders exist, but enforcement or automation is absent. |
