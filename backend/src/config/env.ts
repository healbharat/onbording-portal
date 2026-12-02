import dotenv from 'dotenv';

dotenv.config();

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT || 5000),
  appBaseUrl: process.env.APP_BASE_URL || 'http://localhost:5173',
  corsOrigin: (process.env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  firebaseProjectId: (process.env.FIREBASE_PROJECT_ID || 'heal-bharat-workdesk').trim(),
  firebaseClientEmail: (process.env.FIREBASE_CLIENT_EMAIL || '').trim(),
  firebasePrivateKey: (process.env.FIREBASE_PRIVATE_KEY || '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .replace(/\\n/g, '\n'),
  googleApplicationCredentials: (process.env.GOOGLE_APPLICATION_CREDENTIALS || '').trim(),

  // Configurable External Object Storage (none | supabase)
  storageProvider: (process.env.STORAGE_PROVIDER || 'none').toLowerCase() as 'none' | 'supabase',
  supabaseUrl: (process.env.SUPABASE_URL || '').replace(/\/+$/, ''),
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  supabaseStorageBucket: process.env.SUPABASE_STORAGE_BUCKET || 'workdesk-private',
  tempPasswordExpiryHours: Number(process.env.TEMP_PASSWORD_EXPIRY_HOURS || 72),
  requireMfaForAdminsInProd: process.env.REQUIRE_MFA_FOR_ADMINS_IN_PROD !== 'false',

  // Email Provider Configuration (NONE | SMTP | BREVO | ZOHO_SMTP)
  emailProvider: (process.env.EMAIL_PROVIDER || 'NONE').toUpperCase(),
  smtpHost: process.env.SMTP_HOST || '',
  smtpPort: Number(process.env.SMTP_PORT || 587),
  smtpSecure: process.env.SMTP_SECURE === 'true',
  smtpUser: process.env.SMTP_USER || '',
  smtpPass: process.env.SMTP_PASS || '',
  emailFrom: process.env.EMAIL_FROM || 'support.healbharat@gmail.com',
  emailFromName: process.env.EMAIL_FROM_NAME || 'Heal Bharat WorkDesk',
  emailWebhookSecret: process.env.EMAIL_WEBHOOK_SECRET || '',

  // Malware Scanner Configuration (e.g., private ClamAV HTTP/TCP bridge)
  malwareScannerUrl: (process.env.MALWARE_SCANNER_URL || '').trim(),
  malwareScannerSecret: (process.env.MALWARE_SCANNER_SECRET || '').trim(),
  allowBuiltinScannerOnly: process.env.ALLOW_BUILTIN_SCANNER_ONLY === 'true',

  // Cloud Scheduler / Cron authentication secret
  schedulerSecret: process.env.SCHEDULER_SECRET || '',
};

export function isEmailProviderConfigured(): boolean {
  return Boolean(
    env.emailProvider !== 'NONE' &&
      env.smtpHost &&
      env.smtpUser &&
      env.smtpPass &&
      env.emailFrom
  );
}

export function isMalwareScannerConfigured(): boolean {
  return Boolean(env.malwareScannerUrl || (!env.isProduction && env.allowBuiltinScannerOnly));
}

export function isStorageConfigured(): boolean {
  if (process.env.NODE_ENV === 'test') return true;
  return Boolean(
    env.storageProvider === 'supabase' &&
      env.supabaseUrl &&
      env.supabaseServiceRoleKey &&
      env.supabaseStorageBucket
  );
}
