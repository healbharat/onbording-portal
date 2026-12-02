# Database Schema — Heal Bharat WorkDesk (Cloud Firestore)

All documents use server-generated ISO-8601 UTC timestamps and are validated via `@workdesk/shared` Zod schemas. Direct client writes are disabled in `firestore.rules`.

## Core Collections (Phase 1)
- `users/{uid}` — Auth-synced user record (`uid`, `email`, `role`, `accountStatus`, `accountSetupStatus`, `emailVerified`, `firstLoginCompleted`, `mustChangePassword`, `profileCompleted`).
- `candidates/{uid}` — Candidate profile (`candidateId` `HB-CAN-YYYY-000001`, `personalInformation`, `addressInformation`, `educationalInformation`, `professionalInformation`, `emergencyContact`, `administrativeInformation`, `profileCompletionPercentage`, `profileStatus`, `onboardingStatus`).
- `departments/{id}` · `batches/{id}` · `companySettings/default` · `systemSettings/default`
- `notifications/{id}` · `auditLogs/{id}` · `accountInvitations/{id}` · `candidateCounters/{year}`

## Onboarding & Document Collections (Phase 2)
- `workflows/{id}` & `workflowVersions/{id}_v{n}` — Versioned DP01–DP10 workflow definitions.
- `workflowAssignments/{id}` & `candidateTasks/{id}` — Candidate-specific workflow instances and DP01–DP10 tasks.
- `offerLetters/{id}` & `offerAcceptances/{id}` — Offer drafts/issued offers and immutable acceptance records.
- `policies/{id}`, `policyVersions/{id}_v{n}`, `policyAcceptances/{id}`, `termsAcceptances/{id}`.
- `documentRequirements/{id}`, `documents/{id}`, `documentVersions/{id}`, `documentVerifications/{id}`.
- `agreementTemplates/{id}`, `candidateAgreements/{id}`, `signatures/{id}`.
- `declarations/{id}`, `onboardingApprovals/{id}`.

## Operations, Vault, Support & Exit Collections (Phase 3)
- `exportJobs/{id}` — Async streaming ZIP export jobs with 24h expiry & SHA-256.
- `documentVerificationTokens/{token}` — Cryptographic QR verification tokens.
- `emailTemplates/{eventKey}` & `emailLogs/{id}` — 22 email templates and delivery audit logs.
- `reminderRules/{reminderType}` & `reminderJobs/{id}` — Automated reminder rules and execution history.
- `exitRequests/{id}` — Exit & clearance records with 8-item checklist and exit acknowledgement PDF.
- `supportTickets/{id}`, `ticketMessages/{id}`, `ticketCounters/{year}` — Support tickets (`HB-TKT-YYYY-000001`).
- `privacyRequests/{id}` — DPDP-aligned data access, correction, and deletion requests with legal hold.
- `rolesPermissions/{id}` — Internal sub-admin permission matrix.
