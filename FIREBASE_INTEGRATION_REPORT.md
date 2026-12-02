# Heal Bharat WorkDesk — Live Firebase Integration Report

**Date:** 2026-12-02  
**Firebase Project:** `heal-bharat-workdesk` (Project Number: `46960919506`)  
**Storage Bucket:** `heal-bharat-workdesk.firebasestorage.app`  
**Workspace:** `C:\onbording-portal`

---

## 1. Configuration Completed

| File | Purpose | Status |
| --- | --- | --- |
| [.firebaserc](file:///C:/onbording-portal/.firebaserc) | Sets default Firebase CLI project to `heal-bharat-workdesk` | Configured |
| [frontend/.env](file:///C:/onbording-portal/frontend/.env) | Live Firebase Web SDK config (`VITE_FIREBASE_*`), `VITE_API_BASE_URL=http://localhost:5000/api/v1`, `VITE_USE_FIREBASE_EMULATORS=false` | Configured |
| [backend/.env](file:///C:/onbording-portal/backend/.env) | Live `FIREBASE_PROJECT_ID=heal-bharat-workdesk`, `FIREBASE_STORAGE_BUCKET=heal-bharat-workdesk.firebasestorage.app`, empty emulator hosts, empty `INITIAL_ADMIN_EMAIL` / `INITIAL_ADMIN_PASSWORD` | Configured |
| [frontend/src/lib/firebase.ts](file:///C:/onbording-portal/frontend/src/lib/firebase.ts) | Removed hardcoded demo fallback config values (`demo-api-key` / `000000000000`) so the app uses `import.meta.env.VITE_FIREBASE_*` directly | Updated |

---

## 2. Live Firebase Verification Results

| Check | Command / Method | Result |
| --- | --- | --- |
| Firebase CLI & Project Access | `firebase --version` (`15.37.0`) & `firebase projects:list` | **Passed** — `heal-bharat-workdesk` (`46960919506`) accessible |
| Application Default Credentials (ADC) | `gcloud auth application-default print-access-token` & `gcloud auth application-default set-quota-project heal-bharat-workdesk` | **Passed** — ADC active with quota project set to `heal-bharat-workdesk` |
| Cloud Firestore Database | `firebase firestore:databases:list --project heal-bharat-workdesk` | **Passed** — `(default)` `STANDARD` `FIRESTORE_NATIVE` database active |
| Firestore Security Rules & Indexes | `firebase deploy --only firestore:rules,firestore:indexes --project heal-bharat-workdesk` | **Passed** — `firestore.rules` compiled & released; `firestore.indexes.json` deployed |
| Backend Admin SDK -> Firestore | `adminDb.collection('companySettings').doc('default').get()` | **Passed** — Connected to live Firestore (`companySettings/default exists: false`) |
| Backend Admin SDK -> Auth | `adminAuth.listUsers(1)` | **Passed** — Connected to live Firebase Auth (`user count sample: 0`) |
| Firebase Storage Rules Deploy | `firebase deploy --only firestore:rules,firestore:indexes,storage --project heal-bharat-workdesk` | **Blocked** — Storage has not been initialized in Firebase Console yet (`firebasestorage.googleapis.com` was enabled, but bucket setup requires Console activation) |

---

## 3. Build, Lint, Typecheck & Test Verification

Executed `npm run typecheck; npm run lint; npm run test; npm run build` after updating `frontend/src/lib/firebase.ts`:

- **Typecheck:** Passed (`@workdesk/shared`, `@workdesk/backend`, `@workdesk/frontend`)
- **Lint:** Passed (0 errors, 0 warnings across `backend` and `frontend`)
- **Tests:** 22/22 passed (`@workdesk/shared` 10/10, `@workdesk/backend` 10/10, `@workdesk/frontend` 2/2 — mocked/unit test suite)
- **Production Build:** Passed (`shared`, `backend`, `frontend`)

---

## 4. Remaining Manual Steps (Required Before Live E2E Testing)

1. **Initialize Firebase Storage:**
   - Open <https://console.firebase.google.com/project/heal-bharat-workdesk/storage> and click **Get Started** to provision the `heal-bharat-workdesk.firebasestorage.app` bucket.
   - Then deploy Storage security rules:
     ```powershell
     firebase deploy --only storage --project heal-bharat-workdesk
     ```

2. **Enable Email/Password Authentication:**
   - Open **Firebase Console -> Authentication -> Sign-in method** for `heal-bharat-workdesk` and enable **Email/Password** (and configure MFA for Admin accounts as required).

3. **Provision Initial Admin User:**
   - Set `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD` locally in [backend/.env](file:///C:/onbording-portal/backend/.env) (do not commit `.env`).
   - Run:
     ```powershell
     npm run seed:admin --workspace=backend
     ```
