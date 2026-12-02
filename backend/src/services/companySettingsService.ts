import { DEFAULT_COMPANY_SETTINGS, type CompanySettings } from '@workdesk/shared';
import { adminDb } from '../config/firebase.js';

const SETTINGS_DOC_ID = 'default';
const CACHE_TTL_MS = 5 * 60 * 1000;

let cachedSettings: { data: CompanySettings; expiresAt: number } | null = null;

export function invalidateCompanySettingsCache(): void {
  cachedSettings = null;
}

export async function getCompanySettings(): Promise<CompanySettings> {
  if (process.env.NODE_ENV !== 'test' && cachedSettings && Date.now() < cachedSettings.expiresAt) {
    return cachedSettings.data;
  }

  const ref = adminDb.collection('companySettings').doc(SETTINGS_DOC_ID);
  const snap = await ref.get();

  if (snap.exists) {
    const data = snap.data() as CompanySettings;
    if (process.env.NODE_ENV !== 'test') {
      cachedSettings = { data, expiresAt: Date.now() + CACHE_TTL_MS };
    }
    return data;
  }

  const initial: CompanySettings = {
    id: SETTINGS_DOC_ID,
    ...DEFAULT_COMPANY_SETTINGS,
    updatedAt: new Date().toISOString(),
    updatedBy: 'SYSTEM',
  };

  await ref.set(initial);
  if (process.env.NODE_ENV !== 'test') {
    cachedSettings = { data: initial, expiresAt: Date.now() + CACHE_TTL_MS };
  }
  return initial;
}
