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
    customClaims?: Record<string, unknown>;
    tokensValidAfterTime?: string;
    revoked?: boolean;
  }
>();
let uidCounter = 1;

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
    deleteUser: async (uid: string) => authUsers.delete(uid),
    revokeRefreshTokens: async () => {},
    generatePasswordResetLink: async () => 'https://example.com/reset',
  };

  return { firebaseApp: {}, adminAuth, adminDb, adminStorage: {}, FieldValue: {} };
});

import { createApp } from '../src/app.js';
import { issueDocumentVerificationToken } from '../src/services/qrVerificationService.js';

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
  getCol('users').set(adminUid, {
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

async function seedStudent(adminHeader: string, email: string) {
  const cRes = await request(app)
    .post('/api/v1/admin/candidates')
    .set('Authorization', adminHeader)
    .send({ email, temporaryPassword: 'TempPass@2026' });
  const uid = cRes.body.data.user.uid as string;
  const studentHeader = `Bearer uid:${uid}`;
  authUsers.get(uid)!.emailVerified = true;
  await request(app).post('/api/v1/auth/sync-email-verification').set('Authorization', studentHeader);
  authUsers.get(uid)!.tokensValidAfterTime = new Date(Date.now() + 1000).toISOString();
  await request(app).post('/api/v1/auth/complete-password-change').set('Authorization', studentHeader);
  const submitRes = await request(app)
    .post('/api/v1/student/profile/submit')
    .set('Authorization', studentHeader)
    .send({
      personalInformation: {
        firstName: 'Rohan',
        lastName: 'Deshmukh',
        fullLegalName: 'Rohan Deshmukh',
        mobileNumber: '9876543210',
      },
      addressInformation: {
        addressLine1: '10 MG Road',
        city: 'Pune',
        district: 'Pune',
        state: 'Maharashtra',
        country: 'India',
        pinCode: '411001',
      },
      educationalInformation: {
        collegeName: 'VIT Pune',
        degree: 'B.Tech',
        branch: 'CS',
        currentAcademicYear: 'Final Year',
        semester: '8',
        admissionYear: 2022,
        expectedGraduationYear: 2026,
        enrollmentNumber: 'VIT2022001',
      },
      professionalInformation: {
        technicalSkills: ['React', 'Node.js'],
        professionalIntro: 'Full stack engineering intern candidate.',
      },
      declarationAccepted: true,
    });
  if (submitRes.status !== 200) {
    throw new Error(`seedStudent profile/submit failed (${submitRes.status}): ${JSON.stringify(submitRes.body)}`);
  }
  return { uid, studentHeader };
}

describe('Heal Bharat WorkDesk Phase 3 — Vault, QR, Email, Reminders, Exit, Support, Reports & Privacy', () => {
  beforeEach(() => {
    store.clear();
    authUsers.clear();
    uidCounter = 1;
  });

  it('Records Vault: Admin inspects 8-folder structure, generates streaming ZIP export, and downloads it', async () => {
    const adminHeader = seedAdmin();
    const { uid } = await seedStudent(adminHeader, 'vault@example.com');

    const folderRes = await request(app)
      .get(`/api/v1/admin/records/${uid}`)
      .set('Authorization', adminHeader);
    expect(folderRes.status).toBe(200);
    expect(folderRes.body.data.folder01Profile.candidateId).toMatch(/^HB-CAN-/);

    const exportRes = await request(app)
      .post('/api/v1/admin/records/export')
      .set('Authorization', adminHeader)
      .send({ candidateUids: [uid] });
    expect(exportRes.status).toBe(201);
    expect(exportRes.body.data.status).toBe('COMPLETED');
    const jobId = exportRes.body.data.id;

    const zipRes = await request(app)
      .get(`/api/v1/admin/records/exports/${jobId}/download`)
      .set('Authorization', adminHeader);
    expect(zipRes.status).toBe(200);
    expect(zipRes.headers['content-type']).toContain('application/zip');
  });

  it('QR Document Authenticity Verification: Public token returns minimal non-PII data, verifies hash, and supports revocation', async () => {
    const adminHeader = seedAdmin();
    const { token } = await issueDocumentVerificationToken({
      documentReference: 'HB-OFR-2026-000001',
      documentType: 'OFFER_LETTER',
      documentTitle: 'Internship Offer Letter',
      issuingOrganization: 'Heal Bharat Services LLP',
      candidateUid: 'user-2',
      version: 1,
      sha256: 'a'.repeat(64),
    });

    const pubRes = await request(app).get(`/api/v1/verify/document/${token}`);
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.data.issuingOrganization).toBe('Heal Bharat Services LLP');
    expect(pubRes.body.data.authenticityStatus).toBe('VALID');
    expect(pubRes.body.data.candidateUid).toBeUndefined(); // No PII leaked

    const hashMatch = await request(app)
      .post(`/api/v1/verify/document/${token}/check-hash`)
      .send({ sha256: 'a'.repeat(64) });
    expect(hashMatch.body.data.matches).toBe(true);

    await request(app)
      .post(`/api/v1/admin/qr-tokens/${token}/revoke`)
      .set('Authorization', adminHeader)
      .send({ reason: 'Superseded by revised offer' });

    const pubRevoked = await request(app).get(`/api/v1/verify/document/${token}`);
    expect(pubRevoked.body.data.authenticityStatus).toBe('REVOKED');
  });

  it('Support Tickets: Student creates HB-TKT ticket, Admin adds internal note (hidden from student) & public reply', async () => {
    const adminHeader = seedAdmin();
    const s1 = await seedStudent(adminHeader, 'tkt1@example.com');
    const s2 = await seedStudent(adminHeader, 'tkt2@example.com');

    const createRes = await request(app)
      .post('/api/v1/student/support')
      .set('Authorization', s1.studentHeader)
      .send({
        subject: 'Offer letter question',
        category: 'OFFER_LETTER_ISSUE',
        description: 'Need clarification on internship start date.',
        priority: 'HIGH',
      });
    if (createRes.status !== 201) {
      throw new Error(`support create failed (${createRes.status}): ${JSON.stringify(createRes.body)}`);
    }
    expect(createRes.status).toBe(201);
    expect(createRes.body.data.ticketNumber).toMatch(/^HB-TKT-\d{4}-000001$/);
    const ticketId = createRes.body.data.id;

    // Admin adds internal note + public reply
    await request(app)
      .post(`/api/v1/admin/support-tickets/${ticketId}/reply`)
      .set('Authorization', adminHeader)
      .send({ body: 'Internal HR check: confirmed Dec 15', isInternalNote: true });

    await request(app)
      .post(`/api/v1/admin/support-tickets/${ticketId}/reply`)
      .set('Authorization', adminHeader)
      .send({ body: 'Your start date is Dec 15, 2026.', isInternalNote: false });

    // Student sees only public reply, never internal note
    const studentView = await request(app)
      .get(`/api/v1/student/support/${ticketId}`)
      .set('Authorization', s1.studentHeader);
    expect(studentView.status).toBe(200);
    expect(studentView.body.data.messages).toHaveLength(1);
    expect(studentView.body.data.messages[0].isInternalNote).toBe(false);

    // Other student cannot access ticket (IDOR)
    const idorRes = await request(app)
      .get(`/api/v1/student/support/${ticketId}`)
      .set('Authorization', s2.studentHeader);
    expect(idorRes.status).toBe(403);
  });

  it('Exit Management, Email Templates, Reminders, Reports, Privacy & System Health', async () => {
    const adminHeader = seedAdmin();
    const { uid, studentHeader } = await seedStudent(adminHeader, 'exit@example.com');

    // Exit request + checklist + PDF
    const exitReq = await request(app)
      .post('/api/v1/student/exit-request')
      .set('Authorization', studentHeader)
      .send({
        reason: 'University exam schedule',
        requestedExitDate: '2026-12-20',
        handoverDetails: 'Pushed all code to repo',
        declarationAccepted: true,
      });
    expect(exitReq.status).toBe(201);
    const exitId = exitReq.body.data.id;

    const exitUpdate = await request(app)
      .patch(`/api/v1/admin/exit-management/${exitId}`)
      .set('Authorization', adminHeader)
      .send({
        status: 'CLOSED',
        effectiveExitDate: '2026-12-20',
        checklistUpdates: [{ key: 'project_handover', completed: true, notes: 'Verified' }],
      });
    expect(exitUpdate.status).toBe(200);
    expect(exitUpdate.body.data.status).toBe('CLOSED');

    const exitPdf = await request(app)
      .post(`/api/v1/admin/exit-management/${exitId}/generate-acknowledgement`)
      .set('Authorization', adminHeader);
    expect(exitPdf.status).toBe(200);
    expect(exitPdf.body.data.acknowledgementPdfPath).toBeTruthy();

    // Email templates & reminders
    const tpls = await request(app)
      .get('/api/v1/admin/email-templates')
      .set('Authorization', adminHeader);
    expect(tpls.status).toBe(200);
    expect(tpls.body.data.length).toBe(22);

    const remRun = await request(app)
      .post('/api/v1/admin/reminders/run')
      .set('Authorization', adminHeader);
    expect(remRun.status).toBe(200);

    // Reports & safe CSV
    const rep = await request(app).get('/api/v1/admin/reports').set('Authorization', adminHeader);
    expect(rep.status).toBe(200);
    expect(rep.body.data.exitReports.closedClearances).toBe(1);

    // Privacy request with legal hold protection
    const privReq = await request(app)
      .post('/api/v1/student/privacy-requests')
      .set('Authorization', studentHeader)
      .send({ requestType: 'DATA_DELETION', details: 'Please delete my personal data.' });
    expect(privReq.status).toBe(201);

    const privId = privReq.body.data.id;
    await request(app)
      .patch(`/api/v1/admin/privacy-requests/${privId}`)
      .set('Authorization', adminHeader)
      .send({ status: 'LEGAL_HOLD', legalHold: true });

    const blockedDelete = await request(app)
      .patch(`/api/v1/admin/privacy-requests/${privId}`)
      .set('Authorization', adminHeader)
      .send({ status: 'COMPLETED', confirmDeletion: true });
    expect(blockedDelete.status).toBe(409); // Blocked by legal hold

    // System Health & Readiness
    const health = await request(app)
      .get('/api/v1/admin/system-health')
      .set('Authorization', adminHeader);
    expect(health.status).toBe(200);

    const readiness = await request(app)
      .get('/api/v1/admin/readiness')
      .set('Authorization', adminHeader);
    expect(readiness.status).toBe(200);
    expect(uid).toBeTruthy();
  });
});
