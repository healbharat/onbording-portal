# Production Deployment Guide — Heal Bharat WorkDesk

**Recommended Production Domain:** `workdesk.healbharatservices.com`

## 1. Architecture Overview
- **Frontend:** Firebase Hosting (`frontend/dist`)
- **Backend:** Google Cloud Run (`backend/Dockerfile`)
- **Database:** Cloud Firestore
- **Auth & Storage:** Firebase Authentication & Firebase Cloud Storage
- **Scheduled Automation:** Google Cloud Scheduler → `POST /api/v1/internal/scheduler/run-reminders`

## 2. Backend Deployment (Google Cloud Run)
1. Build and push the container from the monorepo root:
   ```bash
   gcloud builds submit --tag gcr.io/<PROJECT_ID>/workdesk-api -f backend/Dockerfile .
   ```
2. Deploy to Cloud Run with secrets injected via Secret Manager (never commit `.env` or service account JSON):
   ```bash
   gcloud run deploy workdesk-api \
     --image gcr.io/<PROJECT_ID>/workdesk-api \
     --region asia-south1 \
     --set-env-vars NODE_ENV=production,APP_BASE_URL=https://workdesk.healbharatservices.com,CORS_ORIGIN=https://workdesk.healbharatservices.com,FIREBASE_PROJECT_ID=<PROJECT_ID>,FIREBASE_STORAGE_BUCKET=<BUCKET>,REQUIRE_MFA_FOR_ADMINS_IN_PROD=true \
     --set-secrets SCHEDULER_SECRET=workdesk-scheduler-secret:latest,SMTP_PASS=workdesk-smtp-pass:latest
   ```
3. Verify readiness probe: `GET https://<CLOUD_RUN_URL>/api/v1/ready`

## 3. Frontend Deployment (Firebase Hosting)
1. Configure `frontend/.env.production` with your live `VITE_FIREBASE_*` keys and `VITE_API_BASE_URL=https://workdesk.healbharatservices.com/api/v1` (or Cloud Run URL).
2. Build and deploy:
   ```bash
   npm run build --workspace=shared
   npm run build --workspace=frontend
   firebase deploy --only hosting,firestore:rules,firestore:indexes,storage
   ```
3. Map `workdesk.healbharatservices.com` in Firebase Hosting → Custom Domains (HTTPS is provisioned automatically).

## 4. Cloud Scheduler Setup (Automated Reminders)
Create an hourly Cloud Scheduler job targeting `https://<CLOUD_RUN_URL>/api/v1/internal/scheduler/run-reminders` with HTTP `POST` and header `X-Scheduler-Secret: <SCHEDULER_SECRET>`.

## 5. Rollback Procedure
- **Frontend:** Firebase Hosting → Release History → Rollback to previous release.
- **Backend:** Cloud Run → Revisions → Route 100% traffic to the previous healthy revision.
