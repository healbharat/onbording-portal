# Heal Bharat WorkDesk — Student Onboarding User Guide

---

## 1. Cover Page Details

- **Document Title:** Heal Bharat WorkDesk — Official Student Onboarding User Guide
- **Organization:** Heal Bharat Services LLP
- **Platform:** Heal Bharat WorkDesk (Candidate Portal)
- **Portal URL:** https://heal-bharat-workdesk.web.app
- **Official Website:** https://healbharatservices.com
- **Support Email:** support.careerpluse@gmail.com
- **Document Version:** v1.0 (Aligned with current production codebase)
- **Target Audience:** Newly provisioned Interns and Candidates of Heal Bharat Services LLP

---

## 2. Welcome Message

Welcome to **Heal Bharat Services LLP**!

We are delighted to have you join our team. To make your onboarding smooth, transparent, and paperless, Heal Bharat Services LLP uses **Heal Bharat WorkDesk** — our secure candidate onboarding and document management portal.

This guide walks you step-by-step from your very first Welcome Email through account activation, profile completion, Offer Letter acceptance, document upload, agreement signing, and Final HR Approval (**DP01–DP10**). Please read each section carefully and complete your steps in order.

---

## 3. About Heal Bharat WorkDesk

**Heal Bharat WorkDesk** is the official enterprise onboarding portal for Heal Bharat Services LLP. There is **no public Sign Up** page — your account is provisioned exclusively by an HR Administrator after selection.

Through the portal, you can:
- Activate your account and manage your password securely
- Complete your personal, address, educational, professional, and emergency contact profile
- Review, download, and accept or decline your official 6-page Offer Letter (**DP01**)
- Review and acknowledge Company Policies and Terms & Conditions (**DP02**, **DP03**, **DP08**)
- Upload your mandatory identity documents safely (**DP04**)
- Review and electronically sign your Confidentiality/NDA and Internship Agreement (**DP06**, **DP07**)
- Track live progress across all 10 onboarding stages (**DP01–DP10**)
- Access all signed records, contact Help & Support, or submit a formal Exit/Withdrawal request

---

## 4. Before You Begin

Keep the following ready before starting:
1. **Registered Email Access:** Access to the email address you shared with Heal Bharat HR.
2. **Modern Browser & Internet Connection:** Google Chrome, Microsoft Edge, or Safari on desktop or mobile.
3. **Two Mandatory Documents (JPG/JPEG format, max 50 KB each):**
   - **Passport-Size Photograph** (clear recent photo on a plain background)
   - **Identity Proof** — **Masked Aadhaar** (only last 4 digits visible; **never upload unmasked Aadhaar**), College ID, Voter ID, Driving License, or Passport
   - *Note:* Large JPG/JPEG images are automatically resized and compressed in your browser before upload while preserving readability. PDF uploads are currently disabled.
4. **Academic & Contact Details:** College name, degree, branch, semester, enrollment number, CGPA/percentage, permanent address with PIN code, and emergency contact details.

---

## 5. First Email and Account Activation

### How Your Account Is Created
An HR Administrator provisions your account on `/admin/candidates/create` using:
- Your **Student Email Address**
- An initial **Temporary Password** (used only if you sign in directly before using the activation link)
- **Account Activation Status** (`Active` or `Disabled`)

The system automatically generates a unique **Candidate ID** (for example, `HB-CAN-2026-000001`) and queues an automated Welcome & Onboarding Guide email to your registered email address. **Temporary passwords are never sent in emails.**

### What Your First Welcome Email Contains
- **Subject:** `Welcome to Heal Bharat Services LLP | Your WorkDesk Account Is Ready`
- **Your Candidate ID** and **Registered Email**
- **Primary Button:** **Activate My WorkDesk Account** (opens a secure, time-limited, single-use Firebase password setup link)
- **Secondary Button:** **View Onboarding Guide**
- **Complete Step 1–Step 6 & DP01–DP10 Instructions**

> **Important Note on Email Delivery:** If your HR team uses Render Free hosting without an HTTPS email bridge configured, automated emails may remain in the outbox (`QUEUED` or `FAILED` due to SMTP port restrictions). If you do not receive the Welcome Email within a few minutes, check your **Spam/Junk** folder first, then contact HR/Support to resend the invitation or provide your initial login details.

### Activating via the Email Link
1. Open the Welcome Email and click **Activate My WorkDesk Account**.
2. On the **Set New Password** page (`/reset-password`), verify your email is shown, enter a strong new password (at least 10 characters with uppercase, lowercase, number, and symbol), confirm it, and click **Update Password**.
3. Once confirmed, the portal automatically syncs your password-change status and routes you directly to your next required setup step.

*[Suggested Screenshot 1: Welcome Email showing Candidate ID, Activate My WorkDesk Account button, and DP01–DP10 guide.]*

---

## 6. First Login and Profile Completion

If you sign in directly at **`/student/login`** (`https://heal-bharat-workdesk.web.app/student/login`), you must complete three mandatory account setup gates before your main Dashboard unlocks:

### Gate 1 — Verify Your Email Address (`/student/setup/verify-email`)
1. Review your **Registered Email Address** displayed on screen.
2. Click the button to send a Firebase verification email, open your inbox, and click the verification link.
3. Return to the portal and click to reload/verify your email verification status. Once verified, you move to Gate 2.

### Gate 2 — Update Temporary Password (`/student/setup/change-password`)
- *Note:* If you already set your own password using the Welcome Email's **Activate My WorkDesk Account** link, this step is automatically marked complete.
- If you signed in with an Admin-issued temporary password, enter your **Current Password**, choose a **New Password** (different from the temporary password), confirm it, and submit.

### Gate 3 — Complete Candidate Profile Wizard (`/student/setup/profile` & `/student/setup/review`)
Fill in all 5 sections and submit on Section F:
- **A. Personal Info:** Full legal name, first/last name, date of birth, gender, mobile number, registered email
- **B. Address:** Address line 1, city, district, state, country, 6-digit PIN code
- **C. Education:** College name, degree, branch, current academic year, semester, admission year, expected graduation year, enrollment number, CGPA/percentage
- **D. Professional:** Technical skills, non-technical skills, career interests, professional intro (plus optional LinkedIn/GitHub/portfolio links)
- **E. Emergency Contact:** Contact person name, relationship, phone number
- **F. Review & Submit:** Confirm the accuracy declaration checkbox and submit your profile.

You can save drafts as you go. Once submitted (`100%` profile completion), your main **Candidate Portal** unlocks!

*[Suggested Screenshot 2: Student Login page and Profile Setup Wizard sections A–F.]*

---

## 7. Understanding Your Dashboard

After completing setup, your main landing page is **Dashboard** (`/student/dashboard`).

### The Primary "Your Next Step" Card
At the top of your Dashboard, you will see a single highlighted card titled **Your Next Step · Onboarding Progress X%**:
- **When you have an action:** Shows the exact DP step code and title (for example, `DP01: Offer Letter Review & Acceptance`), a short description, target due date (if set), a progress bar, and **one primary action button** (such as **Review & Accept Offer Letter**, **Upload Required Documents**, or **Review & Sign NDA**) that takes you straight to the right page.
- **When waiting for HR:** Displays a clear waiting notice explaining that your submission is under HR review (for example, `DP05` Document Verification or `DP10` Final HR Approval) and no student action is needed right now.
- **Locked steps** are never shown as actionable buttons.

### Candidate Portal Navigation Sidebar
| Menu Item | Route | Purpose & Access |
|---|---|---|
| **Dashboard** | `/student/dashboard` | Shows **Your Next Step** card, account status, profile completion %, department/batch, internship info, and recent notifications. |
| **My Profile** | `/student/profile` | View and update permitted profile details after setup. (Updating legal name or DOB flags HR re-verification.) |
| **My Onboarding** | `/student/onboarding` | Full **DP01–DP10** timeline showing completed, current, and locked steps, progress %, **Continue Onboarding** button, DP09 declaration, and withdrawal option. |
| **Offer Letter** | `/student/offer-letter` | View 6-page Offer Letter PDF, download PDF, Accept or Decline Offer, and download Offer Acceptance Acknowledgement PDF. |
| **My Documents** | `/student/documents` | Protected by `DP04` step guard. Upload Passport Photo & Identity Proof (auto-compressed JPEG ≤ 50 KB) and submit for verification. |
| **Agreements** | `/student/agreements` | Protected by `DP06` step guard. Review assigned NDA (`DP06`) and Internship Agreement (`DP07`), accept clauses, sign electronically, and download signed PDFs. |
| **Company Policies** | `/student/policies` | Review and acknowledge Company Guidelines (`DP02`), Terms & Conditions (`DP03`), and Exit Policy (`DP08`). Locked policies clearly show their prerequisite lock. |
| **My Records** | `/student/records` | Searchable archive of your Offer Letters, Offer Acceptance, Policy Acknowledgements, Uploaded Documents, Signed Agreements, and Final Completion Acknowledgement. |
| **Notifications** | `/student/notifications` | View all in-app notifications and mark them as read. |
| **Help & Support** | `/student/support` | Create support tickets, attach files, and view HR/Admin replies. |
| **Exit Request** | `/student/exit-request` | Submit a formal internship exit/clearance request and track its status (`REQUESTED`, `UNDER_REVIEW`, `HANDOVER_PENDING`, `CLEARANCE_PENDING`, `CLOSED`). |
| **Account Settings** | `/student/settings` | Manage your password and account security settings. |
| **Logout** | *(Sidebar Button)* | Securely signs you out of Heal Bharat WorkDesk. |

*[Suggested Screenshot 3: Student Dashboard showing "Your Next Step" card and sidebar navigation.]*

---

## 8. Detailed DP01–DP10 Walkthrough

> **Strict Sequential Rule:** You **must** complete **DP01 → DP02 → DP03 → DP04 → DP05 → DP06 → DP07 → DP08 → DP09 → DP10** in exact order. Both the frontend and backend block skipping ahead. If you open a locked step URL directly, the portal displays `"Please complete DPxx — <Title> before continuing."` with an **Open Current Step** button.

---

### DP01 — Offer Letter Review & Acceptance
- **Responsible Role:** Student (after Admin creates and issues Offer Letter)
- **Prerequisites:** Completed Student Profile; Offer Letter issued by HR (which automatically assigns the standard `DP01–DP10` workflow and approved NDA/Internship Agreement templates)
- **Page Route:** `/student/offer-letter`
- **Instructions:**
  1. Open `/student/offer-letter` (or click **Review & Accept Offer Letter** on Dashboard).
  2. Read the summary cards (**Designation**, **Duration**, **Valid Until**) and inspect the embedded 6-page Offer Letter PDF (or click **Download Offer PDF**).
  3. Check the acknowledgement checkbox: *"I have read and understood the terms, internship schedule, and conditions in this offer letter."*
  4. Click **Accept Offer** (or **Decline Offer** if you choose not to join, which opens a confirmation dialog requiring a decline reason).
- **What Happens Next:** Accepting atomically marks `DP01` **COMPLETED**, records an immutable `offerAcceptances` snapshot + acknowledgement PDF, notifies Admins, unlocks **DP02**, and enables **Download Acceptance Acknowledgement PDF**.
- **Possible Errors & Solutions:**
  - *Checkbox disabled:* Ensure you checked the acknowledgement box before clicking **Accept Offer**.
  - *Offer expired:* Contact HR via **Help & Support** to extend the expiry date.

---

### DP02 — Company Guidelines Acknowledgement
- **Responsible Role:** Student (requires approved Company Guidelines template from Admin Setup Center)
- **Prerequisites:** `DP01` Completed
- **Page Route:** `/student/policies` (also reachable from `/student/onboarding` → **Open**)
- **Instructions:**
  1. Locate **Heal Bharat Services LLP — Company Internship Guidelines**.
  2. Read the full policy content.
  3. Check every mandatory clause checkbox and the final confirmation checkbox: *"I have read, understood, and agree to abide by..."*.
  4. Click **Acknowledge & Continue**.
- **What Happens Next:** Saves a versioned `policyAcceptances` record, marks `DP02` **COMPLETED**, and unlocks **DP03**.

---

### DP03 — Terms & Conditions Acceptance
- **Responsible Role:** Student (requires approved Onboarding Terms & Conditions policy)
- **Prerequisites:** `DP02` Completed
- **Page Route:** `/student/policies`
- **Instructions:**
  1. Locate **Heal Bharat Services LLP — Onboarding Terms & Conditions**.
  2. Read all terms carefully.
  3. Check every mandatory clause checkbox and the final confirmation checkbox.
  4. Click **Acknowledge & Continue**.
- **What Happens Next:** Records your `TERMS_AND_CONDITIONS` acceptance, marks `DP03` **COMPLETED**, unlocks **DP04**, and shows a green banner with **Proceed to Document Upload (DP04) →**.
- **Possible Errors & Solutions:**
  - *"Terms & Conditions Policy Pending Publication (DP03)":* HR has not yet approved/published the `DP03` template in Onboarding Setup Center. Contact HR to approve & migrate unfinished candidates.

---

### DP04 — Mandatory Document Upload
- **Responsible Role:** Student
- **Prerequisites:** `DP03` Completed (enforced by `StepLockGuard` and backend `DP04` dependency check)
- **Page Route:** `/student/documents`
- **Instructions:**
  1. On `/student/documents`, you will see two mandatory upload cards:
     - **Passport-Size Photograph** (`JPG / JPEG only`, `Max 50 KB`)
     - **Identity Proof (Masked Aadhaar / Accepted ID)** (`JPG / JPEG only`, `Max 50 KB`)
  2. Click **Select File to Upload** (or **Upload New Version** if replacing) on each card and select a valid `.jpg`/`.jpeg` image.
  3. Your browser automatically compresses oversized JPEGs to ≤ 50 KB; the backend re-validates magic bytes, strips metadata, decodes and re-encodes via Sharp (`IMAGE_SANITIZED`), and saves privately to Supabase Storage (`workdesk-private`).
  4. Once both mandatory documents show `UPLOADED`, click **Submit Documents for Verification**.
- **What Happens Next:** Marks `DP04` **COMPLETED**, unlocks **DP05**, and alerts HR Admins for verification.
- **Possible Errors & Solutions:**
  - *File rejected as invalid format:* Ensure the file is a real `.jpg` or `.jpeg` image (PDFs and PNGs are disabled for DP04).
  - *"Upload all mandatory documents before submitting":* Both Passport Photo and Identity Proof must be uploaded before clicking **Submit Documents for Verification**.

*[Suggested Screenshot 4: My Documents (DP04) showing both 50 KB JPEG cards and Submit Documents for Verification button.]*

---

### DP05 — Document Verification (Admin-Only Stage)
- **Responsible Role:** **HR Administrator** (Students cannot complete this step)
- **Prerequisites:** `DP04` Completed
- **What Student Sees:** Your Dashboard and `/student/onboarding` show `DP05` in progress with **"Waiting for HR verification/approval."** No student action is needed while verification is pending.
- **What Admin Does:** HR reviews both documents on `/admin/documents` and marks each `VERIFIED` (or `WAIVED`), or `REJECTED` / `REUPLOAD_REQUIRED` with remarks.
- **What Happens Next:**
  - If **all mandatory documents are VERIFIED (or WAIVED)**, the backend automatically marks `DP05` **COMPLETED**, sends a confirmation email, and unlocks **DP06**.
  - If **any document is REJECTED or REUPLOAD_REQUIRED**, you receive a notification/email explaining the reason, your document card shows `Correction Required: <reason>`, and you can re-upload a corrected JPEG on `/student/documents`.

---

### DP06 — Confidentiality & NDA Agreement
- **Responsible Role:** Student (NDA template automatically assigned upon Offer Issuance / Setup activation)
- **Prerequisites:** `DP05` Completed (enforced by `StepLockGuard` and backend `DP06` check)
- **Page Route:** `/student/agreements`
- **Instructions:**
  1. Find the **Confidentiality & Non-Disclosure Agreement (NDA)** card and click **Review & Sign**.
  2. Read the personalized agreement text.
  3. Check all **Mandatory Clause Acknowledgements**.
  4. Choose a **Signature Method**: **Typed Legal Name** (type your full legal name) or **Draw Signature** (draw on the signature canvas).
  5. Check *"I confirm my electronic acknowledgement and signing intent."* and click **Submit Signed Agreement**.
- **What Happens Next:** Generates an immutable SHA-256 hashed signature record and signed PDF (stored privately in Supabase if configured), marks `DP06` **COMPLETED**, and unlocks **DP07**.

---

### DP07 — Internship Agreement Signing
- **Responsible Role:** Student
- **Prerequisites:** `DP06` Completed (enforced by backend `DP07` check)
- **Page Route:** `/student/agreements`
- **Instructions:**
  1. Find the **Heal Bharat Internship Agreement** card and click **Review & Sign**.
  2. Read the personalized role, dates, and terms.
  3. Check all **Mandatory Clause Acknowledgements**, complete your **Typed Legal Name** or **Draw Signature**, check the electronic signing confirmation box, and click **Submit Signed Agreement**.
- **What Happens Next:** Saves the signed Internship Agreement PDF and signature evidence, marks `DP07` **COMPLETED**, and unlocks **DP08**.

*[Suggested Screenshot 5: Agreements (DP06/DP07) signing workspace with Typed Legal Name and Draw Signature canvas.]*

---

### DP08 — Internship Completion & Exit Policy
- **Responsible Role:** Student
- **Prerequisites:** `DP07` Completed (`DP08` card on `/student/policies` displays **Locked (DP08)** until `DP07` is finished)
- **Page Route:** `/student/policies`
- **Instructions:**
  1. Open `/student/policies` and locate **Internship Completion & Exit Policy**.
  2. Read the handover, clearance, and certificate eligibility policy.
  3. Check every clause checkbox and the final confirmation checkbox, then click **Acknowledge & Continue**.
- **What Happens Next:** Records policy acceptance, marks `DP08` **COMPLETED**, and unlocks **DP09**.

---

### DP09 — Final Candidate Declaration
- **Responsible Role:** Student
- **Prerequisites:** `DP08` Completed
- **Page Route:** `/student/onboarding`
- **Instructions:**
  1. On `/student/onboarding`, click **Open** next to `DP09` (or **Continue Onboarding (DP09)**).
  2. In the **DP09 — Final Candidate Declaration** modal, check all 5 attestation statements.
  3. Enter your **Typed Full Legal Name * **.
  4. Check *"I confirm my electronic declaration and submit for final HR review."* and click **Submit Final Declaration**.
- **What Happens Next:** Generates a SHA-256 hashed Final Declaration PDF, marks `DP09` **COMPLETED**, notifies HR Admins that `DP10` is ready, and unlocks **DP10**.

---

### DP10 — Final HR Approval & Joining Confirmation (Admin-Only Stage)
- **Responsible Role:** **HR Administrator** (Students cannot complete this step)
- **Prerequisites:** `DP09` Completed (plus all mandatory `DP01–DP09` tasks completed/waived, mandatory docs verified, NDA & Internship Agreement signed, and Final Declaration submitted)
- **What Student Sees:** Dashboard and `/student/onboarding` display **"Waiting for HR verification/approval."**
- **What Happens Next:** Once HR clicks Final Approval on `/admin/onboarding/:uid`, `DP10` and your overall onboarding status become **`COMPLETED` (100%)**. Your `/student/onboarding` page updates to the **Onboarding Complete** celebration screen with **Download Completion Acknowledgement PDF** and **View All Records**.

*[Suggested Screenshot 6: Onboarding Complete (100%) celebration screen with Download Completion Acknowledgement PDF button.]*

---

## 9. Document Upload Instructions

- **Number of Mandatory Documents:** Exactly **2**:
  1. **Passport-Size Photograph**
  2. **Identity Proof (Masked Aadhaar / Accepted ID)** — Masked Aadhaar (last 4 digits visible only), College ID, Voter ID, Driving License, or Passport.
- **Supported Format:** **JPG / JPEG only** (`image/jpeg`). PDF, PNG, DOCX, and other formats are currently disabled (`fail-closed` security policy while external ClamAV malware scanner is unconfigured).
- **Maximum File Size:** **50 KB** per file (`51,200 bytes`).
- **Automatic Compression:** If you select a larger JPG/JPEG, your browser automatically resizes (stepping down from `1400px` to `480px` longest side) and adjusts JPEG quality (`0.82` down to `0.45`) until it fits within `50 KB` while maintaining legibility.
- **Server-Side Security Pipeline:** The backend rejects spoofed extensions using magic-byte detection, decodes the entire image with **Sharp**, limits pixel dimensions (`<= 2400px`), strips all EXIF/metadata, re-encodes a fresh JPEG, computes a SHA-256 hash, marks it `IMAGE_SANITIZED` (or `CLEAN` if an external AV scanner is configured), and stores only the sanitized output in the private Supabase bucket **`workdesk-private`**. Your original untrusted upload is never stored or served.

---

## 10. Agreements and Signatures

- **How Agreements Are Assigned:** When HR activates the Onboarding Setup Center and issues your Offer Letter, the approved **NDA (`DP06`)** and **Internship Agreement (`DP07`)** templates are automatically personalized with your legal name, Candidate ID, designation, department, and internship dates and assigned to `/student/agreements`.
- **Mandatory Clauses:** Every clause checkbox must be checked before the signature can be submitted.
- **Signature Methods Available:**
  1. **Typed Legal Name** (`TYPED_NAME`)
  2. **Draw Signature** (`DRAWN_CANVAS` — 420×120 HTML canvas)
- **Important Legal Distinction:** As explicitly stated in the portal's signing confirmation checkbox: *"This is an electronic acknowledgement record, not a licensed government eSign certificate."* It records your authenticated session, timestamp (`signedAt`), template version (`templateVersion`), SHA-256 document hashes (`originalDocumentHash`, `signedDocumentHash`), and signature evidence in Firestore (`signatures`) and generates a signed PDF downloadable from **Agreements** and **My Records**.

---

## 11. Email Notifications

Automated transactional emails are configured to send from **`support.careerpluse@gmail.com`** (or your Admin-configured `EMAIL_FROM`).

| Event | Triggered By | CTA Destination (Requires Login) |
|---|---|---|
| **Welcome & Onboarding Guide** (`STUDENT_ACCOUNT_INVITATION`) | Admin creates candidate / clicks Resend | **Activate My WorkDesk Account** (`/reset-password` → `/student/login`) & **View Onboarding Guide** (`/student/onboarding`) |
| **Profile Submitted** (`PROFILE_SUBMISSION_CONFIRMATION`) | Student submits profile | Student Dashboard |
| **Offer Letter Issued / Revised** (`OFFER_LETTER_ISSUED`) | Admin issues or revises Offer | **View & Accept Offer Letter** (`/student/offer-letter`) |
| **Offer Accepted / Revoked** | Student accepts / Admin revokes | `/student/offer-letter` |
| **Documents Submitted / Verified / Rejected** | Student submits `DP04` / Admin verifies or rejects `DP05` | `/student/documents` |
| **Agreement Signing Reminder** (`NDA_SIGNING_REMINDER`, `AGREEMENT_SIGNING_REMINDER`) | Agreement assigned | **Review & Sign Agreement** (`/student/agreements`) |
| **Task Unlocked / Correction Requested** (`PENDING_TASK_REMINDER`) | Prerequisite completed / Admin requests correction | Next unlocked step route |
| **Final HR Approval** (`FINAL_ONBOARDING_APPROVAL`) | Admin approves `DP10` | **View Completion Acknowledgement** (`/student/onboarding`) |
| **Support Ticket Reply** (`SUPPORT_TICKET_RESPONSE`) | Admin replies to ticket | **View Support Reply** (`/student/support`) |
| **Exit & Clearance Update** (`EXIT_CLEARANCE_UPDATE`) | Admin updates exit request | **View Exit Status** (`/student/exit-request`) |

- **Deep-Link Security:** If you click an email button while signed out, you are redirected to `/student/login` and automatically returned to the intended page (such as `/student/offer-letter`) after signing in. If that step is still locked, the page displays the lock reason and an **Open Current Step** button — email links never bypass `DP01–DP10` dependencies.
- **Note on Live Delivery on Render Free:** Render's Free tier blocks outbound SMTP ports (`465`/`587`). To send live emails from Render Free, the Admin must configure an HTTPS (port 443) email provider (`GMAIL_WEBHOOK`, `BREVO_API`, or `RESEND`) in Render Environment Variables.

---

## 12. Tracking Onboarding Progress

- **Progress Percentage:** Automatically recalculated on the backend from completed/waived tasks across your active `DP01–DP10` workflow (`0%` → `100%`).
- **Real-Time Refresh:** Submitting any step invalidates React Query caches (`student-onboarding`, `student-dashboard`, `student-policies`, `student-documents`, `student-agreements`) so your progress updates immediately.
- **Waiting States:** During **DP05** and **DP10**, your status clearly shows **"Waiting for HR verification/approval."**

---

## 13. Troubleshooting and FAQ

1. **I did not receive my Welcome Email.**
   Check your Spam/Junk folder. If it is not there, contact HR/Support so an Admin can check `/admin/email-management` (in case emails are `QUEUED` or `FAILED` due to Render SMTP configuration) and click **Resend Invitation**.
2. **I cannot log in.**
   Make sure you are using **`/student/login`** (not `/admin/login`), verify your email spelling, and check whether your account was provisioned as `Disabled`. If needed, use **Forgot Password** (`/forgot-password`) or contact HR.
3. **My activation link has expired.**
   Activation/password-reset links from Firebase are time-limited and single-use. Ask HR to click **Resend Invitation** (available once every 60 seconds) or use `/forgot-password` on the login page.
4. **I forgot my password.**
   Click **Forgot Password?** on `/student/login` to open `/forgot-password`, enter your registered email, and follow the Firebase password reset link.
5. **My profile is incomplete.**
   You cannot access Dashboard or DP01–DP10 until all 5 sections (A–E) and the Section F accuracy declaration on `/student/setup/profile` are submitted (`100%`). Check each section for red validation errors.
6. **I cannot find my Offer Letter.**
   Go to **Offer Letter** (`/student/offer-letter`). If it shows empty, HR has not yet issued your Offer Letter in `/admin/offer-letters` (note: your profile must be `100%` completed first).
7. **My next DP step is locked.**
   Steps unlock strictly in order (`DP01` → `DP10`). Click the **Open Current Step** button shown in the lock notice (or check **Your Next Step** on `/student/dashboard`) to complete the required preceding step.
8. **DP03 is stuck.**
   Open `/student/policies` and check if a warning says *"Terms & Conditions Policy Pending Publication (DP03)"*. If so, HR must approve `DP03` in **Onboarding Setup Center** and run **Migrate Unfinished Candidates**.
9. **My document upload fails.**
   Confirm the file is **JPG/JPEG only** (not PDF/PNG) and is readable. If browser compression cannot shrink an extremely dense image under `50 KB`, crop closer to the ID/face and re-select. If the page says *"File Upload Disabled"*, Supabase Storage is not configured by the Admin.
10. **My document is rejected.**
    Open **My Documents** (`/student/documents`), read the red **`Correction Required: <reason>`** message on that document card, click **Upload New Version** with a clear corrected JPEG, and submit again.
11. **I cannot sign the agreement.**
    Ensure `DP05` (or `DP06` for Internship Agreement) is already `COMPLETED`. Inside the signing form, check **every** Mandatory Clause checkbox, enter your full legal name (or draw on canvas), and check the electronic signing confirmation box before clicking **Submit Signed Agreement**.
12. **I completed a step but progress did not update.**
    Hard-refresh the page (`Ctrl+F5`) or log out and log back in, then check `/student/onboarding`. If a prerequisite policy was acknowledged before workflow assignment, contact HR to run migration or verify the task.
13. **I am waiting for Admin approval.**
    `DP05` (Document Verification) and `DP10` (Final HR Approval) are Admin-only stages. No student action is required while **"Waiting for HR verification/approval."** is displayed; you will receive an in-app notification (and email when configured) once HR completes it.
14. **I did not receive an email notification.**
    Check **Notifications** (`/student/notifications`) inside WorkDesk — all system alerts are always delivered in-app even if an email provider is temporarily unavailable. Contact HR if email delivery needs to be retried in `/admin/email-management`.
15. **I want to contact support.**
    Open **Help & Support** (`/student/support`) in the left sidebar, submit a support ticket with category and details, or email `support.careerpluse@gmail.com`.
16. **I want to submit an exit request.**
    Open **Exit Request** (`/student/exit-request`) in the sidebar to submit a formal exit/clearance request, or use the **Formal Withdrawal** dialog on `/student/onboarding` if withdrawing during onboarding.

---

## 14. Student Responsibilities

- Keep your login credentials private; never share your password or activation link.
- Provide accurate personal, educational, and emergency contact details.
- Upload **only Masked Aadhaar** (last 4 digits visible) or an accepted alternative ID — never upload unmasked Aadhaar.
- Complete each `DP01–DP09` stage honestly and in sequence without attempting to bypass locks.
- Monitor **Dashboard**, **My Onboarding**, and **Notifications** regularly until `DP10` reaches `100% COMPLETED`.

---

## 15. Support and Contact Information

- **Company:** Heal Bharat Services LLP
- **Candidate Portal:** https://heal-bharat-workdesk.web.app
- **Official Website:** https://healbharatservices.com
- **Support Email:** support.careerpluse@gmail.com
- **In-Portal Support:** Sidebar → **Help & Support** (`/student/support`)

---

## 16. Complete Onboarding Checklist

- [ ] Received Welcome Email and clicked **Activate My WorkDesk Account**
- [ ] Set a strong new password
- [ ] Verified registered email address (`/student/setup/verify-email`)
- [ ] Completed all 5 profile sections and submitted (`/student/setup/profile`)
- [ ] **DP01:** Reviewed 6-page Offer Letter PDF and clicked **Accept Offer**
- [ ] **DP02:** Acknowledged Company Internship Guidelines
- [ ] **DP03:** Accepted Onboarding Terms & Conditions
- [ ] **DP04:** Uploaded Passport Photo & Masked Aadhaar/ID (JPG/JPEG ≤ 50 KB) and clicked **Submit Documents for Verification**
- [ ] **DP05:** HR verified both documents
- [ ] **DP06:** Reviewed, checked clauses, and electronically signed NDA
- [ ] **DP07:** Reviewed, checked clauses, and electronically signed Internship Agreement
- [ ] **DP08:** Acknowledged Internship Completion & Exit Policy
- [ ] **DP09:** Submitted Final Candidate Declaration
- [ ] **DP10:** Received Final HR Approval (`100%`) and downloaded Completion Acknowledgement PDF

---

## 17. Important Notes and Disclaimers

1. **Electronic Acknowledgement Notice:** Electronic signatures recorded in Heal Bharat WorkDesk (`TYPED_NAME` or `DRAWN_CANVAS`) are audit-logged electronic acknowledgement records with SHA-256 document hashes and timestamps; they are **not** licensed government eSign (Aadhaar eSign / DSC) certificates.
2. **Privacy & Data Protection:** Uploaded identity documents are sanitized via Sharp, stored privately in `workdesk-private`, and accessible only to the owning student and authorized HR Administrators.
3. **Sequential Enforcement:** `DP01–DP10` progression is enforced on the backend; Admin approval stages (`DP05`, `DP10`) cannot be self-approved by candidates.
