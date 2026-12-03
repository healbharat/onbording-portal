# 05 — Firebase & Firestore Data Model

> **NoSQL Note:** Cloud Firestore is a schemaless **NoSQL document database**, not a relational RDBMS. Relationships below represent logical document ID references (`uid`, `candidateUid`, `departmentId`, `batchId`, `assignmentId`, `documentId`, `ticketId`) enforced in backend application code rather than database foreign-key constraints.

`VERIFIED IN SOURCE` from `firestore.rules`, `firestore.indexes.json`, `shared/src/*Types.ts`, and `backend/src/routes/*` + `services/*`.

---

## 1. Firebase Services Usage

| Service | Used? | Details |
|---|---|---|
| Firebase Authentication | Yes | Email/password sign-in, email verification, password resets, custom claim `role: 'ADMIN' \| 'STUDENT'`, session revocation (`revokeRefreshTokens`). |
| Cloud Firestore | Yes | Primary database via `firebase-admin` (`preferRest: true` in prod, `firebase.ts:129-131`). Client writes denied (`allow write: if false`). |
| Firebase Hosting | Yes | Serves `frontend/dist` with SPA rewrite `** -> /index.html` (`firebase.json:6-18`). |
| Firebase Cloud Storage | No | `storage.rules` exists at repo root, but Supabase private storage is used to stay on Firebase Spark Free Plan (`.env.example:14`). |
| Firebase Realtime Database | No | Not used. |

---

## 2. Complete Firestore Collection Inventory (33 Collections)

| Collection | Doc ID Convention | Purpose | Client Read Rule (`firestore.rules`) |
|---|---|---|---|
| `users` | `{uid}` | Auth metadata, `role`, `accountStatus`, `emailVerified`, `mustChangePassword`, `profileCompleted`, `accountSetupStatus` | `isOwner(uid) \|\| isAdmin()` |
| `candidates` | `{uid}` | Candidate profile (`HB-CAN-YYYY-NNNNNN`), personal/academic/address/bank/admin info (`internalNotes`), `onboardingStatus`, `progressPercentage` | `isOwner(uid) \|\| isAdmin()` |
| `departments` | `{deptId}` | Organizational departments (`name`, `code`, `status`) | `isAuthenticated()` |
| `batches` | `{batchId}` | Cohort batches linked to `departmentId` (`name`, `code`, dates, `status`) | `isAuthenticated()` |
| `companySettings` | `default` | Legal name, LLPIN, registered address, email/website, branding | `true` (public) |
| `notifications` | `{notificationId}` | In-app notifications (`recipientUid`, `type`, `title`, `message`, `read`, `actionUrl`) | `isAdmin() \|\| recipientUid == auth.uid` |
| `onboardingSetup` | `default` | Setup Center state (`status`, 8 template drafts/approvals for DP02–DP10) | Default deny (`false`) |
| `workflows` | `{workflowId}` | Onboarding workflow templates (`HB-DEFAULT-DP` or custom, `status`, `steps[]`) | `isAuthenticated()` |
| `workflowVersions` | `{workflowId}_v{N}` | Immutable published snapshots of workflows | `isAuthenticated()` |
| `workflowAssignments` | `{assignmentId}` | Candidate's active/superseded workflow assignment (`candidateUid`, `progressPercentage`, `currentProcessCode`, `status`) | `isAdmin() \|\| isCandidateRecordOwner()` |
| `candidateTasks` | `{taskId}` | Individual DP01–DP10 task instances (`candidateUid`, `assignmentId`, `processCode`, `status`, `dependsOn`, `order`) | `isAdmin() \|\| isCandidateRecordOwner()` |
| `offerLetters` | `{offerId}` | Candidate offer letters (`offerReferenceNumber`, `status`, `currentVersion`, `storagePath`, `documentSha256`) | `isAdmin() \|\| isCandidateRecordOwner()` |
| `offerLocks` | `{candidateUid}` | Atomic transaction lock preventing duplicate active offers (`offerRoutes.ts:302`) | Default deny (`false`) |
| `offerVersions` | `{offerId}_v{N}` | Immutable snapshot of prior offer version before revision (`offerRoutes.ts:496`) | Default deny (`false`) |
| `offerAcceptances` | `{offerId}` | Candidate's offer acceptance record (`acceptedAt`, `signatureName`, `acceptancePdfPath`) | `isAdmin() \|\| isCandidateRecordOwner()` |
| `policies` | `{policyId}` | Company guidelines, terms, exit policies (`category`, `status`, `version`, `contentSha256`) | `isAuthenticated()` |
| `policyVersions` | `{policyId}_v{N}` | Published policy snapshots | `isAuthenticated()` |
| `policyAcceptances` | `{acceptanceId}` | Student policy acknowledgements (`DP02`, `DP08`) | `isAdmin() \|\| isCandidateRecordOwner()` |
| `termsAcceptances` | `{acceptanceId}` | Student Terms & Conditions acceptances (`DP03`) | `isAdmin() \|\| isCandidateRecordOwner()` |
| `documentRequirements` | `{reqId}` | Mandatory/optional upload definitions (`PASSPORT_PHOTO`, `IDENTITY_PROOF`, custom) | `isAuthenticated()` |
| `documents` | `{docId}` | Latest metadata for each student requirement upload (`status`, `scanStatus`, `storagePath`, `currentVersion`) | `isAdmin() \|\| isCandidateRecordOwner()` |
| `documentVersions` | `{versionId}` | Immutable upload version history (`documentId`, `version`, `storagePath`, `sha256`) | `isAdmin() \|\| isCandidateRecordOwner()` |
| `documentVerifications` | `{verifId}` | Admin review decisions (`VERIFIED`, `REJECTED`, `REUPLOAD_REQUIRED`, `WAIVED`, `remarks`) | `isAdmin() \|\| isCandidateRecordOwner()` |
| `agreementTemplates` | `{templateId}` | NDA & Internship Agreement templates (`agreementType`, `bodyHtml`, `status`, `version`) | `isAuthenticated()` |
| `candidateAgreements` | `{agrId}` | Assigned candidate agreements (`DP06`, `DP07`, `renderedContent`, `status`, `signedPdfPath`) | `isAdmin() \|\| isCandidateRecordOwner()` |
| `signatures` | `{sigId}` | Typed/drawn e-signature metadata (`signedName`, `ipAddress`, `userAgent`, `documentSha256`) | `isAdmin() \|\| isCandidateRecordOwner()` |
| `declarations` | `{declId}` | DP09 Final Candidate Declaration & generated PDF path | `isAdmin() \|\| isCandidateRecordOwner()` |
| `onboardingApprovals` | `{approvalId}` | DP10 Final HR Approval & Joining Confirmation record | `isAdmin() \|\| isCandidateRecordOwner()` |
| `generatedRecords` | `{recordId}` | Phase 2 generated record index (declared in rules) | `isAdmin() \|\| isCandidateRecordOwner()` |
| `exitRequests` | `{exitId}` | Withdrawal / internship exit requests, checklist items, clearance PDF | `isAdmin() \|\| isCandidateRecordOwner()` |
| `supportTickets` | `{ticketId}` | Student helpdesk tickets (`HB-TKT-YYYY-NNNNNN`, `status`, `attachmentPath`) | `isAdmin() \|\| requesterUid == auth.uid` |
| `ticketMessages` | `{msgId}` | Ticket replies including admin-only `isInternalNote` messages | `isAdmin()` only |
| `privacyRequests` | `{reqId}` | Data export / deletion / account closure requests (`legalHold`) | `isAdmin() \|\| isCandidateRecordOwner()` |
| `exportJobs` | `{jobId}` | Admin Records Vault ZIP export job status & storage path | `isAdmin()` |
| `documentVerificationTokens` | `{token}` | Public QR verification tokens (`sha256`, `documentType`, `revoked`, PII-free) | `false` (backend only) |
| `emailTemplates` | `{eventKey}` | 22 customizable email templates | `isAdmin()` |
| `emailLogs` | `{logId}` | Outbox & delivery log (`status`, `idempotencyKey`, `retryCount`, `provider`) | `isAdmin()` |
| `notificationSettings` | `default` | Global per-event email enable/disable flags | Default deny (`false`) |
| `reminderRules` | `{reminderType}` | Automated reminder rules (`enabled`, `delayHours`, `frequencyHours`) | `isAdmin()` |
| `reminderJobs` | `{jobId}` | Reminder cycle execution logs | `isAdmin()` |
| `rolesPermissions` | `{roleId}` | Seeded admin sub-role definitions (informational; not enforced in middleware) | `isAdmin()` |
| `auditLogs` | `{logId}` | Immutable security & compliance audit trail | `false` (backend only) |
| `accountInvitations` | `{inviteId}` | Invitation tracking & 60s resend rate-limit metadata | `false` (backend only) |
| `candidateCounters` / `ticketCounters` | `{year}` | Atomic sequential ID counters (`HB-CAN-YYYY-NNNNNN`, `HB-TKT-YYYY-NNNNNN`) | `false` (backend only) |
| `systemSettings` | `default` | Retention days, upload/security settings | `false` (backend only) |

---

## 3. Logical Relationships Diagram (Firestore NoSQL)

```mermaid
erDiagram
  users ||--|| candidates : "uid == uid"
  departments ||--o{ batches : "departmentId"
  departments ||--o{ candidates : "departmentId"
  batches ||--o{ candidates : "batchId"
  candidates ||--o{ workflowAssignments : "candidateUid"
  workflows ||--o{ workflowAssignments : "workflowId"
  workflowAssignments ||--o{ candidateTasks : "assignmentId"
  candidates ||--o| offerLocks : "candidateUid"
  candidates ||--o{ offerLetters : "candidateUid"
  offerLetters ||--o{ offerVersions : "offerId"
  offerLetters ||--o| offerAcceptances : "offerId"
  documentRequirements ||--o{ documents : "requirementId"
  documents ||--o{ documentVersions : "documentId"
  documents ||--o{ documentVerifications : "documentId"
  agreementTemplates ||--o{ candidateAgreements : "templateId"
  candidateAgreements ||--o| signatures : "agreementId"
  policies ||--o{ policyAcceptances : "policyId"
  policies ||--o{ termsAcceptances : "policyId"
  candidates ||--o{ declarations : "candidateUid"
  candidates ||--o{ onboardingApprovals : "candidateUid"
  candidates ||--o{ exitRequests : "candidateUid"
  candidates ||--o{ supportTickets : "requesterUid"
  supportTickets ||--o{ ticketMessages : "ticketId"
  candidates ||--o{ privacyRequests : "candidateUid"
  candidates ||--o{ emailLogs : "candidateUid"
  candidates ||--o{ notifications : "recipientUid"
```

---

## 4. Composite Indexes (`firestore.indexes.json:1-166`)

20 composite indexes are defined across `candidates` (4), `auditLogs` (2), `notifications` (2), `batches` (1), `candidateTasks` (2), `documents` (2), `documentVerifications` (1), `offerLetters` (1), `candidateAgreements` (1), `supportTickets` (1), `ticketMessages` (1), `emailLogs` (1), and `privacyRequests` (1). Note: Some multi-filter queries (e.g., `workflowAssignments` by `candidateUid` + `status`) rely on single-field indexes or in-memory filtering in the backend (`VERIFIED IN SOURCE`).
