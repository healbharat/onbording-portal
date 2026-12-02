# Heal Bharat WorkDesk — Phase 3 Implementation Plan

## 1. Phase 1 & Phase 2 Implementation Audit Findings
- **Placeholder Modules Remaining:**
  - Admin: `/admin/email-management`, `/admin/support-tickets`, `/admin/records`, `/admin/reports`, `/admin/exit-management`, `/admin/roles-permissions`, `/admin/system-settings`.
  - Student: `/student/support`, plus missing `/student/exit-request` and public `/verify/document/:token`.
- **Bundle & Performance Gaps:**
  - `App.tsx` eagerly imports all admin and student pages, causing a 1.37 MB single JS bundle in Vite production build. Route-level `React.lazy` code splitting is needed.
- **Security & Compliance Gaps Identified:**
  - `emailService.ts` is a stub; needs real `nodemailer` SMTP/Brevo/Zoho provider with HTML escaping and delivery status tracking.
  - `storageService.ts` malware scan only checks EICAR/PE headers; needs configurable external ClamAV/scanner integration with fail-closed production mode.
  - CSV export in `AllCandidatesPage.tsx` does not sanitize formula-injection prefixes (`=`, `+`, `-`, `@`).
  - `pdfService.ts` lacks QR authenticity tokens, page numbers, and exit clearance PDFs.
  - Missing scheduled reminder engine, privacy/DPDP data request workflows, support ticket system, and production deployment artifacts (`Dockerfile`, `.dockerignore`).

## 2. Phase 3 Implementation Scope
1. **Shared (`@workdesk/shared`):** Phase 3 constants, types, Zod schemas, CSV formula sanitization, HTML escaping utilities.
2. **Database & Storage:** `firestore.rules`, `storage.rules`, `firestore.indexes.json` updated for all Phase 3 collections and private paths.
3. **Backend Services & APIs:**
   - Digital Records Vault & async streaming ZIP export (`archiver`)
   - QR Document Authenticity Verification (`/api/v1/verify/document/:token`)
   - Email Management & Template Engine (`nodemailer`, 22 templates, delivery logs, webhooks)
   - Automated Reminder Engine (Cloud Scheduler-compatible endpoint + admin rules & retry)
   - Exit & Clearance Management (checklist, handover, exit acknowledgement PDF)
   - Help & Support Ticket System (`HB-TKT-YYYY-000001`, threads, attachments, internal notes)
   - Reports & Analytics (server-side aggregation, formula-safe CSV)
   - System Settings, Privacy Requests, Roles & Permissions, Health/Readiness, Production Readiness Checklist
4. **Frontend:** Lazy-loaded routes, all Admin & Student Phase 3 pages, updated sidebars.
5. **DevOps, Testing & Docs:** `Dockerfile`, `.dockerignore`, updated `.env.example`, Phase 3 tests, security audit report, and complete final documentation suite.
