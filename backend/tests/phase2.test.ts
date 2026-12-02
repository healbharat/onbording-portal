import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';

// ============================================================================
// In-Memory Firebase Admin & Firestore Mock for Phase 2 E2E & Security Tests
// ============================================================================
const collections = [
  'users',
  'candidates',
  'departments',
  'batches',
  'companySettings',
  'notifications',
  'auditLogs',
  'accountInvitations',
  'candidateCounters',
  'systemSettings',
  'workflows',
  'workflowVersions',
  'workflowAssignments',
  'candidateTasks',
  'offerLetters',
  'offerAcceptances',
  'policies',
  'policyVersions',
  'policyAcceptances',
  'termsAcceptances',
  'documentRequirements',
  'documents',
  'documentVersions',
  'documentVerifications',
  'agreementTemplates',
  'candidateAgreements',
  'signatures',
  'declarations',
  'onboardingApprovals',
  'exitRequests',
] as const;

const store = new Map<string, Map<string, Record<string, unknown>>>();
for (const c of collections) store.set(c, new Map());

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

function getCol(name: string) {
  if (!store.has(name)) store.set(name, new Map());
  return store.get(name)!;
}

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
    verifyIdToken: async (token: string, checkRevoked?: boolean) => {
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

  return { firebaseApp: {}, adminAuth, adminDb, adminStorage: {}, FieldValue: {} };
});

import { createApp } from '../src/app.js';

const app = createApp();

const SAMPLE_JPEG_BUFFER = await sharp({
  create: { width: 120, height: 120, channels: 3, background: { r: 16, g: 36, b: 59 } },
})
  .jpeg({ quality: 80 })
  .toBuffer();
const SAMPLE_PNG_BUFFER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const EXECUTABLE_BUFFER = Buffer.from('MZ\x90\x00This is an exe');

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

async function createAndSetupStudent(adminHeader: string, email: string) {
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

  await request(app)
    .post('/api/v1/student/profile/submit')
    .set('Authorization', studentHeader)
    .send({
      personalInformation: {
        firstName: 'Aarav',
        lastName: 'Patil',
        fullLegalName: 'Aarav Patil',
        mobileNumber: '9876543210',
      },
      addressInformation: {
        addressLine1: 'Gat No 21 Karab Road',
        city: 'Bhadgaon',
        district: 'Jalgaon',
        state: 'Maharashtra',
        country: 'India',
        pinCode: '424105',
      },
      educationalInformation: {
        collegeName: 'Pune Institute of Computer Technology',
        degree: 'B.E.',
        branch: 'Computer Engineering',
        currentAcademicYear: 'Final Year',
        semester: '8',
        admissionYear: 2022,
        expectedGraduationYear: 2026,
        enrollmentNumber: 'PICT2022001',
      },
      professionalInformation: {
        technicalSkills: ['TypeScript', 'React', 'Node.js'],
        professionalIntro: 'Full stack engineering intern building enterprise applications.',
      },
      declarationAccepted: true,
    });

  return { uid, studentHeader };
}

describe('Heal Bharat WorkDesk Phase 2 — Complete DP01–DP10 & Security Suite', () => {
  beforeEach(() => {
    for (const m of store.values()) m.clear();
    authUsers.clear();
    uidCounter = 1;
  });

  it('End-to-End Acceptance Scenario: DP01 Offer -> DP02/03 Policies -> DP04/05 Docs (with reject & re-upload) -> DP06/07 Signing -> DP08 Exit -> DP09 Decl -> DP10 Final HR Approval', async () => {
    const adminHeader = seedAdmin();
    const { uid, studentHeader } = await createAndSetupStudent(adminHeader, 'e2e@example.com');

    // 1. Admin assigns default DP01-DP10 workflow
    const wfList = await request(app).get('/api/v1/admin/workflows').set('Authorization', adminHeader);
    expect(wfList.status).toBe(200);
    const defaultWfId = wfList.body.data[0].id as string;

    const assignRes = await request(app)
      .post(`/api/v1/admin/workflows/${defaultWfId}/assign`)
      .set('Authorization', adminHeader)
      .send({ targetType: 'CANDIDATE', targetIds: [uid] });
    expect(assignRes.status).toBe(200);
    expect(assignRes.body.data.assignedCount).toBe(1);

    // 2. Verify locked task cannot be bypassed via direct API call
    const onbRes1 = await request(app).get('/api/v1/student/onboarding').set('Authorization', studentHeader);
    const dp02Task = onbRes1.body.data.tasks.find((t: { processCode: string }) => t.processCode === 'DP02');
    const bypassLocked = await request(app)
      .post(`/api/v1/student/onboarding/tasks/${dp02Task.id}/submit`)
      .set('Authorization', studentHeader)
      .send({});
    expect(bypassLocked.status).toBe(403);

    // 3. DP01: Admin creates & issues offer letter, Student accepts
    const offerDraft = await request(app)
      .post('/api/v1/admin/offer-letters')
      .set('Authorization', adminHeader)
      .send({
        candidateUid: uid,
        designation: 'Software Engineering Intern',
        internshipType: 'FULL_TIME',
        internshipMode: 'REMOTE',
        internshipStartDate: '2026-12-15',
        internshipEndDate: '2027-06-15',
        duration: '6 Months',
        stipendType: 'PAID',
        stipendAmount: 15000,
        expiryDate: '2026-12-30',
        authorizedSignatoryName: 'HR Director',
        authorizedSignatoryDesignation: 'Director HR',
      });
    expect(offerDraft.status).toBe(201);
    const offerId = offerDraft.body.data.id as string;

    const issueRes = await request(app)
      .post(`/api/v1/admin/offer-letters/${offerId}/issue`)
      .set('Authorization', adminHeader);
    expect(issueRes.status).toBe(200);

    const acceptRes = await request(app)
      .post(`/api/v1/student/offer-letter/${offerId}/respond`)
      .set('Authorization', studentHeader)
      .send({ decision: 'ACCEPTED', acknowledgedContents: true });
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.data.status).toBe('ACCEPTED');

    // Duplicate acceptance prevented
    const dupAccept = await request(app)
      .post(`/api/v1/student/offer-letter/${offerId}/respond`)
      .set('Authorization', studentHeader)
      .send({ decision: 'ACCEPTED', acknowledgedContents: true });
    expect(dupAccept.status).toBe(409);

    // 4. DP02 & DP03: Admin publishes Guidelines & Terms, Student acknowledges
    const pol1 = await request(app)
      .post('/api/v1/admin/policies')
      .set('Authorization', adminHeader)
      .send({
        title: 'Internship Guidelines',
        category: 'INTERNSHIP_GUIDELINES',
        content: 'Official Heal Bharat Services LLP internship workplace guidelines.',
        effectiveDate: '2026-12-01',
        clauses: ['I agree to follow workplace guidelines.'],
      });
    await request(app)
      .post(`/api/v1/admin/policies/${pol1.body.data.id}/publish`)
      .set('Authorization', adminHeader);

    const terms = await request(app)
      .post('/api/v1/admin/policies')
      .set('Authorization', adminHeader)
      .send({
        title: 'Onboarding Terms & Conditions',
        category: 'TERMS_AND_CONDITIONS',
        content: 'Applicable onboarding Terms & Conditions governed by laws of India.',
        effectiveDate: '2026-12-01',
        clauses: ['I accept the Terms & Conditions.'],
      });
    await request(app)
      .post(`/api/v1/admin/policies/${terms.body.data.id}/publish`)
      .set('Authorization', adminHeader);

    const ackPol1 = await request(app)
      .post(`/api/v1/student/policies/${pol1.body.data.id}/acknowledge`)
      .set('Authorization', studentHeader)
      .send({ acceptedClauses: ['I agree to follow workplace guidelines.'], confirmed: true });
    expect(ackPol1.status).toBe(201);

    const ackTerms = await request(app)
      .post(`/api/v1/student/policies/${terms.body.data.id}/acknowledge`)
      .set('Authorization', studentHeader)
      .send({ acceptedClauses: ['I accept the Terms & Conditions.'], confirmed: true });
    expect(ackTerms.status).toBe(201);

    // 5. DP04 & DP05: Student uploads mandatory docs (invalid file rejected; valid accepted; 1 rejected & re-uploaded; all verified)
    const docListRes = await request(app).get('/api/v1/student/documents').set('Authorization', studentHeader);
    const mandatoryReqs = docListRes.body.data.filter(
      (i: { requirement: { isMandatory: boolean } }) => i.requirement.isMandatory
    );
    expect(mandatoryReqs.length).toBe(2);

    // Reject executable masquerading as PDF
    const badUpload = await request(app)
      .post(`/api/v1/student/documents/${mandatoryReqs[0].requirement.id}/upload`)
      .set('Authorization', studentHeader)
      .attach('file', EXECUTABLE_BUFFER, 'malware.pdf');
    expect(badUpload.status).toBe(400);

    // Upload all mandatory docs (exactly 2: PASSPORT_PHOTO + IDENTITY_PROOF)
    expect(mandatoryReqs.length).toBe(2);
    const pngRejectedOnPhoto = await request(app)
      .post(`/api/v1/student/documents/${mandatoryReqs[0].requirement.id}/upload`)
      .set('Authorization', studentHeader)
      .attach('file', SAMPLE_PNG_BUFFER, 'photo.png');
    expect(pngRejectedOnPhoto.status).toBe(400);

    const uploadedDocIds: string[] = [];
    for (const item of mandatoryReqs) {
      const up = await request(app)
        .post(`/api/v1/student/documents/${item.requirement.id}/upload`)
        .set('Authorization', studentHeader)
        .attach(
          'file',
          SAMPLE_JPEG_BUFFER,
          item.requirement.documentType === 'PASSPORT_PHOTO' ? 'photo.jpg' : 'id-proof.jpg'
        );
      expect(up.status).toBe(201);
      uploadedDocIds.push(up.body.data.id);
    }

    const submitDp04 = await request(app)
      .post('/api/v1/student/documents/submit-dp04')
      .set('Authorization', studentHeader);
    expect(submitDp04.status).toBe(200);

    // Admin rejects first doc -> Student re-uploads v2 -> Admin verifies all
    const rejectDoc = await request(app)
      .post(`/api/v1/admin/documents/${uploadedDocIds[0]}/verify`)
      .set('Authorization', adminHeader)
      .send({ decision: 'REUPLOAD_REQUIRED', remarks: 'Please upload a clearer photo.' });
    expect(rejectDoc.status).toBe(200);

    const reupload = await request(app)
      .post(`/api/v1/student/documents/${mandatoryReqs[0].requirement.id}/upload`)
      .set('Authorization', studentHeader)
      .attach('file', SAMPLE_JPEG_BUFFER, 'photo-v2.jpg');
    expect(reupload.status).toBe(201);
    expect(reupload.body.data.currentVersion).toBe(2);

    for (const docId of uploadedDocIds) {
      const ver = await request(app)
        .post(`/api/v1/admin/documents/${docId}/verify`)
        .set('Authorization', adminHeader)
        .send({ decision: 'VERIFIED', remarks: 'Verified' });
      expect(ver.status).toBe(200);
    }

    // Verified document cannot be overwritten by student
    const overwriteAttempt = await request(app)
      .post(`/api/v1/student/documents/${mandatoryReqs[0].requirement.id}/upload`)
      .set('Authorization', studentHeader)
      .attach('file', SAMPLE_JPEG_BUFFER, 'overwrite.jpg');
    expect(overwriteAttempt.status).toBe(409);

    // 6. DP06 & DP07: Admin publishes & assigns NDA + Internship Agreement; Student signs both
    const ndaTpl = await request(app)
      .post('/api/v1/admin/agreements/templates')
      .set('Authorization', adminHeader)
      .send({
        title: 'Confidentiality & NDA Agreement',
        agreementType: 'NDA',
        referencePrefix: 'HB-NDA',
        content: 'NDA between {{companyLegalName}} and {{candidateFullName}} ({{candidateId}}).',
        clauses: ['I agree to maintain strict confidentiality.'],
      });
    await request(app)
      .post(`/api/v1/admin/agreements/templates/${ndaTpl.body.data.id}/publish`)
      .set('Authorization', adminHeader);
    const ndaAssign = await request(app)
      .post(`/api/v1/admin/agreements/templates/${ndaTpl.body.data.id}/assign`)
      .set('Authorization', adminHeader)
      .send({ candidateUid: uid });

    const agrTpl = await request(app)
      .post('/api/v1/admin/agreements/templates')
      .set('Authorization', adminHeader)
      .send({
        title: 'Internship Agreement',
        agreementType: 'INTERNSHIP_AGREEMENT',
        referencePrefix: 'HB-INT',
        content: 'Internship Agreement for {{candidateFullName}} as {{designation}}.',
        clauses: ['I accept the internship agreement terms.'],
      });
    await request(app)
      .post(`/api/v1/admin/agreements/templates/${agrTpl.body.data.id}/publish`)
      .set('Authorization', adminHeader);
    const agrAssign = await request(app)
      .post(`/api/v1/admin/agreements/templates/${agrTpl.body.data.id}/assign`)
      .set('Authorization', adminHeader)
      .send({ candidateUid: uid });

    const signNda = await request(app)
      .post(`/api/v1/student/agreements/${ndaAssign.body.data.id}/sign`)
      .set('Authorization', studentHeader)
      .send({
        signatureMethod: 'TYPED_NAME',
        signatureValue: 'Aarav Patil',
        acceptedClauses: ['I agree to maintain strict confidentiality.'],
        signingDeclaration: 'I electronically sign this NDA.',
        confirmed: true,
      });
    expect(signNda.status).toBe(201);

    // Duplicate signing prevented
    const dupSign = await request(app)
      .post(`/api/v1/student/agreements/${ndaAssign.body.data.id}/sign`)
      .set('Authorization', studentHeader)
      .send({
        signatureMethod: 'TYPED_NAME',
        signatureValue: 'Aarav Patil',
        acceptedClauses: ['I agree to maintain strict confidentiality.'],
        signingDeclaration: 'I electronically sign this NDA.',
        confirmed: true,
      });
    expect(dupSign.status).toBe(409);

    const signAgr = await request(app)
      .post(`/api/v1/student/agreements/${agrAssign.body.data.id}/sign`)
      .set('Authorization', studentHeader)
      .send({
        signatureMethod: 'TYPED_NAME',
        signatureValue: 'Aarav Patil',
        acceptedClauses: ['I accept the internship agreement terms.'],
        signingDeclaration: 'I electronically sign this Internship Agreement.',
        confirmed: true,
      });
    expect(signAgr.status).toBe(201);

    // 7. DP08: Exit Policy acknowledgement
    const exitPol = await request(app)
      .post('/api/v1/admin/policies')
      .set('Authorization', adminHeader)
      .send({
        title: 'Internship Completion & Exit Policy',
        category: 'EXIT_POLICY',
        content: 'Official exit, handover, and certificate eligibility policy.',
        effectiveDate: '2026-12-01',
        clauses: ['I understand the completion & exit policy.'],
      });
    await request(app)
      .post(`/api/v1/admin/policies/${exitPol.body.data.id}/publish`)
      .set('Authorization', adminHeader);

    const ackExit = await request(app)
      .post(`/api/v1/student/policies/${exitPol.body.data.id}/acknowledge`)
      .set('Authorization', studentHeader)
      .send({ acceptedClauses: ['I understand the completion & exit policy.'], confirmed: true });
    expect(ackExit.status).toBe(201);

    // Cannot approve DP10 before DP09 declaration
    const prematureApprove = await request(app)
      .post(`/api/v1/admin/onboarding/${uid}/approve`)
      .set('Authorization', adminHeader)
      .send({ remarks: 'Trying early' });
    expect(prematureApprove.status).toBe(400);

    // 8. DP09: Final Candidate Declaration
    const declRes = await request(app)
      .post('/api/v1/student/onboarding/declaration')
      .set('Authorization', studentHeader)
      .send({
        confirmedItems: ['All information is accurate'],
        signatureMethod: 'TYPED_NAME',
        signatureValue: 'Aarav Patil',
        confirmed: true,
      });
    expect(declRes.status).toBe(201);

    // 9. DP10: Final HR Approval (idempotent)
    const approveRes = await request(app)
      .post(`/api/v1/admin/onboarding/${uid}/approve`)
      .set('Authorization', adminHeader)
      .send({ remarks: 'Welcome to Heal Bharat Services LLP!' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.approvalReference).toMatch(/^HB-ONB-APP-/);

    // Verify 100% completion & records download
    const finalOnb = await request(app)
      .get('/api/v1/student/onboarding')
      .set('Authorization', studentHeader);
    expect(finalOnb.body.data.candidate.onboardingStatus).toBe('COMPLETED');
    expect(finalOnb.body.data.assignment.progressPercentage).toBe(100);

    const pdfCheck = await request(app)
      .get('/api/v1/student/onboarding/completion/pdf')
      .set('Authorization', studentHeader);
    expect(pdfCheck.status).toBe(200);
    expect(pdfCheck.headers['content-type']).toContain('application/pdf');
  });

  it('Security & Withdrawal: Cross-candidate IDOR blocked, circular workflow rejected, and formal withdrawal works', async () => {
    const adminHeader = seedAdmin();
    const s1 = await createAndSetupStudent(adminHeader, 's1@example.com');
    const s2 = await createAndSetupStudent(adminHeader, 's2@example.com');

    // Circular workflow rejected
    const circWf = await request(app)
      .post('/api/v1/admin/workflows')
      .set('Authorization', adminHeader)
      .send({
        name: 'Bad Circular Workflow',
        code: 'CIRC-1',
        tasks: [
          {
            processCode: 'DP01',
            title: 'T1',
            taskType: 'CUSTOM_TASK',
            order: 1,
            responsibleParty: 'STUDENT',
            dependsOn: ['DP02'],
          },
          {
            processCode: 'DP02',
            title: 'T2',
            taskType: 'CUSTOM_TASK',
            order: 2,
            responsibleParty: 'STUDENT',
            dependsOn: ['DP01'],
          },
        ],
      });
    expect(circWf.status).toBe(400);

    // s1 uploads a document -> s2 cannot download it
    const reqs = await request(app).get('/api/v1/student/documents').set('Authorization', s1.studentHeader);
    const reqId = reqs.body.data[0].requirement.id;
    const up = await request(app)
      .post(`/api/v1/student/documents/${reqId}/upload`)
      .set('Authorization', s1.studentHeader)
      .attach('file', SAMPLE_JPEG_BUFFER, 's1.jpg');

    const idorAttempt = await request(app)
      .get(`/api/v1/student/documents/${up.body.data.id}/download`)
      .set('Authorization', s2.studentHeader);
    expect(idorAttempt.status).toBe(403);

    // Formal withdrawal works
    const withdraw = await request(app)
      .post('/api/v1/student/withdrawal')
      .set('Authorization', s1.studentHeader)
      .send({
        reason: 'Personal reasons',
        requestedDate: '2026-12-10',
        explanation: 'Need to withdraw',
      });
    expect(withdraw.status).toBe(201);
  });

  it('DP03 missing policy, dependency lock enforcement, valid acceptance unlocking DP04, and DP04 description update', async () => {
    const adminHeader = seedAdmin();
    const { studentHeader, uid } = await createAndSetupStudent(adminHeader, 'dp03@example.com');

    // Assign workflow (DP01 NOT_STARTED, DP02..DP10 LOCKED)
    const wfList = await request(app).get('/api/v1/admin/workflows').set('Authorization', adminHeader);
    const defaultWfId = wfList.body.data[0].id as string;
    const assignRes = await request(app)
      .post(`/api/v1/admin/workflows/${defaultWfId}/assign`)
      .set('Authorization', adminHeader)
      .send({ targetType: 'CANDIDATE', targetIds: [uid] });
    expect(assignRes.status).toBe(200);

    // 1. Missing policies: before any policy is published, student sees 0 policies
    const emptyPolRes = await request(app).get('/api/v1/student/policies').set('Authorization', studentHeader);
    expect(emptyPolRes.status).toBe(200);
    expect(emptyPolRes.body.data.policies.length).toBe(0);

    // 2. Admin creates & publishes DP02 (INTERNSHIP_GUIDELINES) and DP03 (TERMS_AND_CONDITIONS)
    const gDraft = await request(app).post('/api/v1/admin/policies').set('Authorization', adminHeader).send({
      title: 'Internship Guidelines',
      category: 'INTERNSHIP_GUIDELINES',
      effectiveDate: '2026-12-01',
      content: 'Guidelines content',
      clauses: ['I agree to guidelines.'],
      mandatoryAcknowledgement: true,
    });
    await request(app).post(`/api/v1/admin/policies/${gDraft.body.data.id}/publish`).set('Authorization', adminHeader);

    const tDraft = await request(app).post('/api/v1/admin/policies').set('Authorization', adminHeader).send({
      title: 'Onboarding Terms & Conditions',
      category: 'TERMS_AND_CONDITIONS',
      effectiveDate: '2026-12-01',
      content: 'Terms & Conditions content',
      clauses: ['I accept the Terms & Conditions.'],
      mandatoryAcknowledgement: true,
    });
    await request(app).post(`/api/v1/admin/policies/${tDraft.body.data.id}/publish`).set('Authorization', adminHeader);

    // 3. Dependency enforcement: acknowledging DP03 while LOCKED (before DP01 & DP02) must fail with 403
    const lockedAttempt = await request(app)
      .post(`/api/v1/student/policies/${tDraft.body.data.id}/acknowledge`)
      .set('Authorization', studentHeader)
      .send({ acceptedClauses: ['I accept the Terms & Conditions.'], confirmed: true });
    expect(lockedAttempt.status).toBe(403);
    expect(getCol('termsAcceptances').size).toBe(0);

    // Complete DP01 (Offer) & DP02 (Guidelines)
    const offRes = await request(app).post('/api/v1/admin/offer-letters').set('Authorization', adminHeader).send({
      candidateUid: uid,
      designation: 'Intern',
      internshipType: 'FULL_TIME',
      internshipMode: 'REMOTE',
      internshipStartDate: '2026-12-15',
      internshipEndDate: '2027-03-15',
      duration: '3 Months',
      workingHours: '10-6',
      stipendType: 'UNPAID',
      expiryDate: '2026-12-30',
      authorizedSignatoryName: 'Neeta Sonawane',
      authorizedSignatoryDesignation: 'Director',
      approveBeforeIssue: true,
    });
    await request(app).post(`/api/v1/admin/offer-letters/${offRes.body.data.id}/issue`).set('Authorization', adminHeader);
    await request(app)
      .post(`/api/v1/student/offer-letter/${offRes.body.data.id}/respond`)
      .set('Authorization', studentHeader)
      .send({ decision: 'ACCEPTED', acknowledgedContents: true });

    await request(app)
      .post(`/api/v1/student/policies/${gDraft.body.data.id}/acknowledge`)
      .set('Authorization', studentHeader)
      .send({ acceptedClauses: ['I agree to guidelines.'], confirmed: true });

    // 4. Now DP03 is unlocked; student accepts Terms -> DP03 COMPLETED & DP04 unlocked
    const acceptTerms = await request(app)
      .post(`/api/v1/student/policies/${tDraft.body.data.id}/acknowledge`)
      .set('Authorization', studentHeader)
      .send({ acceptedClauses: ['I accept the Terms & Conditions.'], confirmed: true });
    expect(acceptTerms.status).toBe(201);
    expect(acceptTerms.body.data.task.processCode).toBe('DP03');
    expect(acceptTerms.body.data.task.status).toBe('COMPLETED');

    // 5. Verify fresh /student/onboarding state (simulating refresh / relogin) shows DP03 COMPLETED, DP04 NOT_STARTED & updated description
    const onbRes = await request(app).get('/api/v1/student/onboarding').set('Authorization', studentHeader);
    expect(onbRes.status).toBe(200);
    expect(onbRes.body.data.assignment.progressPercentage).toBe(30);
    const tasks = onbRes.body.data.tasks as Array<{ processCode: string; status: string; description: string }>;
    expect(tasks.find((t) => t.processCode === 'DP03')?.status).toBe('COMPLETED');
    const dp04 = tasks.find((t) => t.processCode === 'DP04')!;
    expect(dp04.status).toBe('NOT_STARTED');
    expect(dp04.description).toContain('Passport-Size Photograph');
    expect(dp04.description).toContain('Identity Proof');
  });
});
