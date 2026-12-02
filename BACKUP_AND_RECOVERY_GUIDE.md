# Backup & Recovery Guide — Heal Bharat WorkDesk

## 1. Scope
- **Cloud Firestore:** Users, candidates, workflows, offers, documents metadata, agreements, signatures, audit logs, company settings.
- **Firebase Cloud Storage:** Private candidate documents, offer PDFs, signed agreements, completion acknowledgements, exit acknowledgements.

## 2. Recommended Schedule & Targets
- **RPO (Recovery Point Objective):** 24 hours (daily automated Firestore export + Storage object versioning).
- **RTO (Recovery Time Objective):** 4 hours.
- **Backup Bucket:** Dedicated regional GCS bucket (`gs://<PROJECT_ID>-backups`) with uniform bucket-level access, retention lock, and 90-day lifecycle expiry.

## 3. Managed Firestore Backup Command (Cloud Scheduler / gcloud)
```bash
gcloud firestore export gs://<PROJECT_ID>-backups/firestore/$(date +%Y-%m-%d) \
  --project=<PROJECT_ID>
```

## 4. Non-Production Restore Drill
Never restore directly over production data. Test restoration into a staging project:
```bash
gcloud firestore import gs://<PROJECT_ID>-backups/firestore/<DATE> \
  --project=<STAGING_PROJECT_ID>
```
Verify candidate counts, audit log continuity, and Storage object checksums (`sha256`) after restoration.
