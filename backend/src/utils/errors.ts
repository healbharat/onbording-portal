export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    Object.setPrototypeOf(this, AppError.prototype);
  }
}

export const Errors = {
  unauthorized: (message = 'Authentication required') =>
    new AppError(401, 'UNAUTHORIZED', message),
  sessionRevoked: (message = 'Session expired or revoked. Please sign in again.') =>
    new AppError(401, 'SESSION_REVOKED', message),
  forbidden: (message = 'You do not have permission to perform this action') =>
    new AppError(403, 'FORBIDDEN', message),
  accountDisabled: (message = 'Your account has been disabled. Please contact your administrator.') =>
    new AppError(403, 'ACCOUNT_DISABLED', message),
  mfaRequired: (message = 'Multi-factor authentication is required for administrator access in production.') =>
    new AppError(403, 'MFA_REQUIRED', message),
  setupIncomplete: (step: string, message = 'Complete mandatory account setup before accessing this resource.') =>
    new AppError(403, 'SETUP_INCOMPLETE', message, { currentSetupStep: step }),
  stepLocked: (details: {
    requestedStep: string;
    requiredStep: string;
    requiredStepTitle: string;
    currentStep: string;
    currentStepTitle: string;
    redirectRoute: string;
    message?: string;
  }) =>
    new AppError(
      403,
      'STEP_LOCKED',
      details.message ||
        `Please complete ${details.requiredStep} — ${details.requiredStepTitle} before continuing.`,
      details
    ),
  notFound: (message = 'Resource not found') =>
    new AppError(404, 'NOT_FOUND', message),
  conflict: (message = 'Resource already exists') =>
    new AppError(409, 'CONFLICT', message),
  badRequest: (message = 'Invalid request', details?: unknown) =>
    new AppError(400, 'BAD_REQUEST', message, details),
  validation: (details: unknown, message = 'Validation failed') =>
    new AppError(400, 'VALIDATION_ERROR', message, details),
  internal: (message = 'An unexpected internal error occurred') =>
    new AppError(500, 'INTERNAL_ERROR', message),
};
