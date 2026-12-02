import { passwordSchema, type SystemSettings, type UserRecord } from '@workdesk/shared';
import dotenv from 'dotenv';
import { env } from '../config/env.js';
import { adminAuth, adminDb } from '../config/firebase.js';
import { recordAuditLog } from '../services/auditService.js';
import { getCompanySettings } from '../services/companySettingsService.js';

dotenv.config();

async function provisionInitialAdmin(): Promise<void> {
  const email = process.env.INITIAL_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.INITIAL_ADMIN_PASSWORD;

  if (!email || !password) {
    console.error(
      'ERROR: INITIAL_ADMIN_EMAIL and INITIAL_ADMIN_PASSWORD environment variables are required.'
    );
    process.exit(1);
  }

  const parsedPass = passwordSchema.safeParse(password);
  if (!parsedPass.success) {
    console.error('ERROR: INITIAL_ADMIN_PASSWORD does not meet password policy:', parsedPass.error.flatten());
    process.exit(1);
  }

  let uid: string;
  try {
    const existing = await adminAuth.getUserByEmail(email);
    uid = existing.uid;
    console.log(`Auth user already exists for ${email} (UID: ${uid}). Updating role claims.`);
  } catch {
    const created = await adminAuth.createUser({
      email,
      password,
      emailVerified: true,
      disabled: false,
    });
    uid = created.uid;
    console.log(`Created Firebase Auth user for ${email} (UID: ${uid}).`);
  }

  await adminAuth.setCustomUserClaims(uid, { role: 'ADMIN' });

  const now = new Date().toISOString();
  const userDocRef = adminDb.collection('users').doc(uid);
  const userSnap = await userDocRef.get();

  if (!userSnap.exists) {
    const adminUser: UserRecord = {
      uid,
      email,
      role: 'ADMIN',
      accountStatus: 'ACTIVE',
      accountSetupStatus: 'PROFILE_COMPLETED',
      emailVerified: true,
      firstLoginCompleted: true,
      mustChangePassword: false,
      profileCompleted: true,
      permissions: ['*'],
      createdBy: 'SYSTEM_PROVISION_SCRIPT',
      createdAt: now,
      updatedAt: now,
      firstLoginAt: now,
      lastLoginAt: null,
      passwordChangedAt: now,
      profileCompletedAt: now,
    };
    await userDocRef.set(adminUser);
  } else {
    await userDocRef.update({
      role: 'ADMIN',
      accountStatus: 'ACTIVE',
      updatedAt: now,
    });
  }

  // Ensure default companySettings & systemSettings exist
  await getCompanySettings();
  const sysRef = adminDb.collection('systemSettings').doc('default');
  const sysSnap = await sysRef.get();
  if (!sysSnap.exists) {
    const sys: SystemSettings = {
      id: 'default',
      tempPasswordExpiryHours: env.tempPasswordExpiryHours,
      requireMfaForAdminsInProd: env.requireMfaForAdminsInProd,
      emailProviderConfigured: false,
      updatedAt: now,
    };
    await sysRef.set(sys);
  }

  await recordAuditLog({
    eventType: 'ADMIN_ACCOUNT_PROVISIONED',
    actorUid: 'SYSTEM_PROVISION_SCRIPT',
    actorRole: 'SYSTEM',
    targetUid: uid,
    action: `Provisioned administrator account (${email})`,
    requestId: 'cli-provision',
    metadata: { email },
  });

  console.log(`Administrator ${email} provisioned successfully.`);
}

provisionInitialAdmin()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Failed to provision administrator:', err);
    process.exit(1);
  });
