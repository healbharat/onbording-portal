import crypto from 'node:crypto';
import type { GoogleCalendarConnectionStatus } from '@workdesk/shared';
import { env, isGoogleCalendarOAuthConfigured } from '../config/env.js';
import { adminDb } from '../config/firebase.js';
import { AppError } from '../utils/errors.js';

const GOOGLE_AUTH_DOC = 'googleCalendarAuth/default';
const CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/userinfo.email',
].join(' ');

interface StoredGoogleOAuthDoc {
  id: 'default';
  organizerEmail: string;
  encryptedRefreshToken: string;
  encryptedAccessToken: string | null;
  accessTokenExpiresAt: number;
  scope: string;
  connectedBy: string;
  connectedAt: string;
  updatedAt: string;
}

function getEncryptionKey(): Buffer {
  const source =
    env.googleTokenEncryptionKey ||
    `${env.googleOAuthClientSecret}:${env.firebaseProjectId}:workdesk-gcal-key`;
  return crypto.createHash('sha256').update(source).digest();
}

function getStateSigningSecret(): string {
  return (
    env.googleTokenEncryptionKey ||
    env.googleOAuthClientSecret ||
    env.schedulerSecret ||
    `${env.firebaseProjectId}-oauth-state`
  );
}

export function encryptSecret(plainText: string): string {
  const iv = crypto.randomBytes(12);
  const key = getEncryptionKey();
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64')}.${tag.toString('base64')}.${encrypted.toString('base64')}`;
}

export function decryptSecret(cipherText: string): string {
  const parts = cipherText.split('.');
  if (parts.length !== 3) {
    throw new AppError(500, 'TOKEN_DECRYPT_FAILED', 'Stored Google OAuth token format is invalid.');
  }
  const [ivB64, tagB64, dataB64] = parts;
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function createGoogleOAuthState(adminUid: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      uid: adminUid,
      exp: Date.now() + 10 * 60 * 1000,
      nonce: crypto.randomBytes(8).toString('hex'),
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getStateSigningSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyGoogleOAuthState(state: string): { uid: string } {
  const parts = state.split('.');
  if (parts.length !== 2) {
    throw new AppError(400, 'INVALID_OAUTH_STATE', 'Invalid Google OAuth state parameter.');
  }
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getStateSigningSecret())
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    throw new AppError(400, 'INVALID_OAUTH_STATE', 'Google OAuth state signature mismatch.');
  }
  const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
    uid?: string;
    exp?: number;
  };
  if (!parsed.uid || !parsed.exp || Date.now() > parsed.exp) {
    throw new AppError(400, 'EXPIRED_OAUTH_STATE', 'Google OAuth state has expired. Please try again.');
  }
  return { uid: parsed.uid };
}

export async function getGoogleCalendarConnectionStatus(): Promise<GoogleCalendarConnectionStatus> {
  const oauthConfigured = isGoogleCalendarOAuthConfigured();
  const snap = await adminDb.doc(GOOGLE_AUTH_DOC).get();
  if (!snap.exists) {
    return {
      oauthConfigured,
      connected: false,
      organizerEmail: null,
      connectedAt: null,
      connectedBy: null,
      scope: null,
    };
  }
  const data = snap.data() as StoredGoogleOAuthDoc;
  return {
    oauthConfigured,
    connected: Boolean(data.encryptedRefreshToken),
    organizerEmail: data.organizerEmail || null,
    connectedAt: data.connectedAt || null,
    connectedBy: data.connectedBy || null,
    scope: data.scope || null,
  };
}

export function buildGoogleCalendarAuthUrl(adminUid: string): string {
  if (!isGoogleCalendarOAuthConfigured()) {
    throw new AppError(
      503,
      'GOOGLE_OAUTH_NOT_CONFIGURED',
      'Google Calendar OAuth credentials (GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, GOOGLE_OAUTH_REDIRECT_URI) are not configured on the server.'
    );
  }
  const state = createGoogleOAuthState(adminUid);
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', env.googleOAuthClientId);
  url.searchParams.set('redirect_uri', env.googleOAuthRedirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', CALENDAR_SCOPES);
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('prompt', 'consent');
  url.searchParams.set('include_granted_scopes', 'true');
  url.searchParams.set('state', state);
  return url.toString();
}

export async function exchangeGoogleOAuthCode(params: {
  code: string;
  adminUid: string;
}): Promise<{ organizerEmail: string }> {
  if (!isGoogleCalendarOAuthConfigured()) {
    throw new AppError(
      503,
      'GOOGLE_OAUTH_NOT_CONFIGURED',
      'Google Calendar OAuth is not configured on the server.'
    );
  }

  const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code: params.code,
      client_id: env.googleOAuthClientId,
      client_secret: env.googleOAuthClientSecret,
      redirect_uri: env.googleOAuthRedirectUri,
      grant_type: 'authorization_code',
    }),
  });

  const tokenJson = (await tokenResp.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    error?: string;
    error_description?: string;
  };

  if (!tokenResp.ok || !tokenJson.access_token) {
    throw new AppError(
      502,
      'GOOGLE_OAUTH_TOKEN_ERROR',
      tokenJson.error_description || tokenJson.error || 'Failed to exchange Google OAuth code.'
    );
  }

  const existingSnap = await adminDb.doc(GOOGLE_AUTH_DOC).get();
  const existing = existingSnap.exists ? (existingSnap.data() as StoredGoogleOAuthDoc) : null;
  const refreshToken =
    tokenJson.refresh_token ||
    (existing?.encryptedRefreshToken ? decryptSecret(existing.encryptedRefreshToken) : '');

  if (!refreshToken) {
    throw new AppError(
      400,
      'GOOGLE_REFRESH_TOKEN_MISSING',
      'Google did not return a refresh token. Please revoke prior app access and reconnect with consent.'
    );
  }

  const userInfoResp = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
  });
  const userInfo = (await userInfoResp.json().catch(() => ({}))) as { email?: string };
  if (!userInfoResp.ok || !userInfo.email) {
    throw new AppError(502, 'GOOGLE_USERINFO_ERROR', 'Unable to verify authorized Google account email.');
  }

  const now = new Date().toISOString();
  const stored: StoredGoogleOAuthDoc = {
    id: 'default',
    organizerEmail: userInfo.email,
    encryptedRefreshToken: encryptSecret(refreshToken),
    encryptedAccessToken: encryptSecret(tokenJson.access_token),
    accessTokenExpiresAt: Date.now() + (tokenJson.expires_in || 3600) * 1000,
    scope: tokenJson.scope || CALENDAR_SCOPES,
    connectedBy: params.adminUid,
    connectedAt: existing?.connectedAt || now,
    updatedAt: now,
  };

  await adminDb.doc(GOOGLE_AUTH_DOC).set(stored);
  return { organizerEmail: userInfo.email };
}

export async function disconnectGoogleCalendar(): Promise<void> {
  await adminDb.doc(GOOGLE_AUTH_DOC).delete();
}

async function getValidAccessToken(): Promise<{ accessToken: string; organizerEmail: string }> {
  const snap = await adminDb.doc(GOOGLE_AUTH_DOC).get();
  if (!snap.exists) {
    throw new AppError(
      412,
      'GOOGLE_CALENDAR_NOT_CONNECTED',
      'Google Calendar is not connected. Please connect an HR Google Account before scheduling.'
    );
  }

  const doc = snap.data() as StoredGoogleOAuthDoc;
  if (!doc.encryptedRefreshToken) {
    throw new AppError(
      412,
      'GOOGLE_CALENDAR_NOT_CONNECTED',
      'Google Calendar authorization is incomplete. Please reconnect Google Calendar.'
    );
  }

  if (doc.encryptedAccessToken && doc.accessTokenExpiresAt > Date.now() + 60_000) {
    return {
      accessToken: decryptSecret(doc.encryptedAccessToken),
      organizerEmail: doc.organizerEmail,
    };
  }

  if (!isGoogleCalendarOAuthConfigured()) {
    throw new AppError(
      503,
      'GOOGLE_OAUTH_NOT_CONFIGURED',
      'Google Calendar OAuth client credentials are missing on the server.'
    );
  }

  const refreshToken = decryptSecret(doc.encryptedRefreshToken);
  const refreshResp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.googleOAuthClientId,
      client_secret: env.googleOAuthClientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });

  const refreshJson = (await refreshResp.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };

  if (!refreshResp.ok || !refreshJson.access_token) {
    throw new AppError(
      502,
      'GOOGLE_OAUTH_REFRESH_FAILED',
      refreshJson.error_description ||
        refreshJson.error ||
        'Google Calendar authorization expired. Please reconnect Google Calendar.'
    );
  }

  await adminDb.doc(GOOGLE_AUTH_DOC).update({
    encryptedAccessToken: encryptSecret(refreshJson.access_token),
    accessTokenExpiresAt: Date.now() + (refreshJson.expires_in || 3600) * 1000,
    updatedAt: new Date().toISOString(),
  });

  return {
    accessToken: refreshJson.access_token,
    organizerEmail: doc.organizerEmail,
  };
}

export async function createGoogleMeetEvent(params: {
  interviewId: string;
  summary: string;
  description: string;
  startIso: string;
  endIso: string;
  timeZone: string;
  candidateEmail: string;
  candidateName: string;
  interviewerEmail: string;
  interviewerName: string;
  conferenceRequestId: string;
}): Promise<{
  calendarEventId: string;
  meetLink: string;
  organizerEmail: string;
}> {
  const { accessToken, organizerEmail } = await getValidAccessToken();

  const resp = await fetch(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1&sendUpdates=all',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        summary: params.summary,
        description: params.description,
        start: { dateTime: params.startIso, timeZone: params.timeZone },
        end: { dateTime: params.endIso, timeZone: params.timeZone },
        attendees: [
          { email: params.candidateEmail, displayName: params.candidateName },
          { email: params.interviewerEmail, displayName: params.interviewerName },
        ],
        conferenceData: {
          createRequest: {
            requestId: params.conferenceRequestId,
            conferenceSolutionKey: { type: 'hangoutsMeet' },
          },
        },
        reminders: {
          useDefault: false,
          overrides: [
            { method: 'email', minutes: 60 },
            { method: 'popup', minutes: 15 },
          ],
        },
      }),
    }
  );

  const data = (await resp.json().catch(() => ({}))) as {
    id?: string;
    hangoutLink?: string;
    conferenceData?: {
      entryPoints?: Array<{ entryPointType?: string; uri?: string }>;
    };
    error?: { message?: string };
  };

  if (!resp.ok || !data.id) {
    throw new AppError(
      502,
      'GOOGLE_MEET_CREATION_FAILED',
      data.error?.message || `Google Calendar API failed with status ${resp.status}.`
    );
  }

  const videoEntry = data.conferenceData?.entryPoints?.find(
    (ep) => ep.entryPointType === 'video' && ep.uri
  )?.uri;
  const meetLink = (data.hangoutLink || videoEntry || '').trim();

  if (!meetLink || !meetLink.startsWith('https://meet.google.com/')) {
    throw new AppError(
      502,
      'GOOGLE_MEET_LINK_MISSING',
      'Google Calendar created an event without a valid Google Meet link. No invitation email was sent.'
    );
  }

  return {
    calendarEventId: data.id,
    meetLink,
    organizerEmail,
  };
}

export async function updateGoogleCalendarEvent(params: {
  calendarEventId: string;
  startIso: string;
  endIso: string;
  timeZone: string;
  summary?: string;
  description?: string;
}): Promise<void> {
  const { accessToken } = await getValidAccessToken();
  const resp = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(
      params.calendarEventId
    )}?sendUpdates=all`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ...(params.summary ? { summary: params.summary } : {}),
        ...(params.description ? { description: params.description } : {}),
        start: { dateTime: params.startIso, timeZone: params.timeZone },
        end: { dateTime: params.endIso, timeZone: params.timeZone },
      }),
    }
  );
  if (!resp.ok) {
    const data = (await resp.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new AppError(
      502,
      'GOOGLE_CALENDAR_UPDATE_FAILED',
      data.error?.message || `Failed to update Google Calendar event (${resp.status}).`
    );
  }
}

export async function cancelGoogleCalendarEvent(calendarEventId: string): Promise<void> {
  const { accessToken } = await getValidAccessToken();
  const resp = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(
      calendarEventId
    )}?sendUpdates=all`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  // 404/410 means already deleted on Google Calendar — treat as idempotent success
  if (!resp.ok && resp.status !== 404 && resp.status !== 410) {
    const data = (await resp.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new AppError(
      502,
      'GOOGLE_CALENDAR_CANCEL_FAILED',
      data.error?.message || `Failed to cancel Google Calendar event (${resp.status}).`
    );
  }
}
