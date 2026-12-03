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
      let docs = Array.from(getCol(colName).entries()).map(([id, data]) => ({
        id,
        data: () => structuredClone(data),
        ref: makeDocRef(colName, id),
      }));
      for (const f of filters) {
        if (f.op === '==') docs = docs.filter((d) => d.data()[f.field] === f.val);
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
      if (token === 'admin-token') {
        return {
          uid: 'admin-1',
          email: 'admin@healbharatservices.com',
          role: 'ADMIN',
          email_verified: true,
        };
      }
      if (token === 'student-token') {
        return {
          uid: 'stu-1',
          email: 'stu1@example.com',
          role: 'STUDENT',
          email_verified: true,
        };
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
      const uid = `u_${authUsers.size + 1}`;
      const rec = {
        uid,
        email: props.email,
        emailVerified: false,
        disabled: false,
      };
      authUsers.set(uid, rec);
      return rec;
    },
    setCustomUserClaims: async () => {},
    generatePasswordResetLink: async () => 'https://heal-bharat-workdesk.web.app/reset-password',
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
import { encryptSecret } from '../src/services/googleCalendarService.js';

const app = createApp();

function seedUsers() {
  getCol('users').set('admin-1', {
    uid: 'admin-1',
    email: 'admin@healbharatservices.com',
    role: 'ADMIN',
    accountStatus: 'ACTIVE',
    emailVerified: true,
    mustChangePassword: false,
    profileCompleted: true,
  });
  getCol('users').set('stu-1', {
    uid: 'stu-1',
    email: 'stu1@example.com',
    role: 'STUDENT',
    accountStatus: 'ACTIVE',
    emailVerified: true,
    mustChangePassword: false,
    profileCompleted: true,
  });
}

function seedGoogleCalendarConnection() {
  getCol('googleCalendarAuth').set('default', {
    id: 'default',
    organizerEmail: 'hr@healbharatservices.com',
    encryptedRefreshToken: encryptSecret('mock-refresh-token'),
    encryptedAccessToken: encryptSecret('mock-access-token'),
    accessTokenExpiresAt: Date.now() + 3600 * 1000,
    scope: 'https://www.googleapis.com/auth/calendar.events',
    connectedBy: 'admin-1',
    connectedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
}

describe('Separate Interview Management System', () => {
  beforeEach(() => {
    store.clear();
    authUsers.clear();
    seedUsers();
    env.emailProvider = 'NONE';
    env.gmailWebhookUrl = '';
    env.gmailWebhookSecret = '';
    vi.restoreAllMocks();
  });

  it('blocks scheduling when Google Calendar is not connected and rejects unauthorized users', async () => {
    const unauth = await request(app).get('/api/v1/admin/interviews');
    expect(unauth.status).toBe(401);

    const stuRes = await request(app)
      .get('/api/v1/admin/interviews')
      .set('Authorization', 'Bearer student-token');
    expect(stuRes.status).toBe(403);

    const noCal = await request(app)
      .post('/api/v1/admin/interviews')
      .set('Authorization', 'Bearer admin-token')
      .send({
        candidateName: 'Aarav Sharma',
        candidateEmail: 'aarav@example.com',
        position: 'Backend Intern',
        interviewType: 'TECHNICAL',
        interviewDate: '2026-12-10',
        interviewStartTime: '11:00',
        durationMinutes: 30,
        timeZone: 'Asia/Kolkata',
        interviewerName: 'Priya Verma',
        interviewerEmail: 'priya@healbharatservices.com',
      });
    expect(noCal.status).toBe(412);
    expect(noCal.body.error.code).toBe('GOOGLE_CALENDAR_NOT_CONNECTED');
    expect(getCol('interviews').size).toBe(0);
    expect(getCol('emailLogs').size).toBe(0);
  });

  it('schedules interview with Google Meet link, Asia/Kolkata timezone, single email, and zero onboarding accounts', async () => {
    seedGoogleCalendarConnection();
    env.emailProvider = 'GMAIL_WEBHOOK';
    env.gmailWebhookUrl = 'https://script.google.com/macros/s/mock/exec';

    let calCalls = 0;
    let mailCalls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('googleapis.com/calendar/v3/calendars/primary/events')) {
        calCalls += 1;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: `gcal_evt_${calCalls}`,
            hangoutLink: 'https://meet.google.com/abc-defg-hij',
          }),
        } as Response;
      }
      if (url.includes('script.google.com')) {
        mailCalls += 1;
        return {
          ok: true,
          status: 200,
          json: async () => ({ ok: true, messageId: `msg_${mailCalls}` }),
        } as Response;
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    const payload = {
      candidateName: 'Aarav Sharma',
      candidateEmail: 'aarav@example.com',
      position: 'Backend Intern',
      interviewType: 'TECHNICAL',
      interviewDate: '2026-12-10',
      interviewStartTime: '14:30',
      durationMinutes: 45,
      timeZone: 'Asia/Kolkata',
      interviewerName: 'Priya Verma',
      interviewerEmail: 'priya@healbharatservices.com',
      idempotencyKey: 'sched-req-1',
    };

    const res = await request(app)
      .post('/api/v1/admin/interviews')
      .set('Authorization', 'Bearer admin-token')
      .send(payload);

    expect(res.status).toBe(201);
    const interview = res.body.data.interview;
    expect(interview.interviewId).toBe('HB-INT-2026-000001');
    expect(interview.googleMeetLink).toBe('https://meet.google.com/abc-defg-hij');
    expect(interview.startIso).toBe('2026-12-10T14:30:00+05:30');
    expect(interview.endIso).toBe('2026-12-10T15:15:00+05:30');
    expect(interview.emailStatus).toBe('PROVIDER_ACCEPTED');
    expect(calCalls).toBe(1);
    expect(mailCalls).toBe(1);

    // Strict separation: NO student account, candidate profile, offer, or DP01-DP10 created
    expect(authUsers.size).toBe(0);
    expect(getCol('candidates').size).toBe(0);
    expect(getCol('offerLetters').size).toBe(0);
    expect(getCol('workflowAssignments').size).toBe(0);

    // Verify email body states no WorkDesk login is required
    const log = Array.from(getCol('emailLogs').values())[0];
    expect(String(log.textBody)).toContain('No Heal Bharat WorkDesk login is required to attend this interview.');
    expect(String(log.subject)).toContain('Interview Confirmation | Heal Bharat Services LLP | Backend Intern');

    // Duplicate click with same idempotencyKey must NOT create a second Calendar event or email
    const dupRes = await request(app)
      .post('/api/v1/admin/interviews')
      .set('Authorization', 'Bearer admin-token')
      .send(payload);
    expect(dupRes.status).toBe(200);
    expect(dupRes.body.data.deduplicated).toBe(true);
    expect(calCalls).toBe(1);
    expect(mailCalls).toBe(1);
  });

  it('supports reschedule, cancel, admin feedback, SELECTED/REJECTED closure without onboarding, and email retry', async () => {
    seedGoogleCalendarConnection();
    env.emailProvider = 'GMAIL_WEBHOOK';
    env.gmailWebhookUrl = 'https://script.google.com/macros/s/mock/exec';

    let failEmail = true;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('googleapis.com/calendar/v3')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: 'gcal_evt_99',
            hangoutLink: 'https://meet.google.com/xyz-uvwx-rst',
          }),
        } as Response;
      }
      if (url.includes('script.google.com')) {
        if (failEmail) {
          return {
            ok: false,
            status: 500,
            json: async () => ({ ok: false, error: 'Transient webhook outage' }),
          } as Response;
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ ok: true, messageId: 'msg_ok' }),
        } as Response;
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    // 1. Schedule (email fails gracefully -> FAILED in outbox, interview still saved)
    const createRes = await request(app)
      .post('/api/v1/admin/interviews')
      .set('Authorization', 'Bearer admin-token')
      .send({
        candidateName: 'Neha Kulkarni',
        candidateEmail: 'neha@example.com',
        position: 'UI/UX Intern',
        interviewType: 'HR',
        interviewDate: '2026-12-12',
        interviewStartTime: '10:00',
        durationMinutes: 30,
        timeZone: 'Asia/Kolkata',
        interviewerName: 'Rohan',
        interviewerEmail: 'rohan@healbharatservices.com',
      });
    expect(createRes.status).toBe(201);
    const id = createRes.body.data.interview.id;
    expect(createRes.body.data.interview.emailStatus).toBe('FAILED');

    // Retry email once provider recovers
    failEmail = false;
    const logId = createRes.body.data.interview.lastEmailLogId;
    const retryRes = await request(app)
      .post(`/api/v1/admin/email-logs/${logId}/retry`)
      .set('Authorization', 'Bearer admin-token');
    expect(retryRes.status).toBe(200);
    expect(retryRes.body.data.sent).toBe(true);

    // 2. Reschedule
    const resched = await request(app)
      .post(`/api/v1/admin/interviews/${id}/reschedule`)
      .set('Authorization', 'Bearer admin-token')
      .send({
        interviewDate: '2026-12-13',
        interviewStartTime: '16:00',
        durationMinutes: 45,
        timeZone: 'Asia/Kolkata',
        reason: 'Panelist availability',
      });
    expect(resched.status).toBe(200);
    expect(resched.body.data.interview.status).toBe('RESCHEDULED');

    // 3. Cannot finalize before completion without override
    const earlyDec = await request(app)
      .post(`/api/v1/admin/interviews/${id}/decision`)
      .set('Authorization', 'Bearer admin-token')
      .send({ decision: 'SELECTED', sendEmail: true });
    expect(earlyDec.status).toBe(400);

    // 4. Mark completed + add Admin-only feedback
    const comp = await request(app)
      .post(`/api/v1/admin/interviews/${id}/complete`)
      .set('Authorization', 'Bearer admin-token')
      .send({ outcome: 'INTERVIEW_COMPLETED' });
    expect(comp.status).toBe(200);

    const fb = await request(app)
      .post(`/api/v1/admin/interviews/${id}/feedback`)
      .set('Authorization', 'Bearer admin-token')
      .send({
        technicalKnowledge: 5,
        communicationSkills: 5,
        problemSolving: 4,
        projectKnowledge: 5,
        overallRating: 5,
        interviewerFeedback: 'Strong portfolio and clear communication.',
        internalRemarks: 'Top pick for winter batch',
        recommendation: 'STRONG_HIRE',
      });
    expect(fb.status).toBe(200);

    // 5. Finalize SELECTED -> sends selection email once, closes workflow, NO onboarding created
    const sel = await request(app)
      .post(`/api/v1/admin/interviews/${id}/decision`)
      .set('Authorization', 'Bearer admin-token')
      .send({ decision: 'SELECTED', sendEmail: true });
    expect(sel.status).toBe(200);
    expect(sel.body.data.interview.status).toBe('SELECTED');
    expect(sel.body.data.onboardingTriggered).toBe(false);
    expect(getCol('candidates').size).toBe(0);

    // Duplicate final decision blocked
    const dupDec = await request(app)
      .post(`/api/v1/admin/interviews/${id}/decision`)
      .set('Authorization', 'Bearer admin-token')
      .send({ decision: 'REJECTED', sendEmail: true });
    expect(dupDec.status).toBe(409);

    // 6. Second interview: Cancel & Third interview: Reject without revealing internal feedback
    const c2 = await request(app)
      .post('/api/v1/admin/interviews')
      .set('Authorization', 'Bearer admin-token')
      .send({
        candidateName: 'Karan Mehta',
        candidateEmail: 'karan@example.com',
        position: 'QA Intern',
        interviewType: 'GENERAL',
        interviewDate: '2026-12-15',
        interviewStartTime: '11:00',
        durationMinutes: 30,
        timeZone: 'Asia/Kolkata',
        interviewerName: 'Rohan',
        interviewerEmail: 'rohan@healbharatservices.com',
      });
    const id2 = c2.body.data.interview.id;
    const cancelRes = await request(app)
      .post(`/api/v1/admin/interviews/${id2}/cancel`)
      .set('Authorization', 'Bearer admin-token')
      .send({ reason: 'Position paused' });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.interview.status).toBe('CANCELLED');

    const c3 = await request(app)
      .post('/api/v1/admin/interviews')
      .set('Authorization', 'Bearer admin-token')
      .send({
        candidateName: 'Riya Patel',
        candidateEmail: 'riya@example.com',
        position: 'QA Intern',
        interviewType: 'FINAL',
        interviewDate: '2026-12-16',
        interviewStartTime: '11:00',
        durationMinutes: 30,
        timeZone: 'Asia/Kolkata',
        interviewerName: 'Rohan',
        interviewerEmail: 'rohan@healbharatservices.com',
      });
    const id3 = c3.body.data.interview.id;
    await request(app)
      .post(`/api/v1/admin/interviews/${id3}/complete`)
      .set('Authorization', 'Bearer admin-token')
      .send({ outcome: 'INTERVIEW_COMPLETED' });
    await request(app)
      .post(`/api/v1/admin/interviews/${id3}/feedback`)
      .set('Authorization', 'Bearer admin-token')
      .send({
        technicalKnowledge: 2,
        communicationSkills: 3,
        problemSolving: 2,
        projectKnowledge: 2,
        overallRating: 2,
        interviewerFeedback: 'Weak SQL fundamentals',
        internalRemarks: 'SECRET_INTERNAL_NOTE',
        recommendation: 'NO_HIRE',
      });
    const rej = await request(app)
      .post(`/api/v1/admin/interviews/${id3}/decision`)
      .set('Authorization', 'Bearer admin-token')
      .send({ decision: 'REJECTED', sendEmail: true });
    expect(rej.status).toBe(200);
    expect(rej.body.data.interview.status).toBe('REJECTED');

    const rejLog = Array.from(getCol('emailLogs').values()).find(
      (l) => l.eventKey === 'INTERVIEW_REJECTED'
    );
    expect(rejLog).toBeTruthy();
    expect(String(rejLog!.textBody)).not.toContain('SECRET_INTERNAL_NOTE');
    expect(String(rejLog!.textBody)).not.toContain('Weak SQL fundamentals');
  });
});
