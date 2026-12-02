import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';

// ============================================================================
// In-Memory Firebase Admin & Firestore Mock for Deterministic CI/Local Tests
// ============================================================================
const store = {
  users: new Map<string, Record<string, unknown>>(),
  candidates: new Map<string, Record<string, unknown>>(),
  departments: new Map<string, Record<string, unknown>>(),
  batches: new Map<string, Record<string, unknown>>(),
  companySettings: new Map<string, Record<string, unknown>>(),
  notifications: new Map<string, Record<string, unknown>>(),
  auditLogs: new Map<string, Record<string, unknown>>(),
  emailLogs: new Map<string, Record<string, unknown>>(),
  accountInvitations: new Map<string, Record<string, unknown>>(),
  candidateCounters: new Map<string, Record<string, unknown>>(),
  systemSettings: new Map<string, Record<string, unknown>>(),
  documentRequirements: new Map<string, Record<string, unknown>>(),
  documents: new Map<string, Record<string, unknown>>(),
  documentVersions: new Map<string, Record<string, unknown>>(),
  documentVerifications: new Map<string, Record<string, unknown>>(),
};

const authUsers = new Map<
  string,
  {
    uid: string;
    email: string;
    emailVerified: boolean;
    disabled: boolean;
    customClaims?: Record<string, unknown>;
    tokensValidAfterTime?: string;
    revoked?: boolean;
  }
>();

let uidCounter = 1;

function getCollectionMap(name: string): Map<string, Record<string, unknown>> {
  const dict = store as Record<string, Map<string, Record<string, unknown>>>;
  if (!dict[name]) {
    dict[name] = new Map();
  }
  return dict[name]!;
}

function makeDocRef(colName: string, docId: string) {
  return {
    id: docId,
    _colName: colName,
    get: async () => {
      const data = getCollectionMap(colName).get(docId);
      return {
        exists: Boolean(data),
        id: docId,
        data: () => (data ? structuredClone(data) : undefined),
      };
    },
    set: async (data: Record<string, unknown>, opts?: { merge?: boolean }) => {
      const map = getCollectionMap(colName);
      if (opts?.merge && map.has(docId)) {
        map.set(docId, { ...map.get(docId), ...structuredClone(data) });
      } else {
        map.set(docId, structuredClone(data));
      }
    },
    update: async (updates: Record<string, unknown>) => {
      const map = getCollectionMap(colName);
      const existing = map.get(docId) || {};
      const next = structuredClone(existing);
      for (const [k, v] of Object.entries(updates)) {
        if (k.includes('.')) {
          const [parent, child] = k.split('.');
          next[parent!] = { ...(next[parent!] as Record<string, unknown>), [child!]: v };
        } else {
          next[k] = v;
        }
      }
      map.set(docId, next);
    },
    delete: async () => {
      getCollectionMap(colName).delete(docId);
    },
  };
}

function makeQuery(
  colName: string,
  filters: Array<{ field: string; op: string; val: unknown }> = [],
  order?: { field: string; dir: 'asc' | 'desc' },
  lim?: number
) {
  const queryObj = {
    where: (field: string, op: string, val: unknown) =>
      makeQuery(colName, [...filters, { field, op, val }], order, lim),
    orderBy: (field: string, dir: 'asc' | 'desc' = 'asc') =>
      makeQuery(colName, filters, { field, dir }, lim),
    limit: (n: number) => makeQuery(colName, filters, order, n),
    get: async () => {
      const map = getCollectionMap(colName);
      let docs = Array.from(map.entries()).map(([id, data]) => ({
        id,
        data: () => structuredClone(data),
        ref: makeDocRef(colName, id),
      }));

      for (const f of filters) {
        docs = docs.filter((d) => {
          const val = d.data()[f.field];
          if (f.op === '==') return val === f.val;
          return true;
        });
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

      if (lim !== undefined) {
        docs = docs.slice(0, lim);
      }

      return {
        empty: docs.length === 0,
        size: docs.length,
        docs,
        forEach: (cb: (doc: (typeof docs)[number]) => void) => docs.forEach(cb),
      };
    },
  };
  return queryObj;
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
    verifyIdToken: async (token: string, checkRevoked?: boolean) => {
      if (token === 'expired-token') {
        const err = new Error('Token expired') as Error & { code: string };
        err.code = 'auth/id-token-expired';
        throw err;
      }
      // Token format: "uid:<uid>" or "uid:<uid>:mfa"
      const parts = token.split(':');
      const uid = parts[1];
      const u = uid ? authUsers.get(uid) : undefined;
      if (!u) {
        const err = new Error('Invalid token') as Error & { code: string };
        err.code = 'auth/argument-error';
        throw err;
      }
      if (checkRevoked && u.revoked) {
        const err = new Error('Revoked') as Error & { code: string };
        err.code = 'auth/id-token-revoked';
        throw err;
      }
      return {
        uid: u.uid,
        email: u.email,
        auth_time: Math.floor(Date.now() / 1000),
        firebase: {
          sign_in_second_factor: parts[2] === 'mfa' ? 'totp' : undefined,
        },
      };
    },
    getUser: async (uid: string) => {
      const u = authUsers.get(uid);
      if (!u) {
        const err = new Error('Not found') as Error & { code: string };
        err.code = 'auth/user-not-found';
        throw err;
      }
      return u;
    },
    getUserByEmail: async (email: string) => {
      for (const u of authUsers.values()) {
        if (u.email === email) return u;
      }
      const err = new Error('Not found') as Error & { code: string };
      err.code = 'auth/user-not-found';
      throw err;
    },
    createUser: async (input: { email: string; emailVerified?: boolean; disabled?: boolean }) => {
      const uid = `user-${uidCounter++}`;
      const record = {
        uid,
        email: input.email,
        emailVerified: Boolean(input.emailVerified),
        disabled: Boolean(input.disabled),
        tokensValidAfterTime: new Date(Date.now() - 10000).toISOString(),
      };
      authUsers.set(uid, record);
      return record;
    },
    setCustomUserClaims: async (uid: string, claims: Record<string, unknown>) => {
      const u = authUsers.get(uid);
      if (u) u.customClaims = claims;
    },
    updateUser: async (uid: string, updates: Record<string, unknown>) => {
      const u = authUsers.get(uid);
      if (u) Object.assign(u, updates);
    },
    deleteUser: async (uid: string) => {
      authUsers.delete(uid);
    },
    revokeRefreshTokens: async (uid: string) => {
      const u = authUsers.get(uid);
      if (u) {
        u.revoked = true;
        u.tokensValidAfterTime = new Date().toISOString();
      }
    },
    generatePasswordResetLink: async (email: string) =>
      `https://workdesk.healbharatservices.com/reset-password?email=${encodeURIComponent(email)}`,
  };

  return {
    firebaseApp: {},
    adminAuth,
    adminDb,
    adminStorage: {},
    FieldValue: {},
  };
});

import { createApp } from '../src/app.js';

const app = createApp();

function seedAdmin() {
  const adminUid = 'admin-1';
  authUsers.set(adminUid, {
    uid: adminUid,
    email: 'admin@healbharatservices.com',
    emailVerified: true,
    disabled: false,
    customClaims: { role: 'ADMIN' },
  });
  store.users.set(adminUid, {
    uid: adminUid,
    email: 'admin@healbharatservices.com',
    role: 'ADMIN',
    accountStatus: 'ACTIVE',
    accountSetupStatus: 'PROFILE_COMPLETED',
    emailVerified: true,
    firstLoginCompleted: true,
    mustChangePassword: false,
    profileCompleted: true,
    createdBy: 'SYSTEM',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    firstLoginAt: new Date().toISOString(),
    lastLoginAt: null,
    passwordChangedAt: new Date().toISOString(),
    profileCompletedAt: new Date().toISOString(),
  });
  return `Bearer uid:${adminUid}:mfa`;
}

describe('Heal Bharat WorkDesk Backend API (Phase 1)', () => {
  beforeEach(() => {
    Object.values(store).forEach((m) => m.clear());
    authUsers.clear();
    uidCounter = 1;
  });

  it('Scenario 1-3: Admin creates student account, rejects duplicates, and blocks unauthorized callers', async () => {
    const adminAuthHeader = seedAdmin();

    // Unauthenticated rejected
    const unauth = await request(app)
      .post('/api/v1/admin/candidates')
      .send({ email: 'student1@example.com', temporaryPassword: 'TempPass@2026' });
    expect(unauth.status).toBe(401);

    // Admin creates student
    const createRes = await request(app)
      .post('/api/v1/admin/candidates')
      .set('Authorization', adminAuthHeader)
      .send({
        email: 'student1@example.com',
        temporaryPassword: 'TempPass@2026',
        requirePasswordChange: true,
        sendInvitation: true,
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.candidate.candidateId).toMatch(/^HB-CAN-\d{4}-000001$/);
    expect(createRes.body.data.candidate.profileCompletionPercentage).toBe(0);
    expect(createRes.body.data.candidate.onboardingStatus).toBe('LOCKED');
    expect(createRes.body.data.invitation.emailSent).toBe(false); // SMTP not configured
    expect(store.auditLogs.size).toBe(1);

    // Duplicate email rejected
    const dupRes = await request(app)
      .post('/api/v1/admin/candidates')
      .set('Authorization', adminAuthHeader)
      .send({ email: 'student1@example.com', temporaryPassword: 'TempPass@2026' });
    expect(dupRes.status).toBe(409);

    // Student cannot call admin endpoint
    const studentUid = createRes.body.data.user.uid;
    const forbiddenRes = await request(app)
      .post('/api/v1/admin/candidates')
      .set('Authorization', `Bearer uid:${studentUid}`)
      .send({ email: 'student2@example.com', temporaryPassword: 'TempPass@2026' });
    expect(forbiddenRes.status).toBe(403);
  });

  it('Scenario 4-11: Enforces first-login setup sequence, draft saving, validation, and dashboard unlock', async () => {
    const adminAuthHeader = seedAdmin();
    const createRes = await request(app)
      .post('/api/v1/admin/candidates')
      .set('Authorization', adminAuthHeader)
      .send({ email: 'flow@example.com', temporaryPassword: 'TempPass@2026' });

    const studentUid = createRes.body.data.user.uid as string;
    const studentHeader = `Bearer uid:${studentUid}`;

    // 1. Dashboard blocked before setup
    const dashBlocked = await request(app)
      .get('/api/v1/student/dashboard')
      .set('Authorization', studentHeader);
    expect(dashBlocked.status).toBe(403);
    expect(dashBlocked.body.error.code).toBe('SETUP_INCOMPLETE');

    // 2. Cannot bypass email verification
    const draftBlocked = await request(app)
      .post('/api/v1/student/profile/save-draft')
      .set('Authorization', studentHeader)
      .send({ personalInformation: { firstName: 'Riya' } });
    expect(draftBlocked.status).toBe(403);

    // Verify email in Firebase Auth mock & sync
    authUsers.get(studentUid)!.emailVerified = true;
    const verifySync = await request(app)
      .post('/api/v1/auth/sync-email-verification')
      .set('Authorization', studentHeader);
    expect(verifySync.status).toBe(200);
    expect(verifySync.body.data.emailVerified).toBe(true);

    // 3. Cannot bypass password change
    const draftBlocked2 = await request(app)
      .post('/api/v1/student/profile/save-draft')
      .set('Authorization', studentHeader)
      .send({ personalInformation: { firstName: 'Riya' } });
    expect(draftBlocked2.status).toBe(403);

    // Complete password change (simulate Firebase Auth updating tokensValidAfterTime)
    authUsers.get(studentUid)!.tokensValidAfterTime = new Date(Date.now() + 1000).toISOString();
    const passDone = await request(app)
      .post('/api/v1/auth/complete-password-change')
      .set('Authorization', studentHeader);
    expect(passDone.status).toBe(200);
    expect(passDone.body.data.user.mustChangePassword).toBe(false);

    // 4. Save draft & resume
    const draftOk = await request(app)
      .post('/api/v1/student/profile/save-draft')
      .set('Authorization', studentHeader)
      .send({
        personalInformation: {
          firstName: 'Riya',
          lastName: 'Patil',
          fullLegalName: 'Riya Patil',
          mobileNumber: '9876543210',
        },
      });
    expect(draftOk.status).toBe(200);
    expect(draftOk.body.data.profileStatus).toBe('DRAFT');

    // 5. Invalid submission rejected
    const invalidSubmit = await request(app)
      .post('/api/v1/student/profile/submit')
      .set('Authorization', studentHeader)
      .send({ declarationAccepted: false });
    expect(invalidSubmit.status).toBe(400);

    // 6. Valid submission unlocks dashboard
    const validSubmit = await request(app)
      .post('/api/v1/student/profile/submit')
      .set('Authorization', studentHeader)
      .send({
        personalInformation: {
          firstName: 'Riya',
          lastName: 'Patil',
          fullLegalName: 'Riya Patil',
          mobileNumber: '9876543210',
        },
        addressInformation: {
          addressLine1: '101 FC Road',
          city: 'Pune',
          district: 'Pune',
          state: 'Maharashtra',
          country: 'India',
          pinCode: '411004',
        },
        educationalInformation: {
          collegeName: 'MIT Pune',
          degree: 'B.Tech',
          branch: 'IT',
          currentAcademicYear: 'Final Year',
          semester: '8',
          admissionYear: 2022,
          expectedGraduationYear: 2026,
          enrollmentNumber: 'MIT2022099',
        },
        professionalInformation: {
          technicalSkills: ['React', 'Node.js'],
          professionalIntro: 'Software engineering intern candidate with full stack project experience.',
        },
        declarationAccepted: true,
      });

    expect(validSubmit.status).toBe(200);
    expect(validSubmit.body.data.candidate.onboardingStatus).toBe('AWAITING_ASSIGNMENT');
    expect(validSubmit.body.data.candidate.profileCompletionPercentage).toBe(100);

    // 7. Dashboard now unlocked
    const dashOk = await request(app)
      .get('/api/v1/student/dashboard')
      .set('Authorization', studentHeader);
    expect(dashOk.status).toBe(200);
    expect(dashOk.body.data.candidate.candidateId).toMatch(/^HB-CAN-/);
  });

  it('Scenario 14-18 & 24: Protected fields, dept/batch assignment, deactivation, and session revocation', async () => {
    const adminAuthHeader = seedAdmin();

    // Create dept & batch
    const deptRes = await request(app)
      .post('/api/v1/admin/departments')
      .set('Authorization', adminAuthHeader)
      .send({ name: 'Software Development', code: 'ENG-SD' });
    expect(deptRes.status).toBe(201);
    const deptId = deptRes.body.data.id;

    const batchRes = await request(app)
      .post('/api/v1/admin/batches')
      .set('Authorization', adminAuthHeader)
      .send({
        name: 'Winter 2026',
        code: 'WIN-2026',
        departmentId: deptId,
        startDate: '2026-12-01',
        endDate: '2027-05-31',
      });
    expect(batchRes.status).toBe(201);
    const batchId = batchRes.body.data.id;

    // Create candidate
    const candRes = await request(app)
      .post('/api/v1/admin/candidates')
      .set('Authorization', adminAuthHeader)
      .send({ email: 'sec@example.com', temporaryPassword: 'TempPass@2026' });
    const uid = candRes.body.data.user.uid as string;

    // Assign dept & batch
    const assignRes = await request(app)
      .patch(`/api/v1/admin/candidates/${uid}`)
      .set('Authorization', adminAuthHeader)
      .send({
        departmentId: deptId,
        batchId,
        designation: 'Software Intern',
        internalNotes: 'Confidential HR note',
      });
    expect(assignRes.status).toBe(200);
    expect(assignRes.body.data.departmentId).toBe(deptId);

    // Student cannot see internalNotes
    const studentProfile = await request(app)
      .get('/api/v1/student/profile')
      .set('Authorization', `Bearer uid:${uid}`);
    expect(studentProfile.body.data.administrativeInformation.internalNotes).toBeUndefined();

    // Deactivate candidate -> blocks further access
    const deact = await request(app)
      .post(`/api/v1/admin/candidates/${uid}/deactivate`)
      .set('Authorization', adminAuthHeader);
    expect(deact.status).toBe(200);

    const blockedAfterDeact = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer uid:${uid}`);
    expect(blockedAfterDeact.status).toBe(401); // Revoked token

    // Expired token rejected
    const expiredRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer expired-token');
    expect(expiredRes.status).toBe(401);
  });

  it('Scenario 19 & 21-22: Concurrent Candidate ID uniqueness, company settings, and dashboard metrics', async () => {
    const adminAuthHeader = seedAdmin();

    // Concurrent candidate creations
    const results = await Promise.all([
      request(app)
        .post('/api/v1/admin/candidates')
        .set('Authorization', adminAuthHeader)
        .send({ email: 'c1@example.com', temporaryPassword: 'TempPass@2026' }),
      request(app)
        .post('/api/v1/admin/candidates')
        .set('Authorization', adminAuthHeader)
        .send({ email: 'c2@example.com', temporaryPassword: 'TempPass@2026' }),
      request(app)
        .post('/api/v1/admin/candidates')
        .set('Authorization', adminAuthHeader)
        .send({ email: 'c3@example.com', temporaryPassword: 'TempPass@2026' }),
    ]);

    const ids = results.map((r) => r.body.data.candidate.candidateId);
    expect(new Set(ids).size).toBe(3);

    // Dashboard stats match actual records
    const dash = await request(app)
      .get('/api/v1/admin/dashboard')
      .set('Authorization', adminAuthHeader);
    expect(dash.status).toBe(200);
    expect(dash.body.data.stats.totalCandidates).toBe(3);
    expect(dash.body.data.stats.activeCandidates).toBe(3);

    // Company settings update
    const csUpdate = await request(app)
      .patch('/api/v1/admin/company-settings')
      .set('Authorization', adminAuthHeader)
      .send({
        companyLegalName: 'Heal Bharat Services LLP',
        displayName: 'Heal Bharat WorkDesk',
        primaryBrandColor: '#10243B',
        secondaryBrandColor: '#2563EB',
        requireDateOfBirth: true,
        requireAddress: true,
        requireEmergencyContact: false,
      });
    expect(csUpdate.status).toBe(200);
    expect(csUpdate.body.data.companyLegalName).toBe('Heal Bharat Services LLP');
  });

  it('Password change persistence, logout/relogin non-loop, and interrupted-update recovery', async () => {
    const adminAuthHeader = seedAdmin();

    const createRes = await request(app)
      .post('/api/v1/admin/candidates')
      .set('Authorization', adminAuthHeader)
      .send({
        email: 'loopcheck@example.com',
        temporaryPassword: 'TempPass@2026',
        firstName: 'Loop',
        lastName: 'Check',
      });
    expect(createRes.status).toBe(201);
    const uid = createRes.body.data.candidate.uid as string;
    const studentToken = `Bearer uid:${uid}`;

    // Verify email first
    authUsers.get(uid)!.emailVerified = true;
    await request(app).post('/api/v1/auth/sync-email-verification').set('Authorization', studentToken);

    // Recovery mode must reject if Firebase Auth password was NOT actually updated after creation
    const prematureRecovery = await request(app)
      .post('/api/v1/auth/complete-password-change')
      .set('Authorization', studentToken)
      .send({ recoveryOnly: true });
    expect(prematureRecovery.status).toBe(400);

    // Simulate interrupted update: Firebase Auth tokensValidAfterTime advanced (> 5s after creation),
    // and now recovery succeeds and persists mustChangePassword=false + firstLoginCompleted=true
    const createdMs = new Date(store.users.get(uid)!.createdAt as string).getTime();
    authUsers.get(uid)!.tokensValidAfterTime = new Date(createdMs + 15_000).toISOString();

    const completeRes = await request(app)
      .post('/api/v1/auth/complete-password-change')
      .set('Authorization', studentToken)
      .send({ recoveryOnly: true });
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.data.user.mustChangePassword).toBe(false);
    expect(completeRes.body.data.user.firstLoginCompleted).toBe(true);
    expect(completeRes.body.data.user.passwordChangedAt).toBeTruthy();
    expect(completeRes.body.data.setupStep).toBe('CREATE_PROFILE');
    expect(store.candidates.get(uid)!.currentSetupStep).toBe('CREATE_PROFILE');

    // Ordinary relogin (/auth/first-login) and page refresh (/auth/me) must NEVER reset mustChangePassword
    const reloginRes = await request(app)
      .post('/api/v1/auth/first-login')
      .set('Authorization', studentToken);
    expect(reloginRes.status).toBe(200);
    expect(reloginRes.body.data.user.mustChangePassword).toBe(false);
    expect(reloginRes.body.data.setupStep).toBe('CREATE_PROFILE');

    const refreshRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', studentToken);
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.data.user.mustChangePassword).toBe(false);
    expect(refreshRes.body.data.setupStep).toBe('CREATE_PROFILE');
  });

  it('Generates exact 6-page A4 Canva Offer Letter PDFs dynamically for multiple candidate profiles', async () => {
    const { PDFDocument } = await import('pdf-lib');
    const { generateOfferPdfBuffer } = await import('../src/services/pdfService.js');

    const baseOffer = {
      id: 'offer-1',
      candidateUid: 'u1',
      candidateId: 'HB-2026-0001',
      candidateFullName: 'Aarav Sharma',
      candidateEmail: 'aarav@example.com',
      offerReferenceNumber: 'HB/OFFER/2026/0001',
      departmentName: 'Engineering',
      batchName: 'Winter 2026',
      designation: 'Full Stack Engineering Intern',
      internshipType: 'FULL_TIME' as const,
      internshipMode: 'REMOTE' as const,
      reportingManager: 'Rohan Kulkarni',
      internshipStartDate: '2026-12-10',
      internshipEndDate: '2027-03-10',
      duration: '3 Months',
      workingHours: '10:00 AM - 6:30 PM IST',
      stipendType: 'PAID' as const,
      stipendAmount: 12000,
      issueDate: '2026-12-02',
      expiryDate: '2026-12-09',
      joiningInstructions: 'Join the orientation call at 10:00 AM.',
      specialConditions: 'Performance review at 45 days.',
      authorizedSignatoryName: 'Neeta Sonawane',
      authorizedSignatoryDesignation: 'Director, Heal Bharat Services LLP',
      companyLegalName: 'Heal Bharat Services LLP',
      companyAddress: 'Pune, Maharashtra',
      currentVersion: 1,
      status: 'ISSUED' as const,
      storagePath: null,
      documentSha256: null,
      approvedByAdminUid: 'admin-1',
      approvedAt: '2026-12-02T00:00:00.000Z',
      viewedAt: null,
      respondedAt: null,
      createdBy: 'admin-1',
      createdAt: '2026-12-02T00:00:00.000Z',
      updatedAt: '2026-12-02T00:00:00.000Z',
    };

    const pdf1 = await generateOfferPdfBuffer(baseOffer);
    const pdf2 = await generateOfferPdfBuffer({
      ...baseOffer,
      id: 'offer-2',
      candidateUid: 'u2',
      candidateId: 'HB-2026-0002',
      candidateFullName: 'Priya Deshmukh',
      candidateEmail: 'priya@example.com',
      offerReferenceNumber: 'HB/OFFER/2026/0002',
      departmentName: 'Product Design',
      designation: 'UI/UX Design Intern',
      internshipMode: 'HYBRID' as const,
      reportingManager: 'Sneha Joshi',
      stipendType: 'UNPAID' as const,
      stipendAmount: null,
      status: 'ACCEPTED' as const,
      respondedAt: '2026-12-03T10:00:00.000Z',
    });

    expect(pdf1.sha256).not.toBe(pdf2.sha256);
    expect(pdf1.buffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    expect(pdf2.buffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');

    const doc1 = await PDFDocument.load(pdf1.buffer);
    const doc2 = await PDFDocument.load(pdf2.buffer);
    expect(doc1.getPageCount()).toBe(6);
    expect(doc2.getPageCount()).toBe(6);
    for (const p of doc1.getPages()) {
      expect(p.getSize().width).toBeCloseTo(595.5, 0);
      expect(p.getSize().height).toBeCloseTo(842.25, 0);
    }
  });

  it('Enforces JPEG-only 50KB sanitization, blocks disguises/corrupt/bombs, denies cross-user access, and allows admin verification', async () => {
    const adminAuthHeader = seedAdmin();

    const makeReadyStudent = async (email: string) => {
      const created = await request(app)
        .post('/api/v1/admin/candidates')
        .set('Authorization', adminAuthHeader)
        .send({ email, temporaryPassword: 'TempPass@2026' });
      const uid = created.body.data.candidate.uid as string;
      const token = `Bearer uid:${uid}`;
      authUsers.get(uid)!.emailVerified = true;
      store.users.set(uid, {
        ...store.users.get(uid)!,
        emailVerified: true,
        mustChangePassword: false,
        profileCompleted: true,
        firstLoginCompleted: true,
        accountSetupStatus: 'PROFILE_COMPLETED',
      });
      return { uid, token };
    };

    const studentA = await makeReadyStudent('studentA@example.com');
    const studentB = await makeReadyStudent('studentB@example.com');

    // Fetch document requirements (auto-seeds 2 JPEG-only 50KB categories)
    const reqsRes = await request(app)
      .get('/api/v1/student/documents')
      .set('Authorization', studentA.token);
    expect(reqsRes.status).toBe(200);
    const items = reqsRes.body.data as Array<{ requirement: { id: string; documentType: string; acceptedMimeTypes: string[] } }>;
    expect(items.length).toBe(2);
    const idReq = items.find((i) => i.requirement.documentType === 'IDENTITY_PROOF')!;

    // 1. Reject fake/executable file (MZ header disguised as .jpg)
    const fakeExe = await request(app)
      .post(`/api/v1/student/documents/${idReq.requirement.id}/upload`)
      .set('Authorization', studentA.token)
      .attach('file', Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]), 'malicious.jpg');
    expect(fakeExe.status).toBe(400);

    // 1b. Reject PDF disguised as .jpg (PDF temporarily disabled)
    const pdfDisguised = await request(app)
      .post(`/api/v1/student/documents/${idReq.requirement.id}/upload`)
      .set('Authorization', studentA.token)
      .attach('file', Buffer.from('%PDF-1.4\n%%EOF'), 'id.jpg');
    expect(pdfDisguised.status).toBe(400);

    // 1c. Reject corrupted/truncated JPEG stream
    const corruptJpeg = await request(app)
      .post(`/api/v1/student/documents/${idReq.requirement.id}/upload`)
      .set('Authorization', studentA.token)
      .attach('file', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]), 'corrupt.jpg');
    expect(corruptJpeg.status).toBe(400);

    // 1d. Reject EICAR signature in upload and record audit log
    const eicarJpg = Buffer.from(
      'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*'
    );
    const eicarRes = await request(app)
      .post(`/api/v1/student/documents/${idReq.requirement.id}/upload`)
      .set('Authorization', studentA.token)
      .attach('file', Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), eicarJpg]), 'eicar.jpg');
    expect(eicarRes.status).toBe(400);
    const scanLogs = Array.from(store.auditLogs.values()).filter(
      (l) => l.eventType === 'DOCUMENT_SCAN_FAILED'
    );
    expect(scanLogs.length).toBeGreaterThanOrEqual(1);

    // 1e. Reject decompression bomb (2500x2500 solid JPEG < 50 KB but > 4 MP / 2000px cap)
    const bombJpeg = await sharp({
      create: { width: 2500, height: 2500, channels: 3, background: { r: 255, g: 255, b: 255 } },
    })
      .jpeg({ quality: 50 })
      .toBuffer();
    expect(bombJpeg.length).toBeLessThan(50 * 1024);
    const bombRes = await request(app)
      .post(`/api/v1/student/documents/${idReq.requirement.id}/upload`)
      .set('Authorization', studentA.token)
      .attach('file', bombJpeg, 'bomb.jpg');
    expect(bombRes.status).toBe(400);

    // 2. Reject oversized file (> 50 KB)
    const oversizedBuf = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(51 * 1024, 0x20)]);
    const tooLarge = await request(app)
      .post(`/api/v1/student/documents/${idReq.requirement.id}/upload`)
      .set('Authorization', studentA.token)
      .attach('file', oversizedBuf, 'huge.jpg');
    expect(tooLarge.status).toBe(400);

    // 3. Student A uploads real JPEG with EXIF metadata -> sanitized, stripped, and marked IMAGE_SANITIZED
    const rawWithExif = await sharp({
      create: { width: 300, height: 200, channels: 3, background: { r: 37, g: 99, b: 235 } },
    })
      .withMetadata({ exif: { IFD0: { ImageDescription: 'Untrusted EXIF Payload' } } })
      .jpeg({ quality: 85 })
      .toBuffer();

    const uploadV1 = await request(app)
      .post(`/api/v1/student/documents/${idReq.requirement.id}/upload`)
      .set('Authorization', studentA.token)
      .attach('file', rawWithExif, 'aadhaar-v1.jpg');
    expect(uploadV1.status).toBe(201);
    expect(uploadV1.body.data.currentVersion).toBe(1);
    expect(uploadV1.body.data.scanStatus).toBe('IMAGE_SANITIZED');
    const docId = uploadV1.body.data.id as string;

    // 4. Student A downloads sanitized JPEG (must not contain raw EXIF string)
    const ownDownload = await request(app)
      .get(`/api/v1/student/documents/${docId}/download`)
      .set('Authorization', studentA.token);
    expect(ownDownload.status).toBe(200);
    expect(Buffer.from(ownDownload.body).toString('utf8')).not.toContain('Untrusted EXIF Payload');

    // 5. Cross-user access DENIED for Student B on Student A's document
    const crossStudentDownload = await request(app)
      .get(`/api/v1/student/documents/${docId}/download`)
      .set('Authorization', studentB.token);
    expect(crossStudentDownload.status).toBe(403);

    const crossAdminDownload = await request(app)
      .get(`/api/v1/admin/documents/${docId}/download`)
      .set('Authorization', studentB.token);
    expect(crossAdminDownload.status).toBe(403);

    const crossAdminVerify = await request(app)
      .post(`/api/v1/admin/documents/${docId}/verify`)
      .set('Authorization', studentB.token)
      .send({ decision: 'VERIFIED', remarks: 'Unauthorized attempt' });
    expect(crossAdminVerify.status).toBe(403);

    // 6. Replacement / versioning: Student A uploads v2
    const rawV2 = await sharp({
      create: { width: 320, height: 220, channels: 3, background: { r: 22, g: 163, b: 74 } },
    })
      .jpeg({ quality: 80 })
      .toBuffer();
    const uploadV2 = await request(app)
      .post(`/api/v1/student/documents/${idReq.requirement.id}/upload`)
      .set('Authorization', studentA.token)
      .attach('file', rawV2, 'aadhaar-v2.jpg');
    expect(uploadV2.status).toBe(201);
    expect(uploadV2.body.data.currentVersion).toBe(2);
    expect(uploadV2.body.data.scanStatus).toBe('IMAGE_SANITIZED');

    // 7. Admin downloads and verifies sanitized document
    const adminDownload = await request(app)
      .get(`/api/v1/admin/documents/${docId}/download`)
      .set('Authorization', adminAuthHeader);
    expect(adminDownload.status).toBe(200);

    const adminVerify = await request(app)
      .post(`/api/v1/admin/documents/${docId}/verify`)
      .set('Authorization', adminAuthHeader)
      .send({ decision: 'VERIFIED', remarks: 'Clear sanitized JPEG verified' });
    expect(adminVerify.status).toBe(200);
    expect(adminVerify.body.data.status).toBe('VERIFIED');
  });

  it('Fails closed in production when MALWARE_SCANNER_URL is not configured', async () => {
    const { env } = await import('../src/config/env.js');
    const { scanFileBuffer } = await import('../src/services/storageService.js');

    const prevProd = env.isProduction;
    const prevScanner = env.malwareScannerUrl;
    const prevAllowBuiltin = env.allowBuiltinScannerOnly;
    try {
      env.isProduction = true;
      env.malwareScannerUrl = '';
      env.allowBuiltinScannerOnly = false;

      const cleanPdf = Buffer.from('%PDF-1.4\n%%EOF');
      const result = await scanFileBuffer(cleanPdf);
      expect(result.clean).toBe(false);
      expect(result.scanner).toBe('unconfigured');
      expect(result.reason).toMatch(/fail-closed/i);
    } finally {
      env.isProduction = prevProd;
      env.malwareScannerUrl = prevScanner;
      env.allowBuiltinScannerOnly = prevAllowBuiltin;
    }
  });
});
