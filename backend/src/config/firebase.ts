import fs from 'node:fs';
import admin from 'firebase-admin';
import { env } from './env.js';

const RENDER_SECRET_PATH = '/etc/secrets/firebase-admin.json';

export interface FirebaseDiagnostics {
  projectId: string;
  credentialSource:
    | 'existing-app'
    | 'emulator'
    | 'env-cert'
    | 'service-account-file'
    | 'application-default';
  emulatorMode: boolean;
  hasGoogleApplicationCredentialsEnv: boolean;
  secretFilePresent: boolean;
}

let diagnostics: FirebaseDiagnostics = {
  projectId: env.firebaseProjectId,
  credentialSource: 'application-default',
  emulatorMode: false,
  hasGoogleApplicationCredentialsEnv: Boolean(env.googleApplicationCredentials),
  secretFilePresent: false,
};

function resolveServiceAccountFilePath(): string | null {
  const configuredPath = env.googleApplicationCredentials;
  if (configuredPath) {
    if (fs.existsSync(configuredPath)) {
      return configuredPath;
    }
    console.error(
      `[FirebaseAdmin] Configured GOOGLE_APPLICATION_CREDENTIALS path does not exist.`
    );
  }
  if (env.nodeEnv !== 'test' && fs.existsSync(RENDER_SECRET_PATH)) {
    return RENDER_SECRET_PATH;
  }
  return null;
}

function initFirebaseAdmin(): admin.app.App {
  if (admin.apps.length > 0) {
    diagnostics = {
      ...diagnostics,
      credentialSource: 'existing-app',
    };
    return admin.apps[0]!;
  }

  const isEmulator = Boolean(
    process.env.FIREBASE_AUTH_EMULATOR_HOST?.trim() ||
      process.env.FIRESTORE_EMULATOR_HOST?.trim()
  );

  if (isEmulator) {
    diagnostics = {
      ...diagnostics,
      credentialSource: 'emulator',
      emulatorMode: true,
    };
    return admin.initializeApp({
      projectId: env.firebaseProjectId,
    });
  }

  const hasValidEnvCert = Boolean(
    env.firebaseClientEmail &&
      env.firebasePrivateKey &&
      env.firebasePrivateKey.includes('PRIVATE KEY')
  );

  if (hasValidEnvCert) {
    diagnostics = {
      ...diagnostics,
      credentialSource: 'env-cert',
    };
    return admin.initializeApp({
      credential: admin.credential.cert({
        projectId: env.firebaseProjectId,
        clientEmail: env.firebaseClientEmail,
        privateKey: env.firebasePrivateKey,
      }),
      projectId: env.firebaseProjectId,
    });
  }

  const serviceAccountPath = resolveServiceAccountFilePath();
  if (serviceAccountPath) {
    try {
      const raw = fs.readFileSync(serviceAccountPath, 'utf8');
      const parsed = JSON.parse(raw) as admin.ServiceAccount & { project_id?: string };
      const resolvedProjectId = parsed.project_id || env.firebaseProjectId;
      diagnostics = {
        ...diagnostics,
        projectId: resolvedProjectId,
        credentialSource: 'service-account-file',
        secretFilePresent: true,
      };
      return admin.initializeApp({
        credential: admin.credential.cert(parsed),
        projectId: resolvedProjectId,
      });
    } catch (err) {
      console.error('[FirebaseAdmin] Failed to load service account JSON file:', {
        message: err instanceof Error ? err.message : 'Invalid JSON',
      });
    }
  }

  // Falls back to GOOGLE_APPLICATION_CREDENTIALS or GCP default credentials
  diagnostics = {
    ...diagnostics,
    credentialSource: 'application-default',
  };
  return admin.initializeApp({
    credential: admin.credential.applicationDefault(),
    projectId: env.firebaseProjectId,
  });
}

export const firebaseApp = initFirebaseAdmin();
export const adminAuth = admin.auth(firebaseApp);
export const adminDb = admin.firestore(firebaseApp);
export const FieldValue = admin.firestore.FieldValue;

if (!diagnostics.emulatorMode && typeof adminDb.settings === 'function') {
  adminDb.settings({ preferRest: true });
}

export function getFirebaseDiagnostics(): FirebaseDiagnostics {
  return diagnostics;
}

if (env.nodeEnv !== 'test') {
  console.info('[FirebaseAdmin] Initialized', diagnostics);
}
