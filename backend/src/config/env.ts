import dotenv from 'dotenv';

dotenv.config();

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT || 5000),
  appBaseUrl:
    process.env.APP_BASE_URL ||
    (process.env.NODE_ENV === 'production'
      ? 'https://heal-bharat-workdesk.web.app'
      : 'http://localhost:5173'),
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

  // Email Provider Configuration (NONE | GMAIL | SMTP | BREVO | ZOHO_SMTP)
  emailProvider: (
    process.env.NODE_ENV === 'test' ? 'NONE' : process.env.EMAIL_PROVIDER || 'NONE'
  ).toUpperCase(),
  smtpHost:
    process.env.SMTP_HOST ||
    ((process.env.EMAIL_PROVIDER || '').toUpperCase() === 'GMAIL' ? 'smtp.gmail.com' : ''),
  smtpPort: Number(
    process.env.SMTP_PORT || ((process.env.EMAIL_PROVIDER || '').toUpperCase() === 'GMAIL' ? 465 : 587)
  ),
  smtpSecure:
    process.env.SMTP_SECURE !== undefined && process.env.SMTP_SECURE !== ''
      ? process.env.SMTP_SECURE === 'true'
      : (process.env.EMAIL_PROVIDER || '').toUpperCase() === 'GMAIL',
  smtpUser:
    process.env.SMTP_USER ||
    ((process.env.EMAIL_PROVIDER || '').toUpperCase() === 'GMAIL'
      ? 'support.careerpluse@gmail.com'
      : ''),
  smtpPass: (process.env.SMTP_PASS || '').trim(),
  emailFrom: process.env.EMAIL_FROM || 'support.careerpluse@gmail.com',
  emailFromName: process.env.EMAIL_FROM_NAME || 'Heal Bharat WorkDesk',
  emailWebhookSecret: process.env.EMAIL_WEBHOOK_SECRET || '',
  brevoApiKey: (process.env.BREVO_API_KEY || '').trim(),
  resendApiKey: (process.env.RESEND_API_KEY || '').trim(),
  gmailWebhookUrl: (process.env.GMAIL_WEBHOOK_URL || '').trim(),
  gmailWebhookSecret: (process.env.GMAIL_WEBHOOK_SECRET || '').trim(),

  // Malware Scanner Configuration (e.g., private ClamAV HTTP/TCP bridge)
  malwareScannerUrl: (process.env.MALWARE_SCANNER_URL || '').trim(),
  malwareScannerSecret: (process.env.MALWARE_SCANNER_SECRET || '').trim(),
  allowBuiltinScannerOnly: process.env.ALLOW_BUILTIN_SCANNER_ONLY === 'true',

  // Cloud Scheduler / Cron authentication secret
  schedulerSecret: process.env.SCHEDULER_SECRET || '',

  // Google Calendar OAuth 2.0 (Interview Management Google Meet generation)
  googleOAuthClientId: (process.env.GOOGLE_OAUTH_CLIENT_ID || '').trim(),
  googleOAuthClientSecret: (process.env.GOOGLE_OAUTH_CLIENT_SECRET || '').trim(),
  googleOAuthRedirectUri: (process.env.GOOGLE_OAUTH_REDIRECT_URI || '').trim(),
  googleTokenEncryptionKey: (process.env.GOOGLE_TOKEN_ENCRYPTION_KEY || '').trim(),
};

export function isEmailProviderConfigured(): boolean {
  if (env.emailProvider === 'NONE') return false;
  if (env.emailProvider === 'BREVO_API') return Boolean(env.brevoApiKey && env.emailFrom);
  if (env.emailProvider === 'RESEND') return Boolean(env.resendApiKey && env.emailFrom);
  if (env.emailProvider === 'GMAIL_WEBHOOK') return Boolean(env.gmailWebhookUrl && env.emailFrom);
  return Boolean(
    env.smtpHost &&
      env.smtpUser &&
      env.smtpPass &&
      env.emailFrom
  );
}

export function getSafeEmailConfigStatus() {
  const isHttps = ['BREVO_API', 'RESEND', 'GMAIL_WEBHOOK'].includes(env.emailProvider);
  return {
    configured: isEmailProviderConfigured(),
    provider: env.emailProvider,
    host: isHttps ? 'HTTPS API (Port 443)' : env.smtpHost || 'Not configured',
    port: isHttps ? 443 : env.smtpPort,
    secure: isHttps ? true : env.smtpSecure,
    fromEmail: env.emailFrom,
    fromName: env.emailFromName,
    hasUser: isHttps ? true : Boolean(env.smtpUser),
    hasPass: isHttps
      ? Boolean(env.brevoApiKey || env.resendApiKey || env.gmailWebhookUrl)
      : Boolean(env.smtpPass),
  };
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

export function isGoogleCalendarOAuthConfigured(): boolean {
  return Boolean(
    env.googleOAuthClientId &&
      env.googleOAuthClientSecret &&
      env.googleOAuthRedirectUri
  );
}
