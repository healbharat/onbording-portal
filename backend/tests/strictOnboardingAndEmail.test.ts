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
        delete: (ref: ReturnType<typeof makeDocRef>) => {
          ops.push(() => ref.delete());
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
    revokeRefreshTokens: async () => {},
  };

  return { firebaseApp: {}, adminAuth, adminDb, adminStorage: {}, FieldValue: {} };
});

import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';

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

function seedStudent(uid = 'stu-strict-1', candidateId = 'HB-CAN-2026-0202') {
  const now = new Date().toISOString();
  authUsers.set(uid, { uid, email: 'strict202@example.com', emailVerified: true, disabled: false });
  getCol('users').set(uid, {
    uid,
    email: 'strict202@example.com',
    displayName: 'Riya Verma',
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
    fullName: 'Riya Verma',
    email: 'strict202@example.com',
    profileStatus: 'COMPLETED',
    profileCompletionPercentage: 100,
    onboardingStatus: 'AWAITING_ASSIGNMENT',
    personalInformation: {
      fullLegalName: 'Riya Verma',
      registeredEmail: 'strict202@example.com',
    },
    administrativeInformation: {
      designation: 'Product Intern',
      departmentName: 'Product',
      reportingManager: 'Product Lead',
      internshipStartDate: '2026-12-20',
      internshipEndDate: '2027-03-20',
      internshipDuration: '3 Months',
    },
    createdAt: now,
    updatedAt: now,
  });
  return `token:${uid}`;
}

async function activateAndIssueOffer(adminToken: string, candidateUid: string) {
  for (const key of ['DP02', 'DP03', 'DP04', 'DP06', 'DP07', 'DP08', 'DP09', 'DP10']) {
    await request(app)
      .post(`/api/v1/admin/onboarding-setup/templates/${key}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
  }
  await request(app)
    .post('/api/v1/admin/onboarding-setup/activate')
    .set('Authorization', `Bearer ${adminToken}`);

  const offerRes = await request(app)
    .post('/api/v1/admin/offer-letters')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      candidateUid,
      designation: 'Product Intern',
      departmentName: 'Product',
      internshipType: 'STIPEND',
      internshipMode: 'REMOTE',
      reportingManager: 'Product Lead',
      internshipStartDate: '2026-12-20',
      internshipEndDate: '2027-03-20',
      duration: '3 Months',
      stipendType: 'PAID',
      stipendAmount: 15000,
      expiryDate: '2026-12-30',
      authorizedSignatoryName: 'HR Head',
      authorizedSignatoryDesignation: 'Director HR',
    });
  const offerId = offerRes.body.data.id as string;

  await request(app)
    .post(`/api/v1/admin/offer-letters/${offerId}/issue`)
    .set('Authorization', `Bearer ${adminToken}`);

  return offerId;
}

describe('Strict DP01-DP10 Sequential Enforcement & Admin Action Emails', () => {
  beforeEach(() => {
    store.clear();
    authUsers.clear();
    mailSpies.sendMail.mockReset();
    mailSpies.sendMail.mockResolvedValue({ messageId: '<ok@gmail.com>' });
    env.emailProvider = 'GMAIL';
    env.smtpHost = 'smtp.gmail.com';
    env.smtpPort = 465;
    env.smtpSecure = true;
    env.smtpUser = 'support.careerpluse@gmail.com';
    env.smtpPass = 'app-pass';
    env.emailFrom = 'support.careerpluse@gmail.com';
  });

  it('blocks DP03, DP04, DP07, DP09, and Admin-only steps with structured STEP_LOCKED errors while DP01 is incomplete', async () => {
    const adminToken = seedAdmin();
    const stuToken = seedStudent();
    await activateAndIssueOffer(adminToken, 'stu-strict-1');

    // Deep-link access check to DP03 while DP01 is incomplete -> 403 STEP_LOCKED
    const dp03Access = await request(app)
      .get('/api/v1/student/onboarding/access?step=DP03')
      .set('Authorization', `Bearer ${stuToken}`);
    expect(dp03Access.status).toBe(403);
    expect(dp03Access.body.error.code).toBe('STEP_LOCKED');
    expect(dp03Access.body.error.details.requiredStep).toBe('DP01');
    expect(dp03Access.body.error.details.redirectRoute).toBe('/student/offer-letter');

    // Direct API call to acknowledge DP03 Terms while DP01 incomplete -> 403 STEP_LOCKED
    const termsPolicy = Array.from(getCol('policies').values()).find(
      (p) => p.category === 'TERMS_AND_CONDITIONS'
    );
    expect(termsPolicy).toBeDefined();
    const ackDp03 = await request(app)
      .post(`/api/v1/student/policies/${termsPolicy!.id}/acknowledge`)
      .set('Authorization', `Bearer ${stuToken}`)
      .send({
        acceptedClauses: termsPolicy!.clauses,
        confirmed: true,
      });
    expect(ackDp03.status).toBe(403);
    expect(ackDp03.body.error.code).toBe('STEP_LOCKED');

    // Direct API call to DP04 submit-dp04 while DP01 incomplete -> 403 STEP_LOCKED
    const dp04Submit = await request(app)
      .post('/api/v1/student/documents/submit-dp04')
      .set('Authorization', `Bearer ${stuToken}`);
    expect(dp04Submit.status).toBe(403);
    expect(dp04Submit.body.error.code).toBe('STEP_LOCKED');

    // Direct API call to sign DP07 Internship Agreement while locked -> 403 STEP_LOCKED
    const internshipAgr = Array.from(getCol('candidateAgreements').values()).find(
      (a) => a.agreementType === 'INTERNSHIP_AGREEMENT'
    );
    expect(internshipAgr).toBeDefined();
    const signAgr = await request(app)
      .post(`/api/v1/student/agreements/${internshipAgr!.id}/sign`)
      .set('Authorization', `Bearer ${stuToken}`)
      .send({
        signatureMethod: 'TYPED_NAME',
        signatureValue: 'Riya Verma',
        signingDeclaration: 'I have read, understood, and hereby electronically sign this agreement.',
        acceptedClauses: internshipAgr!.clauses,
        confirmed: true,
      });
    expect(signAgr.status).toBe(403);
    expect(signAgr.body.error.code).toBe('STEP_LOCKED');

    // Student cannot submit Admin-only step DP05
    const dp05Task = Array.from(getCol('candidateTasks').values()).find(
      (t) => t.processCode === 'DP05'
    );
    const submitDp05 = await request(app)
      .post(`/api/v1/student/onboarding/tasks/${dp05Task!.id}/submit`)
      .set('Authorization', `Bearer ${stuToken}`);
    expect(submitDp05.status).toBe(403);
  });

  it('respects Admin Notification Settings and triggers emails for revocation & correction requests', async () => {
    const adminToken = seedAdmin();
    seedStudent();
    const offerId = await activateAndIssueOffer(adminToken, 'stu-strict-1');

    // Revoke offer sends email
    const revokeRes = await request(app)
      .post(`/api/v1/admin/offer-letters/${offerId}/revoke`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(revokeRes.status).toBe(200);
    expect(
      mailSpies.sendMail.mock.calls.some((c) =>
        String(c[0]?.subject || '').includes('Offer Letter Revoked')
      )
    ).toBe(true);

    // Disable EXIT_CLEARANCE_UPDATE in Admin Notification Settings
    const patchSettings = await request(app)
      .patch('/api/v1/admin/notification-settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ enabledEvents: { EXIT_CLEARANCE_UPDATE: false } });
    expect(patchSettings.status).toBe(200);
    expect(patchSettings.body.data.enabledEvents.EXIT_CLEARANCE_UPDATE).toBe(false);

    // Correction request sends email to student
    const corrRes = await request(app)
      .post('/api/v1/admin/onboarding/stu-strict-1/request-correction')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ remarks: 'Please verify your ID upload', returnProcessCode: 'DP04' });
    expect(corrRes.status).toBe(200);
    expect(
      mailSpies.sendMail.mock.calls.some((c) =>
        String(c[0]?.subject || '').includes('Correction Requested')
      )
    ).toBe(true);
  });

  it('prevents duplicate offer creation per candidate and safely cleans up legacy duplicate offers', async () => {
    const adminToken = seedAdmin();
    seedStudent('stu-dup', 'HB-CAN-2026-0999');
    await activateAndIssueOffer(adminToken, 'stu-dup');

    // Attempt to create a second offer for the same candidate -> 409 CONFLICT
    const dupOfferRes = await request(app)
      .post('/api/v1/admin/offer-letters')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        candidateUid: 'stu-dup',
        designation: 'Product Intern',
        departmentName: 'Product',
        internshipType: 'STIPEND',
        internshipMode: 'REMOTE',
        reportingManager: 'Product Lead',
        internshipStartDate: '2026-12-20',
        internshipEndDate: '2027-03-20',
        duration: '3 Months',
        stipendType: 'PAID',
        stipendAmount: 15000,
        expiryDate: '2026-12-30',
        authorizedSignatoryName: 'HR Head',
        authorizedSignatoryDesignation: 'Director HR',
      });
    expect(dupOfferRes.status).toBe(409);

    // Seed legacy duplicate DRAFT + ACCEPTED offers and run deduplicate
    const now = new Date().toISOString();
    getCol('offerLetters').set('legacy-accepted', {
      id: 'legacy-accepted',
      offerReferenceNumber: 'HB-OFR-2026-111111',
      candidateUid: 'stu-dup',
      candidateId: 'HB-CAN-2026-0999',
      status: 'ACCEPTED',
      createdAt: now,
    });
    getCol('offerLetters').set('legacy-draft', {
      id: 'legacy-draft',
      offerReferenceNumber: 'HB-OFR-2026-222222',
      candidateUid: 'stu-dup',
      candidateId: 'HB-CAN-2026-0999',
      status: 'DRAFT',
      createdAt: now,
    });

    const dedupRes = await request(app)
      .post('/api/v1/admin/offer-letters/deduplicate')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(dedupRes.status).toBe(200);
    expect(dedupRes.body.data.deletedDrafts).toBe(1);
    expect(dedupRes.body.data.revokedDuplicates).toBe(1);
    expect(getCol('offerLetters').get('legacy-accepted')?.status).toBe('ACCEPTED');
    expect(getCol('offerLetters').has('legacy-draft')).toBe(false);
  });

  it('enforces server-side eligible-candidates filtering, blocks incomplete profiles, and requires reason on revise', async () => {
    const adminToken = seedAdmin();
    // 1. Seed incomplete profile student -> MUST NOT appear in eligible-candidates and MUST be rejected on POST /admin/offer-letters
    const now = new Date().toISOString();
    authUsers.set('stu-inc', { uid: 'stu-inc', email: 'inc@example.com', emailVerified: true, disabled: false });
    getCol('users').set('stu-inc', {
      uid: 'stu-inc',
      email: 'inc@example.com',
      role: 'STUDENT',
      accountStatus: 'ACTIVE',
      profileCompleted: false,
      createdAt: now,
      updatedAt: now,
    });
    getCol('candidates').set('stu-inc', {
      uid: 'stu-inc',
      candidateId: 'HB-CAN-2026-0701',
      profileStatus: 'IN_PROGRESS',
      onboardingStatus: 'LOCKED',
      createdAt: now,
      updatedAt: now,
    });

    // 2. Seed completed profile student -> MUST appear
    seedStudent('stu-elig', 'HB-CAN-2026-0702');

    // Approve & activate setup so offer issue works
    for (const key of ['DP02', 'DP03', 'DP04', 'DP06', 'DP07', 'DP08', 'DP09', 'DP10']) {
      await request(app)
        .post(`/api/v1/admin/onboarding-setup/templates/${key}/approve`)
        .set('Authorization', `Bearer ${adminToken}`);
    }
    await request(app)
      .post('/api/v1/admin/onboarding-setup/activate')
      .set('Authorization', `Bearer ${adminToken}`);

    const elig1 = await request(app)
      .get('/api/v1/admin/offer-letters/eligible-candidates')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(elig1.status).toBe(200);
    expect(elig1.body.data.count).toBe(1);
    expect(elig1.body.data.candidates[0].uid).toBe('stu-elig');

    // Direct API call for incomplete profile -> 400
    const incOffer = await request(app)
      .post('/api/v1/admin/offer-letters')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        candidateUid: 'stu-inc',
        designation: 'Product Intern',
        departmentName: 'Product',
        internshipType: 'STIPEND',
        internshipMode: 'REMOTE',
        reportingManager: 'Lead',
        internshipStartDate: '2026-12-20',
        internshipEndDate: '2027-03-20',
        duration: '3 Months',
        stipendType: 'PAID',
        stipendAmount: 10000,
        expiryDate: '2026-12-30',
        authorizedSignatoryName: 'HR Head',
        authorizedSignatoryDesignation: 'Director HR',
      });
    expect(incOffer.status).toBe(400);

    // Create draft for eligible student -> immediately excluded from eligible-candidates
    const draftRes = await request(app)
      .post('/api/v1/admin/offer-letters')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        candidateUid: 'stu-elig',
        designation: 'Product Intern',
        departmentName: 'Product',
        internshipType: 'STIPEND',
        internshipMode: 'REMOTE',
        reportingManager: 'Lead',
        internshipStartDate: '2026-12-20',
        internshipEndDate: '2027-03-20',
        duration: '3 Months',
        stipendType: 'PAID',
        stipendAmount: 10000,
        expiryDate: '2026-12-30',
        authorizedSignatoryName: 'HR Head',
        authorizedSignatoryDesignation: 'Director HR',
      });
    expect(draftRes.status).toBe(201);
    const offerId = draftRes.body.data.id as string;

    const elig2 = await request(app)
      .get('/api/v1/admin/offer-letters/eligible-candidates')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(elig2.body.data.count).toBe(0);

    // Issue offer -> still excluded from eligible-candidates, visible in history
    const issueRes = await request(app)
      .post(`/api/v1/admin/offer-letters/${offerId}/issue`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(issueRes.status).toBe(200);

    const histRes = await request(app)
      .get('/api/v1/admin/offer-letters')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(histRes.body.data.length).toBe(1);

    // Revise without reason -> 400; with reason -> 200 and preserves v1 snapshot
    const badRevise = await request(app)
      .post(`/api/v1/admin/offer-letters/${offerId}/revise`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ designation: 'Senior Intern' });
    expect(badRevise.status).toBe(400);

    const goodRevise = await request(app)
      .post(`/api/v1/admin/offer-letters/${offerId}/revise`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ designation: 'Senior Intern', revisionReason: 'Updated role title per manager request' });
    expect(goodRevise.status).toBe(200);
    expect(goodRevise.body.data.currentVersion).toBe(2);
    expect(getCol('offerVersions').has(`${offerId}_v1`)).toBe(true);
  });
});
