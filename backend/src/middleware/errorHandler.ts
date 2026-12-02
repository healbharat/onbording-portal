import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { ZodError } from 'zod';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';
import { sendError } from '../utils/response.js';

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): Response {
  const requestId = req.requestId;

  if (err instanceof AppError) {
    return sendError(res, err.statusCode, err.code, err.message, err.details, requestId);
  }

  if (err instanceof multer.MulterError) {
    const message =
      err.code === 'LIMIT_FILE_SIZE'
        ? 'File size exceeds the maximum allowed 50 KB limit.'
        : err.message;
    return sendError(res, 400, 'FILE_UPLOAD_ERROR', message, undefined, requestId);
  }

  if (err instanceof ZodError) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      'Input validation failed',
      err.flatten().fieldErrors,
      requestId
    );
  }

  // Handle Firebase Auth / Admin errors safely without leaking internals
  const firebaseErr = err as { code?: string; message?: string };
  if (firebaseErr?.code && typeof firebaseErr.code === 'string') {
    if (firebaseErr.code.startsWith('auth/id-token-revoked')) {
      return sendError(
        res,
        401,
        'SESSION_REVOKED',
        'Your session has been revoked. Please sign in again.',
        undefined,
        requestId
      );
    }
    if (firebaseErr.code.startsWith('auth/id-token-expired')) {
      return sendError(
        res,
        401,
        'TOKEN_EXPIRED',
        'Your session has expired. Please sign in again.',
        undefined,
        requestId
      );
    }
    if (firebaseErr.code === 'auth/email-already-exists') {
      return sendError(
        res,
        409,
        'EMAIL_ALREADY_EXISTS',
        'An account with this email address already exists.',
        undefined,
        requestId
      );
    }
  }

  if (!env.isProduction) {
    console.error(`[${requestId}] Unhandled error:`, err);
  } else {
    console.error(`[${requestId}] Unhandled error:`, err instanceof Error ? err.message : 'Unknown');
  }

  return sendError(
    res,
    500,
    'INTERNAL_ERROR',
    'An unexpected error occurred. Please try again later.',
    undefined,
    requestId
  );
}
