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
  }
>();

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
    revokeRefreshTokens: async () => {},
  };

  return { firebaseApp: {}, adminAuth, adminDb, adminStorage: {}, FieldValue: {} };
});

import { createApp } from '../src/app.js';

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

function seedCompletedStudent(uid = 'stu-1', candidateId = 'HB-CAN-2026-0001') {
  const now = new Date().toISOString();
  authUsers.set(uid, { uid, email: `${uid}@example.com`, emailVerified: true, disabled: false });
  getCol('users').set(uid, {
    uid,
    email: `${uid}@example.com`,
    displayName: 'Test Candidate',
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
    fullName: 'Test Candidate',
    email: `${uid}@example.com`,
    profileStatus: 'COMPLETED',
    profileCompletionPercentage: 100,
    onboardingStatus: 'AWAITING_ASSIGNMENT',
    personalInformation: {
      fullLegalName: 'Test Candidate',
      registeredEmail: `${uid}@example.com`,
    },
    administrativeInformation: {
      designation: 'Software Engineering Intern',
      departmentName: 'Engineering',
      reportingManager: 'Engineering Lead',
      internshipStartDate: '2026-12-10',
      internshipEndDate: '2027-03-10',
      internshipDuration: '3 Months',
    },
    createdAt: now,
    updatedAt: now,
  });
  return `token:${uid}`;
}

async function approveAndActivateAllTemplates(adminToken: string) {
  const keys = ['DP02', 'DP03', 'DP04', 'DP06', 'DP07', 'DP08', 'DP09', 'DP10'];
  for (const key of keys) {
    const res = await request(app)
      .post(`/api/v1/admin/onboarding-setup/templates/${key}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
  }
  const actRes = await request(app)
    .post('/api/v1/admin/onboarding-setup/activate')
    .set('Authorization', `Bearer ${adminToken}`);
  expect(actRes.status).toBe(200);
  expect(actRes.body.data.activated).toBe(true);
}

describe('One-Time Onboarding Setup, Auto-Assignment, Queues & Stuck DP03 Recovery', () => {
  beforeEach(() => {
    store.clear();
    authUsers.clear();
  });

  it('blocks activation until all 8 templates are approved, enforces role checks, and versions edits safely', async () => {
    const adminToken = seedAdmin();
    const stuToken = seedCompletedStudent();

    // Student cannot access admin setup center
    const forbidden = await request(app)
      .get('/api/v1/admin/onboarding-setup')
      .set('Authorization', `Bearer ${stuToken}`);
    expect(forbidden.status).toBe(403);

    // Initial state has 8 DRAFT templates
    const initRes = await request(app)
      .get('/api/v1/admin/onboarding-setup')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(initRes.status).toBe(200);
    expect(initRes.body.data.activated).toBe(false);
    expect(initRes.body.data.templates.DP03.status).toBe('DRAFT');

    // Cannot activate prematurely
    const earlyAct = await request(app)
      .post('/api/v1/admin/onboarding-setup/activate')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(earlyAct.status).toBe(400);

    await approveAndActivateAllTemplates(adminToken);

    // Editing an approved template creates v2 DRAFT without deleting published v1 policy
    const draftRes = await request(app)
      .post('/api/v1/admin/onboarding-setup/templates/DP03/draft')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Updated Terms v2',
        content: 'Updated onboarding terms and conditions content for v2.',
        clauses: ['Clause A', 'Clause B'],
      });
    expect(draftRes.status).toBe(200);
    expect(draftRes.body.data.templates.DP03.version).toBe(2);
    expect(draftRes.body.data.templates.DP03.status).toBe('DRAFT');
  });

  it('blocks offer issuance when setup is unactivated, and auto-assigns DP01-DP10 + agreements on offer issue once activated', async () => {
    const adminToken = seedAdmin();
    const stuToken = seedCompletedStudent();

    // Create a draft offer
    const offerRes = await request(app)
      .post('/api/v1/admin/offer-letters')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        candidateUid: 'stu-1',
        designation: 'Software Intern',
        departmentName: 'Engineering',
        batchName: 'Winter 2026',
        internshipType: 'UNPAID_OR_STIPEND',
        internshipMode: 'REMOTE',
        reportingManager: 'Lead Engineer',
        internshipStartDate: '2026-12-10',
        internshipEndDate: '2027-03-10',
        duration: '3 Months',
        stipendType: 'PAID',
        stipendAmount: 15000,
        expiryDate: '2026-12-20',
        authorizedSignatoryName: 'HR Director',
        authorizedSignatoryDesignation: 'Head of HR',
      });
    expect(offerRes.status).toBe(201);
    const offerId = offerRes.body.data.id as string;

    // Missing-template gate: cannot issue offer before Setup Center activation
    const blockedIssue = await request(app)
      .post(`/api/v1/admin/offer-letters/${offerId}/issue`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(blockedIssue.status).toBe(400);

    await approveAndActivateAllTemplates(adminToken);

    // Now issue succeeds and auto-assigns workflow + NDA + Internship Agreement
    const issueRes = await request(app)
      .post(`/api/v1/admin/offer-letters/${offerId}/issue`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(issueRes.status).toBe(200);
    expect(issueRes.body.data.status).toBe('ISSUED');

    const assignDocs = Array.from(getCol('workflowAssignments').values());
    expect(assignDocs.length).toBe(1);
    expect(assignDocs[0]?.candidateUid).toBe('stu-1');

    const agrDocs = Array.from(getCol('candidateAgreements').values());
    expect(agrDocs.length).toBe(2);

    // Student dashboard shows single Next Step (DP01) and Admin dashboard shows offer queue
    const stuDash = await request(app)
      .get('/api/v1/student/dashboard')
      .set('Authorization', `Bearer ${stuToken}`);
    expect(stuDash.status).toBe(200);
    expect(stuDash.body.data.nextStep.processCode).toBe('DP01');
    expect(stuDash.body.data.nextStep.actionUrl).toBe('/student/offer-letter');

    const adminDash = await request(app)
      .get('/api/v1/admin/dashboard')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminDash.status).toBe(200);
    expect(adminDash.body.data.actionQueues.offersAwaitingAcceptance.length).toBe(1);

    // Email queued cleanly with fallback without blocking
    const emailLogs = Array.from(getCol('emailLogs').values());
    expect(emailLogs.length).toBeGreaterThan(0);
    expect(emailLogs.some((e) => e.status === 'QUEUED')).toBe(true);
  });

  it('safely migrates existing unfinished candidates stuck at DP03 without resetting DP01/DP02', async () => {
    const adminToken = seedAdmin();
    const stuToken = seedCompletedStudent('stu-stuck', 'HB-CAN-2026-0009');
    await approveAndActivateAllTemplates(adminToken);

    const now = new Date().toISOString();
    const assignId = 'assign-stuck';
    getCol('candidates').set('stu-stuck', {
      ...getCol('candidates').get('stu-stuck'),
      onboardingStatus: 'IN_PROGRESS',
    });
    getCol('workflowAssignments').set(assignId, {
      id: assignId,
      candidateUid: 'stu-stuck',
      candidateId: 'HB-CAN-2026-0009',
      workflowId: 'wf-1',
      workflowName: 'Standard',
      workflowVersion: 1,
      status: 'ACTIVE',
      assignedBy: 'admin-1',
      assignedAt: now,
      dueDate: null,
      completedAt: null,
      progressPercentage: 20,
      currentProcessCode: 'DP03',
    });
    getCol('candidateTasks').set('t1', {
      id: 't1',
      assignmentId: assignId,
      candidateUid: 'stu-stuck',
      processCode: 'DP01',
      title: 'Offer Acceptance',
      description: 'Offer',
      instructions: '',
      taskType: 'OFFER_ACCEPTANCE',
      order: 1,
      isMandatory: true,
      responsibleParty: 'STUDENT',
      dependsOn: [],
      requiresApproval: false,
      status: 'COMPLETED',
      completedAt: now,
      updatedAt: now,
    });
    getCol('candidateTasks').set('t2', {
      id: 't2',
      assignmentId: assignId,
      candidateUid: 'stu-stuck',
      processCode: 'DP02',
      title: 'Guidelines',
      description: 'Guidelines',
      instructions: '',
      taskType: 'POLICY_ACK',
      order: 2,
      isMandatory: true,
      responsibleParty: 'STUDENT',
      dependsOn: ['DP01'],
      requiresApproval: false,
      status: 'COMPLETED',
      completedAt: now,
      updatedAt: now,
    });
    getCol('candidateTasks').set('t3', {
      id: 't3',
      assignmentId: assignId,
      candidateUid: 'stu-stuck',
      processCode: 'DP03',
      title: 'Terms & Conditions',
      description: 'Terms',
      instructions: '',
      taskType: 'TERMS_ACCEPTANCE',
      order: 3,
      isMandatory: true,
      responsibleParty: 'STUDENT',
      dependsOn: ['DP02'],
      requiresApproval: false,
      status: 'LOCKED',
      updatedAt: now,
    });

    const migrateRes = await request(app)
      .post('/api/v1/admin/onboarding-setup/migrate-unfinished')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(migrateRes.status).toBe(200);
    expect(migrateRes.body.data.migratedCount).toBe(1);

    // DP01/DP02 remain COMPLETED; DP03 unlocked to NOT_STARTED; agreements assigned
    expect(getCol('candidateTasks').get('t1')?.status).toBe('COMPLETED');
    expect(getCol('candidateTasks').get('t2')?.status).toBe('COMPLETED');
    expect(getCol('candidateTasks').get('t3')?.status).toBe('NOT_STARTED');
    expect(Array.from(getCol('candidateAgreements').values()).length).toBe(2);

    // Student cannot skip ahead to DP09 while prerequisites are incomplete
    const skipRes = await request(app)
      .post('/api/v1/student/onboarding/declaration')
      .set('Authorization', `Bearer ${stuToken}`)
      .send({
        acceptedStatements: ['Confirmed'],
        remarks: 'Trying to skip',
      });
    expect(skipRes.status).toBe(400);
  });
});
