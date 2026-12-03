# 07 — Complete DP01–DP10 Onboarding Workflow

`VERIFIED IN SOURCE` from `shared/src/phase2Constants.ts:133-256`, `backend/src/services/workflowEngineService.ts`, `backend/src/services/onboardingSetupService.ts`, `backend/src/routes/offerRoutes.ts`, `policyAndTermsRoutes.ts`, `documentRoutes.ts`, `agreementRoutes.ts`, and `workflowRoutes.ts`.

---

## 1. Prerequisites & Auto-Assignment

- **One-Time Setup Center (`onboardingSetupService.ts:485-523`)**: Admin must approve all 8 templates (`DP02, DP03, DP04, DP06, DP07, DP08, DP09, DP10`) and activate the standard workflow (`HB-DEFAULT-DP`).
- **Auto-Assignment (`onboardingSetupService.ts:609-682`)**: Triggered automatically when Admin **issues** an Offer Letter (`POST /admin/offer-letters/:id/issue`) and defensively on acceptance (`offerRoutes.ts:903`). Assigns `HB-DEFAULT-DP` (`DP01` = `NOT_STARTED`, `DP02–DP10` = `LOCKED`), assigns published `NDA` (`DP06`) and `INTERNSHIP_AGREEMENT` (`DP07`), and ensures default document requirements (`PASSPORT_PHOTO`, `IDENTITY_PROOF`).
- **Existing / Unfinished Students (`onboardingSetupService.ts:684-837`)**: Admin can click **Migrate Unfinished Candidates** (`POST /admin/onboarding-setup/migrate-unfinished`) to backfill missing workflows, mark `DP01` complete if an `offerAcceptance` already exists, unlock stuck steps (e.g., `DP03`), and assign missing agreements.

---

## 2. Step-by-Step DP01–DP10 Specification

| Code | Title | Actor | Depends On | UI Route | Backend Endpoint | Record Created/Updated | Next Unlock |
|---|---|---|---|---|---|---|---|
| **DP01** | Offer Letter Review & Acceptance | Student | `[]` | `/student/offer-letter` | `POST /student/offer-letter/:id/respond` | `offerAcceptances/{id}`, `offerLetters/{id}` (`ACCEPTED`) | Unlocks `DP02` |
| **DP02** | Company Guidelines Acknowledgement | Student | `DP01` | `/student/policies` | `POST /student/policies/:id/acknowledge` | `policyAcceptances/{id}` | Unlocks `DP03` |
| **DP03** | Terms & Conditions Acceptance | Student | `DP02` | `/student/policies` | `POST /student/policies/:id/acknowledge` | `termsAcceptances/{id}` | Unlocks `DP04` |
| **DP04** | Mandatory Document Upload | Student | `DP03` | `/student/documents` | `POST /student/documents/:reqId/upload` + `POST /student/documents/submit-dp04` | `documents/{docId}`, `documentVersions/{vN}` | Unlocks `DP05` |
| **DP05** | Document Verification | Admin | `DP04` | `/admin/documents` | `POST /admin/documents/:docId/verify` | `documentVerifications/{id}`, `documents/{docId}` | Unlocks `DP06` when all mandatory docs `VERIFIED`/`WAIVED` |
| **DP06** | Confidentiality & NDA Agreement | Student | `DP05` | `/student/agreements` | `POST /student/agreements/:agrId/sign` | `signatures/{sigId}`, `candidateAgreements/{agrId}` | Unlocks `DP07` |
| **DP07** | Internship Agreement Signing | Student | `DP06` | `/student/agreements` | `POST /student/agreements/:agrId/sign` | `signatures/{sigId}`, `candidateAgreements/{agrId}` | Unlocks `DP08` |
| **DP08** | Internship Completion & Exit Policy | Student | `DP07` | `/student/policies` | `POST /student/policies/:id/acknowledge` | `policyAcceptances/{id}` | Unlocks `DP09` |
| **DP09** | Final Candidate Declaration | Student | `DP08` | `/student/onboarding` | `POST /student/onboarding/declaration` | `declarations/{id}` + PDF | Unlocks `DP10` |
| **DP10** | Final HR Approval & Joining Confirmation | Admin | `DP09` | `/admin/candidates/:uid` | `POST /admin/onboarding/:uid/approve` | `onboardingApprovals/{id}` + PDF, `candidates.onboardingStatus='COMPLETED'` | Journey complete |

---

## 3. Strict Sequencing & Bypass Prevention

- **Backend Enforcement (`workflowEngineService.ts:317-391`)**:
  - `assertStudentStepUnlocked(uid, processCode)` rejects missing assignments (`403 STEP_LOCKED`), `ADMIN`-owned steps (`403 FORBIDDEN`), or `LOCKED`/unsatisfied-dependency tasks (`403 STEP_LOCKED` with `requiredStep`, `currentStep`, `redirectRoute`).
  - Generic `POST /student/onboarding/tasks/:taskId/submit` (`workflowRoutes.ts:1122-1132`) explicitly rejects dedicated task types (`OFFER_ACCEPTANCE`, `DOCUMENT_UPLOAD`, `AGREEMENT_SIGNATURE`, `DECLARATION`) so students cannot bypass real submissions.
  - `DP10` (`workflowRoutes.ts:578-765`) validates all mandatory tasks, accepted offer, verified/waived mandatory documents, signed agreements, and `DP09` declaration before issuing final approval.
- **Known Gaps (`VERIFIED IN SOURCE`)**:
  - `documentRoutes.ts:555, 768` uses `assertStudentStepUnlockedIfAssigned('DP04')`, allowing uploads/submit if no workflow assignment exists yet.
  - `workflowRoutes.ts:1012-1047` (`/tasks/:taskId/start`) does not check `responsibleParty !== 'ADMIN'`.

---

## 4. Diagrams

### Complete DP01–DP10 Workflow & State Machine

```mermaid
flowchart LR
  Setup["Admin Setup Center\n(8 Approved Templates + Activated)"] -->|Offer Issued| Assign["Auto-Assign HB-DEFAULT-DP\n+ NDA & Internship Agreements"]
  Assign --> DP01["DP01: Offer Acceptance\n(Student)"]
  DP01 --> DP02["DP02: Guidelines\n(Student)"]
  DP02 --> DP03["DP03: Terms & Conditions\n(Student)"]
  DP03 --> DP04["DP04: Document Upload\n(Student)"]
  DP04 --> DP05["DP05: Doc Verification\n(Admin)"]
  DP05 -->|Re-upload / Reject| DP04
  DP05 -->|All Mandatory Verified| DP06["DP06: NDA Signing\n(Student)"]
  DP06 --> DP07["DP07: Internship Agreement\n(Student)"]
  DP07 --> DP08["DP08: Exit Policy\n(Student)"]
  DP08 --> DP09["DP09: Final Declaration\n(Student)"]
  DP09 -->|Request Correction| DP09
  DP09 --> DP10["DP10: Final HR Approval\n(Admin)"]
  DP10 --> Done["COMPLETED\n(100% Progress)"]
```

### Onboarding Status State Machine

```mermaid
stateDiagram-v2
  [*] --> LOCKED : Account Created (Setup Pending)
  LOCKED --> AWAITING_ASSIGNMENT : Profile Submitted
  AWAITING_ASSIGNMENT --> NOT_STARTED : Workflow Assigned (Offer Issued)
  NOT_STARTED --> IN_PROGRESS : First Task Started / Completed
  IN_PROGRESS --> UNDER_REVIEW : DP04 or DP09 Submitted
  UNDER_REVIEW --> ACTION_REQUIRED : Doc Rejected / Re-upload / Correction Requested
  ACTION_REQUIRED --> IN_PROGRESS : Student Resubmits
  UNDER_REVIEW --> COMPLETED : DP10 Final HR Approval
  IN_PROGRESS --> DECLINED : Offer Declined
  IN_PROGRESS --> WITHDRAWN : Student Withdrawal / Exit Request
```

### Admin vs Student Swimlane Sequence

```mermaid
sequenceDiagram
  actor Admin
  participant Portal as Express Backend + Firestore
  actor Student

  Admin->>Portal: Create Candidate + Approve Setup + Issue Offer
  Portal-->>Student: Welcome Email + Offer Letter Email
  Student->>Portal: Verify Email -> Change Password -> Submit Profile
  Student->>Portal: DP01 Accept Offer -> DP02 Guidelines -> DP03 Terms
  Student->>Portal: DP04 Upload JPEG <= 50KB & Submit
  Portal-->>Admin: Documents Submitted Notification & Email
  Admin->>Portal: DP05 Verify All Mandatory Documents
  Portal-->>Student: Verification Completed Email (DP06 Unlocked)
  Student->>Portal: DP06 Sign NDA -> DP07 Sign Internship -> DP08 Exit Policy -> DP09 Declaration
  Portal-->>Admin: Final Declaration Submitted Email
  Admin->>Portal: DP10 Final HR Approval & Joining Confirmation
  Portal-->>Student: Approval Email + Completion PDF
```
