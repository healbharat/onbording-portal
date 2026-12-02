# Firebase Setup Guide — Heal Bharat WorkDesk

1. **Create Firebase Project:** Create a project (e.g., `heal-bharat-workdesk`) in Firebase Console.
2. **Enable Authentication:**
   - Enable **Email/Password** sign-in provider.
   - Disable public self-registration in your app (already enforced in WorkDesk).
   - Enable **Multi-Factor Authentication (SMS / TOTP)** for administrator accounts.
3. **Create Cloud Firestore Database:**
   - Select **asia-south1 (Mumbai)** for Indian data residency.
   - Deploy rules & indexes: `firebase deploy --only firestore:rules,firestore:indexes`.
4. **Enable Firebase Cloud Storage:**
   - Deploy storage rules: `firebase deploy --only storage`.
5. **Provision First Administrator:**
   - Set `INITIAL_ADMIN_EMAIL`, `INITIAL_ADMIN_PASSWORD`, and `GOOGLE_APPLICATION_CREDENTIALS` in `backend/.env`.
   - Run `npm run seed:admin`.
6. **Service Account IAM (Least Privilege):**
   - Grant the Cloud Run runtime service account `roles/firebaseauth.admin`, `roles/datastore.user`, and `roles/storage.objectAdmin` (avoid broad `roles/owner`).
