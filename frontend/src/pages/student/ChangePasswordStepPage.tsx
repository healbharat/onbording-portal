import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { evaluatePasswordStrength, passwordSchema } from '@workdesk/shared';
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from 'firebase/auth';
import { Check, Eye, EyeOff, Lock, X } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Navigate, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { useAuth } from '@/context/AuthContext';
import { ApiClientError, apiRequest } from '@/lib/api';
import { auth } from '@/lib/firebase';

const changePassSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: 'New passwords do not match',
    path: ['confirmPassword'],
  })
  .refine((d) => d.currentPassword !== d.newPassword, {
    message: 'New password must be different from temporary password',
    path: ['newPassword'],
  });

type FormValues = z.infer<typeof changePassSchema>;

export function ChangePasswordStepPage() {
  const { user, refreshSession } = useAuth();
  const navigate = useNavigate();
  const [showPass, setShowPass] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [passwordUpdatedInAuth, setPasswordUpdatedInAuth] = React.useState(false);
  const [recovering, setRecovering] = React.useState(false);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(changePassSchema),
  });

  if (user && !user.emailVerified) {
    return <Navigate to="/student/setup/verify-email" replace />;
  }
  if (user && !user.mustChangePassword) {
    return <Navigate to={user.profileCompleted ? '/student/dashboard' : '/student/setup/profile'} replace />;
  }

  const newPass = watch('newPassword') || '';
  const strength = evaluatePasswordStrength(newPass);

  const completeBackendPasswordChange = async (recoveryOnly = false) => {
    try {
      await apiRequest(
        '/auth/complete-password-change',
        {
          method: 'POST',
          body: JSON.stringify({ recoveryOnly }),
        },
        { forceRefreshToken: true }
      );
    } catch (err) {
      // Right after updatePassword, Firebase Auth may need a moment for the refreshed token to settle
      if (err instanceof ApiClientError && (err.status === 401 || err.code === 'SESSION_REVOKED')) {
        await new Promise((r) => setTimeout(r, 400));
        await apiRequest(
          '/auth/complete-password-change',
          {
            method: 'POST',
            body: JSON.stringify({ recoveryOnly }),
          },
          { forceRefreshToken: true }
        );
      } else {
        throw err;
      }
    }

    const session = await refreshSession(true);
    const nextStep = session?.setupStep;
    if (nextStep === 'COMPLETED') {
      navigate('/student/dashboard', { replace: true });
    } else {
      navigate('/student/setup/profile', { replace: true });
    }
  };

  const handleCompleteRecovery = async (recoveryOnly = false) => {
    setErrorMsg(null);
    setRecovering(true);
    try {
      await completeBackendPasswordChange(recoveryOnly);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to sync your password-change status. Please try again.'
      );
    } finally {
      setRecovering(false);
    }
  };

  const onSubmit = async (values: FormValues) => {
    setErrorMsg(null);
    const fbUser = auth.currentUser;
    if (!fbUser || !fbUser.email) return;

    let updatedAuth = passwordUpdatedInAuth;
    try {
      if (!updatedAuth) {
        const cred = EmailAuthProvider.credential(fbUser.email, values.currentPassword);
        await reauthenticateWithCredential(fbUser, cred);
        await updatePassword(fbUser, values.newPassword);
        updatedAuth = true;
        setPasswordUpdatedInAuth(true);
      }

      await completeBackendPasswordChange(false);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
        setErrorMsg('Current temporary password is incorrect.');
      } else if (updatedAuth) {
        setErrorMsg(
          'Your password was updated in Firebase Auth, but saving your account state failed. Click "Complete Account Update" below to finish without re-entering your password.'
        );
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to update password.');
      }
    }
  };

  return (
    <Card className="mx-auto max-w-xl">
      <CardHeader>
        <CardTitle>Step 02 — Change Temporary Password</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="mb-5 text-xs text-[#64748B]">
          For your account security, you must replace the administrator-issued temporary password before creating your profile.
        </p>

        {errorMsg && (
          <div className="mb-4 rounded border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-[#DC2626]">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#0F172A]">
              Current Temporary Password
            </label>
            <div className="relative">
              <Lock className="absolute left-3 top-2.5 h-4 w-4 text-[#64748B]" />
              <Input
                type={showPass ? 'text' : 'password'}
                className="pl-9 pr-10"
                error={errors.currentPassword?.message}
                {...register('currentPassword')}
              />
              <button
                type="button"
                onClick={() => setShowPass((p) => !p)}
                className="absolute right-2.5 top-2 text-[#64748B]"
                aria-label="Toggle password visibility"
              >
                {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {errors.currentPassword && (
              <p className="mt-1 text-xs text-[#DC2626]">{errors.currentPassword.message}</p>
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#0F172A]">New Password</label>
            <Input
              type={showPass ? 'text' : 'password'}
              error={errors.newPassword?.message}
              {...register('newPassword')}
            />
            {errors.newPassword && (
              <p className="mt-1 text-xs text-[#DC2626]">{errors.newPassword.message}</p>
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#0F172A]">
              Confirm New Password
            </label>
            <Input
              type={showPass ? 'text' : 'password'}
              error={errors.confirmPassword?.message}
              {...register('confirmPassword')}
            />
            {errors.confirmPassword && (
              <p className="mt-1 text-xs text-[#DC2626]">{errors.confirmPassword.message}</p>
            )}
          </div>

          {/* Password Requirements Checklist */}
          <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs">
            <div className="mb-2 flex items-center justify-between">
              <span className="font-medium text-[#0F172A]">Password Strength</span>
              <span className="font-semibold text-[#2563EB]">{strength.label}</span>
            </div>
            <div className="grid gap-1.5 sm:grid-cols-2">
              <RequirementItem ok={strength.checks.minLength} label="At least 10 characters" />
              <RequirementItem ok={strength.checks.uppercase} label="One uppercase letter" />
              <RequirementItem ok={strength.checks.lowercase} label="One lowercase letter" />
              <RequirementItem ok={strength.checks.number} label="One number" />
              <RequirementItem ok={strength.checks.specialChar} label="One special character" />
            </div>
          </div>

          {passwordUpdatedInAuth ? (
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              loading={recovering}
              onClick={() => void handleCompleteRecovery(false)}
            >
              Complete Account Update
            </Button>
          ) : (
            <>
              <Button type="submit" variant="secondary" className="w-full" loading={isSubmitting}>
                Update Password &amp; Continue
              </Button>
              <div className="pt-1 text-center">
                <button
                  type="button"
                  disabled={recovering}
                  onClick={() => void handleCompleteRecovery(true)}
                  className="text-xs font-medium text-[#2563EB] hover:underline disabled:opacity-50"
                >
                  {recovering ? 'Checking password status...' : 'Already changed your password? Sync account status'}
                </button>
              </div>
            </>
          )}
        </form>
      </CardContent>
    </Card>
  );
}

function RequirementItem({ ok, label }: { ok: boolean; label: string }) {
  return (
    <div className={`flex items-center gap-1.5 ${ok ? 'text-[#16A34A]' : 'text-[#64748B]'}`}>
      {ok ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
      <span>{label}</span>
    </div>
  );
}
