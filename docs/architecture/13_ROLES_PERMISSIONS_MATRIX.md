# 13 — Roles & Permissions Matrix

`VERIFIED IN SOURCE` from `shared/src/constants.ts:1`, `backend/src/middleware/auth.ts:23-116`, `frontend/src/components/auth/RouteGuards.tsx:18-62`, `firestore.rules`, and `backend/src/routes/reportsAndSystemRoutes.ts:498-554`.

---

## 1. Actually Supported Runtime Roles

Only **two** runtime roles are enforced across Firebase Custom Claims, Backend RBAC (`requireRole`), and Frontend Route Guards:
1. **`ADMIN`** (HR / Company Administrator; provisioned via `npm run seed:admin` -> `backend/src/scripts/provisionAdmin.ts`).
2. **`STUDENT`** (Candidate / Intern; created by Admin via `POST /admin/candidates` — there is **no public Sign Up**).
3. *(Unauthenticated)* **Public / Anonymous**: Limited to login/password-reset/email-verify pages, `GET /company/public-settings`, `GET /verify/document/:token`, and `POST /verify/document/:token/check-hash`.

> **Important Note on Sub-Roles (`PLANNED / NOT IMPLEMENTED` for enforcement):** `rolesPermissions` collection (`reportsAndSystemRoutes.ts:498-554`) seeds 4 descriptive profiles (`SUPER_ADMIN`, `HR_MANAGER`, `DOCUMENT_REVIEWER`, `COMPLIANCE_AUDITOR`) and `UserRecord.permissions?: string[]` exists in `shared/src/types.ts:29`, **but `requireRole('ADMIN')` grants all authenticated `ADMIN` users identical full access**. There is no granular permission middleware or role-assignment API.

---

## 2. RBAC Matrix

| Capability / Module | Public | `STUDENT` (Setup Incomplete) | `STUDENT` (Setup Complete) | `ADMIN` |
|---|---|---|---|---|
| Login (`/admin/login`, `/student/login`) | Yes | Yes | Yes | Yes |
| Public QR Document Verification (`/verify/document/:token`) | Yes | Yes | Yes | Yes |
| Account Setup (`/student/setup/*`, `/auth/sync-*`, `/student/profile/submit`) | No | **Yes** | Redirected to Dashboard | No |
| Student Dashboard, Profile, Notifications | No | Blocked (`403 SETUP_INCOMPLETE`) | **Own records only** | No (uses Admin portal) |
| DP01 Offer Letter View / Accept / Decline | No | Blocked | **Own offer only** | Create, Issue, Revise, Revoke, View All |
| DP02 / DP03 / DP08 Policies & Terms | No | Blocked | **Acknowledge if step unlocked** | Create, Edit, Publish, Archive |
| DP04 Document Upload / Re-upload | No | Blocked | **Upload if `DP04` unlocked & doc not `VERIFIED`** | View Queue, Download, Verify/Reject/Waive |
| DP05 Document Verification | No | Blocked (`403`) | Blocked (`403`) | **Yes** |
| DP06 NDA & DP07 Internship Signing | No | Blocked | **Sign if step unlocked** | Create, Publish, Assign, Download PDF |
| DP09 Final Declaration & DP10 Approval | No | Blocked | Submit DP09 (`DP09` unlocked); View DP10 | **Approve / Request Correction / Hold / Waive** |
| Support Tickets & Exit / Withdrawal | No | Blocked | Own tickets/exit; internal notes hidden | All tickets (incl. internal notes), Exit clearance |
| Privacy Requests (Export / Deletion) | No | Blocked | Create & view own | View all & process (with `legalHold` check) |
| Candidate Provisioning, Depts, Batches, Setup Center, Email/Reminders, Vault, Reports, System Settings | No | Blocked (`403`) | Blocked (`403`) | **Full Access** |
| Direct Firestore Client Writes | Denied | Denied | Denied | Denied (Backend Admin SDK only) |
| Direct Supabase Storage Access | Denied | Denied | Denied | Denied (Backend Service Role only) |
