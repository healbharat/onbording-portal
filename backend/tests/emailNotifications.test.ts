import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

const store = new Map<string, Map<string, Record<string, unknown>>>();
function getCol(name: string) {
  if (!store.has(name)) store.set(name, new Map());
  return store.get(name)!;
}

const authUsers = new Map<
  string,
  {
    uid: string;
    email: string;
    emailVerified: boolean;
    disabled: boolean;
    tokensValidAfterTime?: string;
  }
>();

const mailSpies = vi.hoisted(() => ({
  sendMail: vi.fn(),
}));

vi.mock('nodemailer', () => ({
  default: {
    createTransport: () => ({
      sendMail: mailSpies.sendMail,
    }),
  },
}));

function makeDocRef(colName: string, docId: string) {
  return {
    id: docId,
    get: async () => {
      const data = getCol(colName).get(docId);
      return {
        exists: Boolean(data),
        id: docId,
        data: () => (data ? structuredClone(data) : undefined),
      };
    },
    set: async (data: Record<string, unknown>, opts?: { merge?: boolean }) => {
      const map = getCol(colName);
      if (opts?.merge && map.has(docId)) {
        map.set(docId, { ...map.get(docId), ...structuredClone(data) });
      } else {
        map.set(docId, structuredClone(data));
      }
    },
    update: async (updates: Record<string, unknown>) => {
      const map = getCol(colName);
      const existing = map.get(docId) || {};
      const next = structuredClone(existing);
      for (const [k, v] of Object.entries(updates)) {
        if (k.includes('.')) {
          const [p, c] = k.split('.');
          next[p!] = { ...(next[p!] as Record<string, unknown>), [c!]: v };
        } else {
          next[k] = v;
        }
      }
      map.set(docId, next);
    },
    delete: async () => {
      getCol(colName).delete(docId);
    },
  };
}

function makeQuery(
  colName: string,
  filters: Array<{ field: string; op: string; val: unknown }> = [],
  order?: { field: string; dir: 'asc' | 'desc' },
  lim?: number
) {
  return {
    where: (field: string, op: string, val: unknown) =>
      makeQuery(colName, [...filters, { field, op, val }], order, lim),
    orderBy: (field: string, dir: 'asc' | 'desc' = 'asc') =>
      makeQuery(colName, filters, { field, dir }, lim),
    limit: (n: number) => makeQuery(colName, filters, order, n),
    get: async () => {
      const map = getCol(colName);
      let docs = Array.from(map.entries()).map(([id, data]) => ({
        id,
        data: () => structuredClone(data),
        ref: makeDocRef(colName, id),
      }));
      for (const f of filters) {
        docs = docs.filter((d) => (f.op === '==' ? d.data()[f.field] === f.val : true));
      }
      if (order) {
        docs.sort((a, b) => {
          const va = a.data()[order.field] as string | number;
          const vb = b.data()[order.field] as string | number;
          if (va < vb) return order.dir === 'asc' ? -1 : 1;
          if (va > vb) return order.dir === 'asc' ? 1 : -1;
          return 0;
        });
      }
      if (lim !== undefined) docs = docs.slice(0, lim);
      return {
        empty: docs.length === 0,
        size: docs.length,
        docs,
        forEach: (cb: (doc: (typeof docs)[number]) => void) => docs.forEach(cb),
      };
    },
  };
}

vi.mock('../src/config/firebase.js', () => {
  const adminDb = {
    collection: (colName: string) => ({
      doc: (docId: string) => makeDocRef(colName, docId),
      ...makeQuery(colName),
    }),
    batch: () => {
      const ops: Array<() => Promise<void>> = [];
      return {
        set: (ref: ReturnType<typeof makeDocRef>, data: Record<string, unknown>) => {
          ops.push(() => ref.set(data));
        },
        update: (ref: ReturnType<typeof makeDocRef>, data: Record<string, unknown>) => {
          ops.push(() => ref.update(data));
        },
        commit: async () => {
          for (const op of ops) await op();
        },
      };
    },
    runTransaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
      const tx = {
        get: (ref: ReturnType<typeof makeDocRef>) => ref.get(),
        set: (ref: ReturnType<typeof makeDocRef>, data: Record<string, unknown>, opts?: { merge?: boolean }) =>
          ref.set(data, opts),
      };
      return fn(tx);
    },
  };

  const adminAuth = {
    verifyIdToken: async (token: string) => {
      const parts = token.split(':');
      const uid = parts[1];
      const u = uid ? authUsers.get(uid) : undefined;
      if (!u) throw new Error('Invalid token');
      return {
        uid: u.uid,
        email: u.email,
        auth_time: Math.floor(Date.now() / 1000),
        firebase: { sign_in_second_factor: parts[2] === 'mfa' ? 'totp' : undefined },
      };
    },
    getUser: async (uid: string) => authUsers.get(uid),
    getUserByEmail: async (email: string) => {
      for (const u of authUsers.values()) {
        if (u.email === email) return u;
      }
      const err = new Error('Not found') as Error & { code: string };
      err.code = 'auth/user-not-found';
      throw err;
    },
    createUser: async (input: { email: string; emailVerified?: boolean; disabled?: boolean }) => {
      const uid = `created-${authUsers.size + 1}`;
      const rec = {
        uid,
        email: input.email,
        emailVerified: Boolean(input.emailVerified),
        disabled: Boolean(input.disabled),
        tokensValidAfterTime: new Date().toISOString(),
      };
      authUsers.set(uid, rec);
      return rec;
    },
    setCustomUserClaims: async () => {},
    generatePasswordResetLink: async (email: string) =>
      `https://heal-bharat-workdesk.firebaseapp.com/__/auth/action?mode=resetPassword&oobCode=secret-token-123&email=${encodeURIComponent(email)}`,
    revokeRefreshTokens: async () => {},
  };

  return { firebaseApp: {}, adminAuth, adminDb, adminStorage: {}, FieldValue: {} };
});

import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { resolveSafePortalUrl, sendEmail } from '../src/services/emailService.js';

const app = createApp();

function seedAdmin(uid = 'admin-1') {
  const now = new Date().toISOString();
  authUsers.set(uid, { uid, email: 'admin@healbharat.test', emailVerified: true, disabled: false });
  getCol('users').set(uid, {
    uid,
    email: 'admin@healbharat.test',
    role: 'ADMIN',
    accountStatus: 'ACTIVE',
    accountSetupStatus: 'COMPLETED',
    emailVerified: true,
    firstLoginCompleted: true,
    mustChangePassword: false,
    profileCompleted: true,
    permissions: ['ALL'],
    createdAt: now,
    updatedAt: now,
  });
  return `token:${uid}:mfa`;
}

function seedStudent(uid = 'stu-email-1', candidateId = 'HB-CAN-2026-0101') {
  const now = new Date().toISOString();
  authUsers.set(uid, { uid, email: 'student101@example.com', emailVerified: true, disabled: false });
  getCol('users').set(uid, {
    uid,
    email: 'student101@example.com',
    displayName: 'Aarav Patel',
    role: 'STUDENT',
    accountStatus: 'ACTIVE',
    accountSetupStatus: 'COMPLETED',
    emailVerified: true,
    firstLoginCompleted: true,
    mustChangePassword: false,
    profileCompleted: true,
    permissions: [],
    createdAt: now,
    updatedAt: now,
  });
  getCol('candidates').set(uid, {
    uid,
    candidateId,
    fullName: 'Aarav Patel',
    email: 'student101@example.com',
    profileStatus: 'COMPLETED',
    profileCompletionPercentage: 100,
    onboardingStatus: 'AWAITING_ASSIGNMENT',
    personalInformation: {
      fullLegalName: 'Aarav Patel',
      registeredEmail: 'student101@example.com',
    },
    administrativeInformation: {
      designation: 'Backend Engineering Intern',
      departmentName: 'Engineering',
      reportingManager: 'Tech Lead',
      internshipStartDate: '2026-12-15',
      internshipEndDate: '2027-03-15',
      internshipDuration: '3 Months',
    },
    createdAt: now,
    updatedAt: now,
  });
  return `token:${uid}`;
}

async function activateSetup(adminToken: string) {
  for (const key of ['DP02', 'DP03', 'DP04', 'DP06', 'DP07', 'DP08', 'DP09', 'DP10']) {
    await request(app)
      .post(`/api/v1/admin/onboarding-setup/templates/${key}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
  }
  await request(app)
    .post('/api/v1/admin/onboarding-setup/activate')
    .set('Authorization', `Bearer ${adminToken}`);
}

describe('Transactional Email System, Gmail SMTP, Outbox Retry & Security', () => {
  beforeEach(() => {
    store.clear();
    authUsers.clear();
    mailSpies.sendMail.mockReset();
    env.emailProvider = 'GMAIL';
    env.smtpHost = 'smtp.gmail.com';
    env.smtpPort = 465;
    env.smtpSecure = true;
    env.smtpUser = 'support.careerpluse@gmail.com';
    env.smtpPass = 'test-app-password';
    env.emailFrom = 'support.careerpluse@gmail.com';
  });

  it('sends branded Offer Letter email with deep-link CTA and prevents duplicate sends via idempotency', async () => {
    const adminToken = seedAdmin();
    const stuToken = seedStudent();
    await activateSetup(adminToken);

    mailSpies.sendMail.mockResolvedValue({ messageId: '<msg-offer-1@gmail.com>' });

    const offerRes = await request(app)
      .post('/api/v1/admin/offer-letters')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        candidateUid: 'stu-email-1',
        designation: 'Backend Engineering Intern',
        departmentName: 'Engineering',
        internshipType: 'STIPEND',
        internshipMode: 'REMOTE',
        reportingManager: 'Tech Lead',
        internshipStartDate: '2026-12-15',
        internshipEndDate: '2027-03-15',
        duration: '3 Months',
        stipendType: 'PAID',
        stipendAmount: 18000,
        expiryDate: '2026-12-25',
        authorizedSignatoryName: 'HR Head',
        authorizedSignatoryDesignation: 'Director HR',
      });
    expect(offerRes.status).toBe(201);
    const offerId = offerRes.body.data.id as string;

    const issueRes = await request(app)
      .post(`/api/v1/admin/offer-letters/${offerId}/issue`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(issueRes.status).toBe(200);
    expect(issueRes.body.data.status).toBe('ISSUED');

    const offerCall = mailSpies.sendMail.mock.calls.find((c) =>
      String(c[0]?.subject || '').includes('Offer Letter Is Ready')
    )?.[0];
    expect(offerCall).toBeDefined();
    expect(offerCall.from).toContain('support.careerpluse@gmail.com');
    expect(offerCall.to).toBe('student101@example.com');
    expect(offerCall.html).toContain('Heal Bharat Services LLP');
    expect(offerCall.html).toContain('Aarav Patel');
    expect(offerCall.html).toContain('HB-CAN-2026-0101');
    expect(offerCall.html).toContain('/student/offer-letter');
    expect(offerCall.html).toContain('View &amp; Accept Offer Letter');
    expect(offerCall.text).toContain('/student/offer-letter');

    // Duplicate send with same idempotencyKey is deduplicated
    const dup = await sendEmail({
      to: 'student101@example.com',
      subject: 'Dup Offer',
      html: '<p>Dup</p>',
      text: 'Dup',
      idempotencyKey: `offer_issue:${offerId}:v1`,
    });
    expect(dup.deduplicated).toBe(true);

    // Student is blocked from admin email endpoints
    const forbidden = await request(app)
      .get('/api/v1/admin/email-status')
      .set('Authorization', `Bearer ${stuToken}`);
    expect(forbidden.status).toBe(403);
  });

  it('does not block Offer Letter issuance on SMTP failure and allows safe manual retry', async () => {
    const adminToken = seedAdmin();
    seedStudent();
    await activateSetup(adminToken);

    mailSpies.sendMail.mockRejectedValue(new Error('535 5.7.8 Username and Password not accepted'));

    const offerRes = await request(app)
      .post('/api/v1/admin/offer-letters')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        candidateUid: 'stu-email-1',
        designation: 'Backend Engineering Intern',
        departmentName: 'Engineering',
        internshipType: 'STIPEND',
        internshipMode: 'REMOTE',
        reportingManager: 'Tech Lead',
        internshipStartDate: '2026-12-15',
        internshipEndDate: '2027-03-15',
        duration: '3 Months',
        stipendType: 'PAID',
        stipendAmount: 18000,
        expiryDate: '2026-12-25',
        authorizedSignatoryName: 'HR Head',
        authorizedSignatoryDesignation: 'Director HR',
      });
    const offerId = offerRes.body.data.id as string;

    const issueRes = await request(app)
      .post(`/api/v1/admin/offer-letters/${offerId}/issue`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(issueRes.status).toBe(200);
    expect(issueRes.body.data.status).toBe('ISSUED');

    // Admin email logs show FAILED status
    const logsRes = await request(app)
      .get('/api/v1/admin/email-logs?status=FAILED')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(logsRes.status).toBe(200);
    expect(logsRes.body.data.items.length).toBeGreaterThan(0);
    const failedLogId = logsRes.body.data.items[0].id as string;

    // Recover SMTP and safely retry
    mailSpies.sendMail.mockResolvedValue({ messageId: '<retry-ok@gmail.com>' });
    const retryRes = await request(app)
      .post(`/api/v1/admin/email-logs/${failedLogId}/retry`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(retryRes.status).toBe(200);
    expect(retryRes.body.data.sent).toBe(true);
    expect(getCol('emailLogs').get(failedLogId)?.status).toBe('PROVIDER_ACCEPTED');
    expect(getCol('emailLogs').get(failedLogId)?.retryCount).toBe(1);

    // Email status endpoint never exposes smtpPass
    const statusRes = await request(app)
      .get('/api/v1/admin/email-status')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.hasPass).toBe(true);
    expect(JSON.stringify(statusRes.body.data)).not.toContain('test-app-password');
  });

  it('prevents open redirects in resolveSafePortalUrl', () => {
    expect(resolveSafePortalUrl('https://evil.example.com/steal')).toMatch(/\/student\/dashboard$/);
    expect(resolveSafePortalUrl('//evil.example.com')).toMatch(/\/student\/dashboard$/);
    expect(resolveSafePortalUrl('/student/offer-letter')).toMatch(/\/student\/offer-letter$/);
  });

  it('automatically sends branded Welcome & Onboarding Guide email on candidate creation, redacts tokens from logs, preserves account on SMTP failure, and rate-limits resends', async () => {
    const adminToken = seedAdmin();
    mailSpies.sendMail.mockResolvedValue({ messageId: '<welcome-1@gmail.com>' });

    const createRes = await request(app)
      .post('/api/v1/admin/candidates')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: 'newstudent@example.com',
        temporaryPassword: 'TempPass!2026Strong',
        requirePasswordChange: true,
        sendInvitation: false, // Even if false, Welcome Email MUST be sent automatically
        accountStatus: 'ACTIVE',
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.data.invitation.created).toBe(true);
    expect(createRes.body.data.invitation.emailSent).toBe(true);

    const welcomeMail = mailSpies.sendMail.mock.calls.find((c) =>
      String(c[0]?.subject || '').includes('WorkDesk Account Is Ready')
    )?.[0];
    expect(welcomeMail).toBeDefined();
    expect(welcomeMail.to).toBe('newstudent@example.com');
    expect(welcomeMail.subject).toBe(
      'Welcome to Heal Bharat Services LLP | Your WorkDesk Account Is Ready'
    );
    expect(welcomeMail.html).toContain('Activate My WorkDesk Account');
    expect(welcomeMail.html).toContain('View Onboarding Guide');
    expect(welcomeMail.html).toContain('DP01');
    expect(welcomeMail.html).toContain('DP10');
    expect(welcomeMail.html).toContain('https://healbharatservices.com');
    expect(welcomeMail.html).not.toContain('TempPass!2026Strong');

    // Stored logs never expose raw oobCode token
    const storedLogs = Array.from(getCol('emailLogs').values());
    expect(JSON.stringify(storedLogs)).not.toContain('secret-token-123');
    expect(JSON.stringify(Array.from(getCol('auditLogs').values()))).not.toContain('secret-token-123');

    // Rapid resend within 60s is rate-limited
    const uid = createRes.body.data.user.uid as string;
    const rapidResend = await request(app)
      .post(`/api/v1/admin/candidates/${uid}/send-invitation`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(rapidResend.status).toBe(400);

    // SMTP failure does not roll back account creation
    mailSpies.sendMail.mockRejectedValue(new Error('Temporary SMTP failure'));
    const failCreate = await request(app)
      .post('/api/v1/admin/candidates')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: 'smtpfail@example.com',
        temporaryPassword: 'TempPass!2026Strong',
        requirePasswordChange: true,
        accountStatus: 'ACTIVE',
      });
    expect(failCreate.status).toBe(201);
    expect(failCreate.body.data.invitation.emailSent).toBe(false);
    expect(failCreate.body.data.invitation.status).toBe('FAILED');
  });

  it('dispatches emails via HTTPS port 443 when configured for GMAIL_WEBHOOK or BREVO_API (bypassing blocked SMTP ports on Render Free)', async () => {
    env.emailProvider = 'GMAIL_WEBHOOK';
    env.gmailWebhookUrl = 'https://script.google.com/macros/s/test-bridge/exec';
    env.gmailWebhookSecret = 'bridge-secret';

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, messageId: 'gmail_https_123' }),
    } as Response);

    const res = await sendEmail({
      to: 'student@example.com',
      subject: 'Test HTTPS Bridge',
      html: '<p>Hello</p>',
      text: 'Hello',
    });

    expect(res.sent).toBe(true);
    expect(res.providerReference).toBe('gmail_https_123');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    fetchSpy.mockRestore();
  });
});
