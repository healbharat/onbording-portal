# 06 — Supabase Private Document Storage Architecture

`VERIFIED IN SOURCE` from `backend/src/services/storageService.ts`, `backend/src/routes/documentRoutes.ts`, `backend/src/routes/offerRoutes.ts`, `backend/src/routes/agreementRoutes.ts`, `backend/src/routes/workflowRoutes.ts`, `backend/src/routes/exitManagementRoutes.ts`, `backend/src/routes/supportTicketRoutes.ts`, `backend/src/routes/recordsVaultRoutes.ts`, and `frontend/src/lib/imageCompression.ts`.

---

## 1. Why Supabase Private Storage Is Used

- Firebase remains on the **Spark Free Plan** (`Auth + Firestore` only, `backend/.env.example:13-18`).
- Private binary files (identity documents, offer PDFs, signed agreements, declarations, completion letters, exit acknowledgements, support attachments, and Records Vault ZIP exports) are stored in a **private Supabase Storage bucket** (`SUPABASE_STORAGE_BUCKET=workdesk-private`).
- **Backend-Only Access**: The frontend never receives `SUPABASE_SERVICE_ROLE_KEY`, never receives signed Supabase URLs, and never calls Supabase directly. All uploads and downloads are proxied through authenticated `/api/v1` endpoints (`storageService.ts:46-145`).

---

## 2. Storage Provider Selection & Runtime Behavior (`storageService.ts`)

| Environment / Config | Provider Class | Behavior |
|---|---|---|
| `NODE_ENV === 'test'` | `TestMemoryStorageProvider` | In-memory `Map<string, StoredFile>` for deterministic Vitest runs |
| `STORAGE_PROVIDER=supabase` + `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` | `SupabaseStorageProvider` | Direct HTTPS calls to `${SUPABASE_URL}/storage/v1/object/${bucket}/${path}` with `Authorization: Bearer` + `apikey` |
| Unconfigured (`NONE` or missing creds) | `UnconfiguredStorageProvider` | Throws HTTP `503 STORAGE_NOT_CONFIGURED` on file save/read |

---

## 3. Student Identity Document Security Pipeline

1. **Client-Side Pre-Compression (`frontend/src/lib/imageCompression.ts:51-148`)**:
   - Browser `<canvas>` resizes JPEG uploads across target dimensions `[1400, 1100, 900, 720, 560, 480]` px and qualities `[0.82..0.45]` until `<= 50 KB` (`DEFAULT_MAX_FILE_SIZE_BYTES = 50 * 1024`).
2. **Backend Multer & Validation (`documentRoutes.ts:44-47, 545-723`)**:
   - `multer.memoryStorage()` enforces `50 KB` max buffer size (`DEFAULT_MAX_FILE_SIZE_BYTES`).
   - Magic-byte inspection (`detectMimeTypeFromMagicBytes`) verifies actual JPEG bytes (`FF D8 FF`), rejecting disguised `.exe` or `.pdf` files.
   - EICAR test signature check runs before decoding.
3. **Server-Side Sharp Sanitization (`storageService.ts:307-423`)**:
   - Decodes with `sharp(buffer, { limitInputPixels: 4_000_000, failOn: 'error' })`, rejecting decompression bombs (`> 2000px` width/height).
   - Auto-rotates, resizes inside `1400x1400`, and re-encodes a fresh JPEG (qualities `[82, 72, 62]`) — **stripping all EXIF, XMP, IPTC, and ICC metadata**.
   - Sets `scanStatus = 'IMAGE_SANITIZED'` (or `'CLEAN'` if external `MALWARE_SCANNER_URL` is configured and passes).
   - Non-JPEG files (e.g. if custom requirement allows PDF) run `scanFileBuffer` (`storageService.ts:221-285`), which **fails closed** in production if `MALWARE_SCANNER_URL` is unset (unless `ALLOW_BUILTIN_SCANNER_ONLY=true`).
4. **Object Paths & Versioning (`documentRoutes.ts:647-700`)**:
   - Path: `candidates/${uid}/documents/${requirementId}/v${nextVersion}/${versionId}-${sanitizedName}`.
   - Writes `documents/{docId}` (latest pointer) + immutable `documentVersions/{versionId}` (version, SHA-256, file size, storagePath).
   - Candidates cannot overwrite a `VERIFIED` document (`documentRoutes.ts:594-596`); `REJECTED` or `REUPLOAD_REQUIRED` documents increment `currentVersion`.

---

## 4. Other Stored Artifact Paths

- **Offer Letters**: `candidates/${uid}/offers/${offerId}/v${version}/offer.pdf` (`offerRoutes.ts:289, 523`)
- **Offer Acceptances**: `candidates/${uid}/offers/${offerId}/acceptance.pdf` (`offerRoutes.ts:893`)
- **Signed Agreements**: `candidates/${uid}/agreements/${agrId}/signed.pdf` (`agreementRoutes.ts:392`)
- **DP09 Declarations**: `candidates/${uid}/declarations/${declId}.pdf` (`workflowRoutes.ts:1224`)
- **DP10 Completion**: `candidates/${uid}/onboarding/completion-${approvalId}.pdf` (`workflowRoutes.ts:690`)
- **Exit Acknowledgements**: `candidates/${uid}/exit/${exitId}-acknowledgement.pdf` (`exitManagementRoutes.ts:301`)
- **Support Attachments**: `candidates/${uid}/support/${ticketId}/${sanitizedName}` (`supportTicketRoutes.ts:116`)
- **Records Vault ZIPs**: `exports/${jobId}.zip` (`recordsVaultRoutes.ts:207`)

---

## 5. Data-Flow Diagrams (Upload, Verification, Re-upload, Download)

```mermaid
sequenceDiagram
  autonumber
  participant S as Student Browser
  participant API as Express Backend (/api/v1)
  participant SH as Sharp Sanitizer
  participant SB as Supabase (workdesk-private)
  participant FS as Cloud Firestore

  Note over S,FS: 1. Student Document Upload & 3. Re-upload
  S->>S: Canvas resize/compress JPEG <= 50 KB
  S->>API: POST /student/documents/:reqId/upload (Bearer Token + multipart)
  API->>API: Auth + requireSetupComplete + assertStepUnlockedIfAssigned(DP04)
  API->>FS: Check existing document != VERIFIED
  API->>SH: Magic bytes + EICAR + Sharp decode/resize/strip EXIF
  SH-->>API: Sanitized JPEG buffer + SHA-256
  API->>SB: PUT object (Bearer SUPABASE_SERVICE_ROLE_KEY)
  API->>FS: Batch write documents/{docId} + documentVersions/{vN} + auditLogs
  API-->>S: 201 Created (metadata only)

  Note over S,FS: 2. Admin Document Verification & 4. Secure Proxy Download
  participant A as Admin Browser
  A->>API: GET /admin/documents/:docId/download (Bearer Admin Token)
  API->>FS: Read documents/{docId} & check scanStatus in [CLEAN, IMAGE_SANITIZED]
  API->>SB: GET object (Service Role Key)
  SB-->>API: Binary bytes
  API-->>A: Stream file (Blob URL preview in browser)
  A->>API: POST /admin/documents/:docId/verify (VERIFIED / REUPLOAD_REQUIRED / REJECTED)
  API->>FS: Update documents, documentVerifications, unlock DP06 if all mandatory VERIFIED
```

---

## 6. Implemented vs Missing Safeguards

- **Implemented (`VERIFIED IN SOURCE`)**: Service-role isolation, magic-byte validation, EICAR check, Sharp decompression-bomb protection (`<= 2000px`, `4M pixels`), EXIF stripping, `VERIFIED` immutability, ownership checks on `/student/documents/:docId/download`, `scanStatus` gate before download, fail-closed malware scanner in production for non-JPEG uploads.
- **Gaps (`VERIFIED IN SOURCE`)**:
  1. `documentRoutes.ts:44-47` hardcodes `multer` `fileSize` at `50 KB`, blocking custom requirements configured up to `5 MB` (`documentRequirementSchema`).
  2. `POST /admin/offer-letters/:id/upload-pdf` (`offerRoutes.ts:345-385`) checks PDF magic bytes but skips `scanFileBuffer`.
