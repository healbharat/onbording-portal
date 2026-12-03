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
    update: async (data: Record<string, unknown>) => {
      const map = getCol(colName);
      const existing = map.get(docId);
      if (!existing) throw new Error(`Doc ${colName}/${docId} does not exist`);
      map.set(docId, { ...existing, ...structuredClone(data) });
    },
  };
}

function makeQuery(
  colName: string,
  filters: Array<{ field: string; op: string; val: unknown }> = [],
  lim?: number
) {
  return {
    where: (field: string, op: string, val: unknown) =>
      makeQuery(colName, [...filters, { field, op, val }], lim),
    orderBy: () => makeQuery(colName, filters, lim),
    limit: (n: number) => makeQuery(colName, filters, n),
    get: async () => {
      let docs = Array.from(getCol(colName).entries()).map(([id, data]) => ({
        id,
        data: () => structuredClone(data),
        ref: makeDocRef(colName, id),
      }));
      for (const f of filters) {
        if (f.op === '==') docs = docs.filter((d) => d.data()[f.field] === f.val);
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
    doc: (path: string) => {
      const [colName, docId] = path.split('/');
      return makeDocRef(colName, docId);
    },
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
        set: (
          ref: ReturnType<typeof makeDocRef>,
          data: Record<string, unknown>,
          opts?: { merge?: boolean }
        ) => ref.set(data, opts),
      };
      return fn(tx);
    },
  };

  const adminAuth = {
    verifyIdToken: async (token: string) => {
      if (token === 'superadmin-token') {
        return { uid: 'super-1', email: 'super@healbharatservices.com', role: 'ADMIN' };
      }
      if (token === 'nonsuper-admin-token') {
        return { uid: 'adm-2', email: 'adm2@healbharatservices.com', role: 'ADMIN' };
      }
      if (token === 'hr-recruiter-token') {
        return { uid: 'hr-rec-1', email: 'recruiter@healbharatservices.com', role: 'INTERVIEW_HR' };
      }
      if (token === 'hr-senior-token') {
        return { uid: 'hr-sen-1', email: 'senior@healbharatservices.com', role: 'INTERVIEW_HR' };
      }
      if (token === 'student-token') {
        return { uid: 'stu-1', email: 'stu@example.com', role: 'STUDENT' };
      }
      throw new Error('Invalid token');
    },
    getUserByEmail: async (email: string) => {
      const found = Array.from(authUsers.values()).find((u) => u.email === email);
      if (!found) {
        const err = new Error('User not found') as Error & { code: string };
        err.code = 'auth/user-not-found';
        throw err;
      }
      return found;
    },
    createUser: async (props: { email: string }) => {
      const uid = `hr_${authUsers.size + 1}`;
      const rec = { uid, email: props.email, emailVerified: true, disabled: false };
      authUsers.set(uid, rec);
      return rec;
    },
    setCustomUserClaims: async (uid: string, claims: Record<string, unknown>) => {
      const u = authUsers.get(uid);
      if (u) u.customClaims = claims;
    },
    updateUser: async (uid: string, props: { disabled?: boolean }) => {
      const u = authUsers.get(uid);
      if (u && props.disabled !== undefined) u.disabled = props.disabled;
    },
    revokeRefreshTokens: async () => {},
    generatePasswordResetLink: async () =>
      'https://heal-bharat-workdesk.web.app/reset-password?oobCode=SECRET_TEST',
  };

  return {
    adminDb,
    adminAuth,
    FieldValue: { serverTimestamp: () => new Date().toISOString() },
    getFirebaseDiagnostics: () => ({ ok: true }),
  };
});

import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';

const app = createApp();

function seedAccounts() {
  getCol('users').set('super-1', {
    uid: 'super-1',
    email: 'super@healbharatservices.com',
    role: 'ADMIN',
    isSuperAdmin: true,
    accountStatus: 'ACTIVE',
    emailVerified: true,
    mustChangePassword: false,
    profileCompleted: true,
  });
  getCol('users').set('adm-2', {
    uid: 'adm-2',
    email: 'adm2@healbharatservices.com',
    role: 'ADMIN',
    isSuperAdmin: false,
    accountStatus: 'ACTIVE',
    emailVerified: true,
    mustChangePassword: false,
    profileCompleted: true,
  });
  getCol('users').set('hr-rec-1', {
    uid: 'hr-rec-1',
    email: 'recruiter@healbharatservices.com',
    role: 'INTERVIEW_HR',
    hrEmployeeId: 'HB-HR-2026-0090',
    fullName: 'Recruiter HR',
    designation: 'HR Recruiter',
    permissions: ['interviews.view', 'interviews.create', 'interviews.edit', 'interviews.reschedule'],
    accountStatus: 'ACTIVE',
    emailVerified: true,
    mustChangePassword: false,
    profileCompleted: true,
  });
  getCol('hrStaff').set('hr-rec-1', {
    uid: 'hr-rec-1',
    hrEmployeeId: 'HB-HR-2026-0090',
    fullName: 'Recruiter HR',
    email: 'recruiter@healbharatservices.com',
    designation: 'HR Recruiter',
    role: 'INTERVIEW_HR',
    permissions: ['interviews.view', 'interviews.create', 'interviews.edit', 'interviews.reschedule'],
    accountStatus: 'ACTIVE',
    lastLoginAt: null,
    createdBy: 'super-1',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  });
  getCol('users').set('hr-sen-1', {
    uid: 'hr-sen-1',
    email: 'senior@healbharatservices.com',
    role: 'INTERVIEW_HR',
    hrEmployeeId: 'HB-HR-2026-0091',
    fullName: 'Senior HR',
    designation: 'Senior HR',
    permissions: [
      'interviews.view',
      'interviews.create',
      'interviews.edit',
      'interviews.feedback',
      'interviews.finalize_result',
    ],
    accountStatus: 'ACTIVE',
    emailVerified: true,
    mustChangePassword: false,
    profileCompleted: true,
  });
  getCol('users').set('stu-1', {
    uid: 'stu-1',
    email: 'stu@example.com',
    role: 'STUDENT',
    accountStatus: 'ACTIVE',
    emailVerified: true,
    mustChangePassword: false,
    profileCompleted: true,
  });
}

describe('HR Interview Staff Login & Role-Based Access', () => {
  beforeEach(() => {
    store.clear();
    authUsers.clear();
    seedAccounts();
    env.emailProvider = 'NONE';
    env.gmailWebhookUrl = '';
    vi.restoreAllMocks();
  });

  it('allows Super Admin to provision INTERVIEW_HR with HB-HR ID and no plaintext password in email, while blocking non-super admins', async () => {
    const nonSuper = await request(app)
      .post('/api/v1/admin/hr-staff')
      .set('Authorization', 'Bearer nonsuper-admin-token')
      .send({
        fullName: 'Blocked Staff',
        email: 'blocked@healbharatservices.com',
        designation: 'Recruiter',
        permissions: ['interviews.view'],
      });
    expect(nonSuper.status).toBe(403);

    const hrSelf = await request(app)
      .post('/api/v1/admin/hr-staff')
      .set('Authorization', 'Bearer hr-recruiter-token')
      .send({
        fullName: 'Escalation Attempt',
        email: 'esc@healbharatservices.com',
        designation: 'Manager',
        permissions: ['interviews.finalize_result'],
      });
    expect(hrSelf.status).toBe(403);

    const createRes = await request(app)
      .post('/api/v1/admin/hr-staff')
      .set('Authorization', 'Bearer superadmin-token')
      .send({
        fullName: 'Ananya Deshmukh',
        email: 'ananya.hr@healbharatservices.com',
        designation: 'Talent Partner',
        permissions: ['interviews.view', 'interviews.create'],
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.data.staff.hrEmployeeId).toBe('HB-HR-2026-0001');
    expect(createRes.body.data.staff.role).toBe('INTERVIEW_HR');
    expect(getCol('candidates').size).toBe(0);

    // Ensure activation email contains no plaintext password and redacts oobCode
    const emailLog = Array.from(getCol('emailLogs').values())[0];
    expect(emailLog.recipientEmail).toBe('ananya.hr@healbharatservices.com');
    expect(String(emailLog.textBody)).toContain('For security');
    expect(String(emailLog.htmlBody)).not.toContain('SECRET_TEST');
  });

  it('strictly blocks INTERVIEW_HR from unrelated Admin modules and onboarding conversion', async () => {
    const blockedEndpoints = [
      ['get', '/api/v1/admin/candidates'],
      ['get', '/api/v1/admin/offer-letters'],
      ['get', '/api/v1/admin/documents/queue'],
      ['get', '/api/v1/admin/policies'],
      ['get', '/api/v1/admin/company-settings'],
      ['get', '/api/v1/admin/hr-staff'],
    ] as const;

    for (const [method, path] of blockedEndpoints) {
      const res = await request(app)[method](path).set('Authorization', 'Bearer hr-senior-token');
      expect(res.status).toBe(403);
    }

    // Also block onboarding account conversion from selected interview
    getCol('interviews').set('iv-1', {
      id: 'iv-1',
      interviewId: 'HB-INT-2026-000001',
      candidateName: 'Selected Applicant',
      candidateEmail: 'sel@example.com',
      position: 'Intern',
      status: 'SELECTED',
      finalResult: 'SELECTED',
    });
    const convRes = await request(app)
      .post('/api/v1/admin/interviews/iv-1/create-onboarding-account')
      .set('Authorization', 'Bearer hr-senior-token')
      .send({ confirmCreateAccount: true, temporaryPassword: 'Password@1234' });
    expect(convRes.status).toBe(403);
  });

  it('enforces granular interview permissions, protects confidential feedback, and blocks suspended HR', async () => {
    // Recruiter schedules interview
    const sched = await request(app)
      .post('/api/v1/admin/interviews')
      .set('Authorization', 'Bearer hr-recruiter-token')
      .send({
        candidateName: 'Test Candidate',
        candidateEmail: 'cand@example.com',
        position: 'Software Intern',
        interviewType: 'TECHNICAL',
        interviewDate: '2026-12-20',
        interviewStartTime: '11:00',
        durationMinutes: 30,
        timeZone: 'Asia/Kolkata',
        interviewerName: 'Senior HR',
        interviewerEmail: 'senior@healbharatservices.com',
        assignedHrUid: 'hr-sen-1',
        googleMeetLink: 'https://meet.google.com/abc-defg-hij',
        internalNotes: 'CONFIDENTIAL_HR_NOTE',
      });
    expect(sched.status).toBe(201);
    const id = sched.body.data.interview.id;

    // Recruiter (no feedback/finalize permission) cannot submit feedback or finalize result
    const noFb = await request(app)
      .post(`/api/v1/admin/interviews/${id}/feedback`)
      .set('Authorization', 'Bearer hr-recruiter-token')
      .send({
        technicalKnowledge: 4,
        communicationSkills: 4,
        problemSolving: 4,
        projectKnowledge: 4,
        overallRating: 4,
        interviewerFeedback: 'Good',
        recommendation: 'HIRE',
      });
    expect(noFb.status).toBe(403);

    const noFin = await request(app)
      .post(`/api/v1/admin/interviews/${id}/decision`)
      .set('Authorization', 'Bearer hr-recruiter-token')
      .send({ decision: 'SELECTED', sendEmail: true });
    expect(noFin.status).toBe(403);

    // Senior HR marks completed, records feedback, and finalizes SELECTED
    await request(app)
      .post(`/api/v1/admin/interviews/${id}/complete`)
      .set('Authorization', 'Bearer hr-senior-token')
      .send({ outcome: 'INTERVIEW_COMPLETED' });

    const fb = await request(app)
      .post(`/api/v1/admin/interviews/${id}/feedback`)
      .set('Authorization', 'Bearer hr-senior-token')
      .send({
        technicalKnowledge: 5,
        communicationSkills: 5,
        problemSolving: 5,
        projectKnowledge: 5,
        overallRating: 5,
        interviewerFeedback: 'CONFIDENTIAL_FEEDBACK_TEXT',
        recommendation: 'STRONG_HIRE',
      });
    expect(fb.status).toBe(200);

    // Recruiter viewing detail must NOT see confidential feedback or internalNotes
    const recDetail = await request(app)
      .get(`/api/v1/admin/interviews/${id}`)
      .set('Authorization', 'Bearer hr-recruiter-token');
    expect(recDetail.status).toBe(200);
    expect(recDetail.body.data.feedback).toBeNull();
    expect(recDetail.body.data.interview.internalNotes).toBeNull();

    // Senior HR finalizes SELECTED -> sends Warm Welcome email, NO onboarding triggered
    const dec = await request(app)
      .post(`/api/v1/admin/interviews/${id}/decision`)
      .set('Authorization', 'Bearer hr-senior-token')
      .send({ decision: 'SELECTED', sendEmail: true });
    expect(dec.status).toBe(200);
    expect(dec.body.data.onboardingTriggered).toBe(false);
    expect(getCol('candidates').size).toBe(0);

    const selEmail = Array.from(getCol('emailLogs').values()).find(
      (l) => l.eventKey === 'INTERVIEW_SELECTED'
    );
    expect(String(selEmail?.textBody)).toContain('A Warm Welcome to the Heal Bharat Family!');

    // Super Admin suspends Recruiter -> Recruiter immediately loses access
    const suspend = await request(app)
      .post('/api/v1/admin/hr-staff/hr-rec-1/suspend')
      .set('Authorization', 'Bearer superadmin-token');
    expect(suspend.status).toBe(200);

    const blockedAfterSuspend = await request(app)
      .get('/api/v1/admin/interviews')
      .set('Authorization', 'Bearer hr-recruiter-token');
    expect(blockedAfterSuspend.status).toBe(403);
    expect(blockedAfterSuspend.body.error.code).toBe('ACCOUNT_DISABLED');

    // Existing Admin still has full access
    const adminOk = await request(app)
      .get('/api/v1/admin/interviews')
      .set('Authorization', 'Bearer superadmin-token');
    expect(adminOk.status).toBe(200);
  });
});
