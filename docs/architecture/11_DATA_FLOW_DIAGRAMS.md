# 11 — Complete Data Flow Diagrams (Level 0, Level 1, Level 2)

`VERIFIED IN SOURCE` — No direct student access to Supabase Storage; all privileged operations traverse the Express API (`/api/v1`).

---

## 1. Level 0 Context Diagram

```mermaid
flowchart LR
  Admin["HR / Admin"] -->|HTTPS| System(("Heal Bharat\nWorkDesk\nPlatform"))
  Student["Student / Candidate"] -->|HTTPS| System
  Verifier["Public QR Verifier"] -->|HTTPS| System
  System <-->|Auth + NoSQL| Firebase[("Firebase Auth &\nCloud Firestore")]
  System <-->|Private Files| Supabase[("Supabase Storage\n(workdesk-private)")]
  System -->|Transactional Email| EmailProvider["HTTPS Email Provider"]
```

---

## 2. Level 1 System Data Flow Diagram

```mermaid
flowchart TB
  Admin["Admin Browser"]
  Student["Student Browser"]
  Public["Public Verifier"]

  P1["1.0 Identity & Setup\n(Firebase Auth + /auth/* + /student/profile/*)"]
  P2["2.0 Admin Provisioning & Setup\n(/admin/candidates, /departments, /batches, /onboarding-setup)"]
  P3["3.0 Offer & DP01-DP10 Engine\n(/offer-letters, /policies, /agreements, /onboarding)"]
  P4["4.0 Private Document Pipeline\n(/documents/* + Sharp Sanitizer)"]
  P5["5.0 Support, Exit, Vault & Privacy\n(/support, /exit-request, /records, /privacy-requests)"]
  P6["6.0 Notifications, Email Outbox & QR\n(/email-*, /reminders, /verify/document)"]

  D1[("Firestore: users, candidates, depts, batches")]
  D2[("Firestore: offers, workflows, tasks, policies, agreements, docs")]
  D3[("Firestore: tickets, exits, records, auditLogs, emailLogs, tokens")]
  S1[("Supabase Private Bucket (workdesk-private)")]

  Admin -->|Auth + Requests| P2 & P3 & P4 & P5 & P6
  Student -->|Auth + Setup| P1
  Student -->|Onboarding Actions| P3 & P4 & P5
  Public -->|QR Token| P6

  P1 <--> D1
  P2 <--> D1 & D2
  P3 <--> D2 & D3
  P4 <--> D2
  P4 <-->|Service Role Key| S1
  P5 <--> D3
  P5 <-->|Service Role Key| S1
  P6 <--> D3
```

---

## 3. Level 2 Data Flow Diagrams

### Level 2A: Account Creation, Email Invitation, First Login & Profile Submission

```mermaid
flowchart LR
  A["Admin"] -->|POST /admin/candidates| C1["Create Auth User + Candidate ID"]
  C1 -->|Write| FS1[("users, candidates, accountInvitations")]
  C1 -->|Queue| C2["Email Outbox Dispatcher"]
  C2 -->|HTTPS| S["Student Inbox"]
  S -->|Sign In| FA["Firebase Auth"]
  FA -->|ID Token| C3["POST /auth/first-login\nVerify Email -> Change Password"]
  C3 -->|POST /student/profile/submit| C4["Complete Profile (100%)"]
  C4 -->|Update| FS1
  C4 -->|Notify + Email| C2
```

### Level 2B: Offer Issuance, DP01–DP10, Document Verification, Signing & Exit/Support

```mermaid
flowchart TB
  Iss["Admin Issues Offer\n(POST /admin/offer-letters/:id/issue)"] --> Auto["Auto-Assign HB-DEFAULT-DP\n+ NDA & Internship Agreements"]
  Auto --> DP01["DP01: Offer Acceptance"]
  DP01 --> DP023["DP02 Guidelines -> DP03 Terms"]
  DP023 --> DP04["DP04: JPEG <= 50KB Upload\n-> Sharp EXIF Strip -> Supabase"]
  DP04 --> DP05["DP05: Admin Doc Verification\n(Approve / Reject / Re-upload)"]
  DP05 -->|Verified| DP067["DP06 NDA -> DP07 Internship Agreement\n(E-Sign + pdf-lib PDF -> Supabase)"]
  DP067 --> DP089["DP08 Exit Policy -> DP09 Declaration PDF"]
  DP09 --> DP10["DP10: Final HR Approval & Completion PDF"]
  DP089 -.->|Optional| Exit["Exit Request / Withdrawal\n& Clearance PDF"]
  DP01 -.->|Anytime| Tkt["Support Tickets & Notifications"]
```
