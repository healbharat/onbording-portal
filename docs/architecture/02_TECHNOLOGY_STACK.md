# 02 — Technology Stack & Repository Structure

All versions below are `VERIFIED IN SOURCE` from `package.json`, `shared/package.json`, `backend/package.json`, `frontend/package.json`, and `backend/Dockerfile`.

---

## 1. Monorepo Configuration

- **Package Manager / Workspaces**: npm workspaces (`package.json:6-10`) with three packages: `shared`, `backend`, `frontend`.
- **Runtime Requirement**: Node.js `>=20.0.0` (`package.json:24-26`); production Docker image uses `node:22-alpine` (`backend/Dockerfile:1,16`).
- **Root Scripts (`package.json:11-20`)**: `dev`, `dev:backend`, `dev:frontend`, `build`, `typecheck`, `lint`, `test`, `seed:admin`.

---

## 2. Technology Stack & Exact Versions

### Shared (`@workdesk/shared` v1.0.0)
| Package | Version | Purpose |
|---|---|---|
| `typescript` | `^5.7.3` | Shared types, constants, utilities |
| `zod` | `^3.24.2` | Canonical request/domain validation schemas |
| `vitest` | `^3.0.5` | Unit testing |

### Frontend (`@workdesk/frontend` v1.0.0)
| Package | Version | Purpose |
|---|---|---|
| `react` / `react-dom` | `^19.0.0` | UI library |
| `react-router-dom` | `^7.2.0` | Client-side routing & protected route wrappers |
| `@tanstack/react-query` | `^5.66.0` | Server-state caching, polling, invalidation |
| `firebase` | `^11.3.1` | Firebase Auth client SDK (`db` initialized, unused) |
| `react-hook-form` | `^7.54.2` | Form state management |
| `@hookform/resolvers` | `^3.10.0` | Zod integration for forms |
| `zod` | `^3.24.2` | Client-side validation |
| `recharts` | `^2.15.1` | Admin dashboard & analytics charts |
| `lucide-react` | `^0.475.0` | Iconography |
| `tailwindcss` | `^3.4.17` | Utility-first styling (`postcss` `^8.5.2`, `autoprefixer` `^10.4.20`) |
| `class-variance-authority`, `clsx`, `tailwind-merge` | `^0.7.1`, `^2.1.1`, `^3.0.1` | Component variant & class composition |
| `vite` / `@vitejs/plugin-react` | `^7.x` (built with `vite v7.3.8`) / `^4.3.4` | Bundler & dev proxy |
| `vitest`, `@testing-library/react`, `jsdom` | `^3.0.5`, `^16.2.0`, `^26.0.0` | Frontend unit/UI testing |

### Backend (`@workdesk/backend` v1.0.0)
| Package | Version | Purpose |
|---|---|---|
| `express` | `^4.21.2` | HTTP server & `/api/v1` REST routing |
| `firebase-admin` | `^13.1.0` | Firebase Auth verification, custom claims, Firestore Admin SDK |
| `zod` | `^3.24.2` | Request body & query validation |
| `helmet` | `^8.0.0` | HTTP security headers (`crossOriginResourcePolicy: 'cross-origin'`) |
| `cors` | `^2.8.5` | Origin allowlist enforcement |
| `express-rate-limit` | `^7.5.0` | Global `/api/v1` & public QR verification rate limiting |
| `multer` | `^2.5.0` | In-memory multipart file uploads (50 KB / 5 MB / 10 MB) |
| `sharp` | `^0.35.6` | Server-side JPEG decoding, resize, re-encoding & EXIF stripping |
| `pdf-lib` | `^1.17.1` | Offer letter (6-page Canva overlay) & compliance PDF generation |
| `qrcode` | `^1.5.4` | QR code generation for public document verification |
| `archiver` | `^8.0.0` | ZIP archive generation for Admin Records Vault exports |
| `nodemailer` | `^10.6.2` | SMTP email transport (`GMAIL`, `SMTP`, `ZOHO_SMTP`, `BREVO`) |
| `dotenv` | `^16.4.7` | Environment variable loading |
| `tsx` | `^4.19.2` | Dev watch & admin seed script execution |
| `vitest`, `supertest` | `^3.0.5`, `^7.0.0` | Backend API & workflow integration testing |

---

## 3. Repository Directory Tree

```text
C:\onbording-portal
├── package.json
├── firebase.json                     # Hosting, Firestore rules/indexes, Emulators
├── firestore.rules                   # Client read rules + deny-all client writes
├── firestore.indexes.json            # 20 composite Firestore indexes
├── storage.rules                     # Legacy Firebase Storage rules (unused; Supabase used)
├── shared/
│   ├── package.json
│   ├── src/
│   │   ├── index.ts
│   │   ├── constants.ts              # Roles, statuses, password policy
│   │   ├── types.ts                  # Phase 1 types (User, Candidate, Dept, Batch)
│   │   ├── schemas.ts                # Phase 1 Zod schemas
│   │   ├── utils.ts                  # Setup step & transition helpers
│   │   ├── phase2Constants.ts        # DP01-DP10 task definitions, 50KB/JPEG defaults
│   │   ├── phase2Types.ts            # Workflows, Offers, Docs, Agreements, Audit
│   │   ├── phase2Schemas.ts
│   │   ├── phase2Utils.ts            # DFS cycle check, dependency & progress helpers
│   │   ├── phase3Constants.ts        # Email event keys, reminder types, ticket statuses
│   │   ├── phase3Types.ts            # Support tickets, email logs, privacy, roles
│   │   ├── phase3Schemas.ts
│   │   └── phase3Utils.ts            # Safe template rendering, HTML escape, CSV sanitize
│   └── tests/ (3 files, 10 tests)
├── backend/
│   ├── Dockerfile                    # Multi-stage node:22-alpine build
│   ├── .env.example                  # Env var contract
│   ├── assets/
│   │   └── canva-offer-template.pdf  # 6-page A4 Canva Offer Letter base PDF
│   ├── src/
│   │   ├── server.ts                 # HTTP listener entry point
│   │   ├── app.ts                    # Express app, middleware, /api/v1 router mount
│   │   ├── config/
│   │   │   ├── env.ts                # Typed env loader & provider checks
│   │   │   └── firebase.ts           # firebase-admin init (cert / file / emulator)
│   │   ├── middleware/
│   │   │   ├── auth.ts               # authenticate, requireRole, requireSetupComplete
│   │   │   ├── errorHandler.ts       # AppError, Multer, Zod, Firebase Auth mapper
│   │   │   ├── requestContext.ts     # x-request-id correlation
│   │   │   └── validate.ts           # validateBody, validateQuery
│   │   ├── routes/ (17 route modules)
│   │   ├── services/ (11 service modules)
│   │   ├── scripts/
│   │   │   └── provisionAdmin.ts     # Initial admin seeder
│   │   └── utils/ (errors.ts, response.ts)
│   └── tests/ (6 files, 27 tests)
└── frontend/
    ├── package.json
    ├── vite.config.ts                # /api -> localhost:5000 dev proxy
    ├── src/
    │   ├── main.tsx
    │   ├── App.tsx                   # Lazy routes + QueryClient + AuthProvider
    │   ├── context/AuthContext.tsx   # Firebase Auth listener + /auth/me hydration
    │   ├── components/
    │   │   ├── auth/RouteGuards.tsx  # ProtectedRoute (role + setup gating)
    │   │   ├── student/StepLockGuard.tsx # DP-step lock guard
    │   │   └── ui/                   # Reusable UI primitives + CompanyFooter
    │   ├── hooks/useStorageStatus.ts
    │   ├── layouts/                  # AdminLayout, StudentLayout, StudentSetupLayout
    │   ├── lib/                      # api.ts, firebase.ts, imageCompression.ts, utils.ts
    │   └── pages/
    │       ├── auth/                 # LoginPage, ForgotPassword, ResetPassword, StatusPages
    │       ├── public/               # VerifyDocumentPage
    │       ├── student/              # 4 setup pages + 10 portal pages
    │       └── admin/                # 25 admin management pages/components
    └── tests/ (1 file, 10 tests)
```
