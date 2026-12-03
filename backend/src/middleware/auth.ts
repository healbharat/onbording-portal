import type { NextFunction, Request, Response } from 'express';
import type { AppRole, InterviewPermission, UserRecord } from '@workdesk/shared';
import { resolveSetupStep } from '@workdesk/shared';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { env } from '../config/env.js';
import { adminAuth, adminDb } from '../config/firebase.js';
import { Errors } from '../utils/errors.js';

export interface AuthenticatedContext {
  uid: string;
  email: string;
  role: AppRole;
  token: DecodedIdToken;
  user: UserRecord;
}

declare module 'express-serve-static-core' {
  interface Request {
    auth?: AuthenticatedContext;
  }
}

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.header('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw Errors.unauthorized('Missing or invalid Authorization header');
    }

    const idToken = authHeader.slice('Bearer '.length).trim();
    if (!idToken) {
      throw Errors.unauthorized('Empty authentication token');
    }

    // Verify ID token and check if session was revoked
    const decoded = await adminAuth.verifyIdToken(idToken, true);

    const userSnap = await adminDb.collection('users').doc(decoded.uid).get();
    if (!userSnap.exists) {
      throw Errors.unauthorized('User account record not found');
    }

    const user = userSnap.data() as UserRecord;

    if (user.accountStatus !== 'ACTIVE') {
      throw Errors.accountDisabled();
    }

    // Enforce MFA for Administrators in production when enabled
    if (
      user.role === 'ADMIN' &&
      env.isProduction &&
      env.requireMfaForAdminsInProd &&
      !decoded.firebase?.sign_in_second_factor
    ) {
      throw Errors.mfaRequired();
    }

    req.auth = {
      uid: decoded.uid,
      email: decoded.email || user.email,
      role: user.role,
      token: decoded,
      user,
    };

    next();
  } catch (error) {
    next(error);
  }
}

export function requireRole(...allowedRoles: AppRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(Errors.unauthorized());
      return;
    }

    if (!allowedRoles.includes(req.auth.role)) {
      next(Errors.forbidden('Insufficient permissions for this resource'));
      return;
    }

    next();
  };
}

export function requireSuperAdmin(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  if (!req.auth) {
    next(Errors.unauthorized());
    return;
  }
  if (req.auth.role !== 'ADMIN' || req.auth.user.isSuperAdmin === false) {
    next(Errors.forbidden('Super Admin privileges are required for this resource.'));
    return;
  }
  next();
}

export function requireInterviewPermission(...required: InterviewPermission[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(Errors.unauthorized());
      return;
    }
    if (req.auth.role === 'ADMIN') {
      next();
      return;
    }
    if (req.auth.role !== 'INTERVIEW_HR') {
      next(Errors.forbidden('Insufficient permissions for Interview Management.'));
      return;
    }
    const granted = new Set(req.auth.user.permissions || []);
    const missing = required.filter((p) => !granted.has(p));
    if (missing.length > 0) {
      next(
        Errors.forbidden(
          `Missing required interview permission: ${missing.join(', ')}`
        )
      );
      return;
    }
    next();
  };
}

export function requireSetupComplete(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  if (!req.auth) {
    next(Errors.unauthorized());
    return;
  }

  if (req.auth.role === 'ADMIN' || req.auth.role === 'INTERVIEW_HR') {
    next();
    return;
  }

  const { user } = req.auth;
  if (!user.emailVerified || user.mustChangePassword || !user.profileCompleted) {
    const step = resolveSetupStep(user);
    next(Errors.setupIncomplete(step));
    return;
  }

  next();
}
