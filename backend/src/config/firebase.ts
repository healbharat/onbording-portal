import admin from 'firebase-admin';
import { env } from './env.js';

function initFirebaseAdmin(): admin.app.App {
  if (admin.apps.length > 0) {
    return admin.apps[0]!;
  }

  const isEmulator = Boolean(
    process.env.FIREBASE_AUTH_EMULATOR_HOST || process.env.FIRESTORE_EMULATOR_HOST
  );

  if (isEmulator) {
    return admin.initializeApp({
      projectId: env.firebaseProjectId,
    });
  }

  if (env.firebaseClientEmail && env.firebasePrivateKey) {
    return admin.initializeApp({
      credential: admin.credential.cert({
        projectId: env.firebaseProjectId,
        clientEmail: env.firebaseClientEmail,
        privateKey: env.firebasePrivateKey,
      }),
    });
  }

  // Falls back to GOOGLE_APPLICATION_CREDENTIALS or GCP default credentials
  return admin.initializeApp({
    credential: admin.credential.applicationDefault(),
    projectId: env.firebaseProjectId,
  });
}

export const firebaseApp = initFirebaseAdmin();
export const adminAuth = admin.auth(firebaseApp);
export const adminDb = admin.firestore(firebaseApp);
export const FieldValue = admin.firestore.FieldValue;
