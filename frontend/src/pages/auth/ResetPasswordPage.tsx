import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { passwordSchema } from '@workdesk/shared';
import {
  confirmPasswordReset,
  signInWithEmailAndPassword,
  verifyPasswordResetCode,
} from 'firebase/auth';
import { CheckCircle2, Eye, EyeOff } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { CompanyFooter } from '@/components/ui/CompanyFooter';
import { Input } from '@/components/ui/Input';
import { apiRequest } from '@/lib/api';
import { auth } from '@/lib/firebase';

const resetSchema = z
  .object({
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const oobCode = params.get('oobCode') || '';
  const [verifiedEmail, setVerifiedEmail] = React.useState<string | null>(null);
  const [codeError, setCodeError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState(false);
  const [showPass, setShowPass] = React.useState(false);

  React.useEffect(() => {
    if (!oobCode) {
      setCodeError('Missing or invalid password reset code.');
      return;
    }
    verifyPasswordResetCode(auth, oobCode)
      .then((email) => setVerifiedEmail(email))
      .catch(() => setCodeError('This password reset link is invalid or has expired.'));
  }, [oobCode]);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof resetSchema>>({
    resolver: zodResolver(resetSchema),
  });

  const onSubmit = async (values: z.infer<typeof resetSchema>) => {
    setCodeError(null);
    try {
      await confirmPasswordReset(auth, oobCode, values.password);
      if (verifiedEmail) {
        try {
          await signInWithEmailAndPassword(auth, verifiedEmail, values.password);
          const firstLogin = await apiRequest<{
            user: { role: string };
            setupStep: string;
          }>('/auth/first-login', { method: 'POST' }, { forceRefreshToken: true });
          if (firstLogin.data.user.role === 'STUDENT') {
            const completed = await apiRequest<{ setupStep?: string }>(
              '/auth/complete-password-change',
              { method: 'POST' },
              { forceRefreshToken: true }
            ).catch(() => null);
            const nextStep = completed?.data?.setupStep || firstLogin.data.setupStep;
            if (nextStep === 'VERIFY_EMAIL') {
              navigate('/student/setup/verify-email', { replace: true });
              return;
            }
            if (nextStep === 'CREATE_PROFILE') {
              navigate('/student/setup/profile', { replace: true });
              return;
            }
            if (nextStep === 'COMPLETED') {
              navigate('/student/dashboard', { replace: true });
              return;
            }
          }
        } catch {
          // Fall back to explicit Sign In screen if automatic session sync cannot proceed
        }
      }
      setSuccess(true);
    } catch (err) {
      setCodeError(err instanceof Error ? err.message : 'Failed to reset password.');
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC]">
      <main className="flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-md rounded-md border border-[#E2E8F0] bg-white p-7 shadow-sm">
          <h1 className="text-xl font-semibold text-[#0F172A]">Set New Password</h1>
          {verifiedEmail && (
            <p className="mt-1 text-xs text-[#64748B]">Account: {verifiedEmail}</p>
          )}

          {codeError && (
            <div className="mt-4 rounded border border-red-200 bg-red-50 p-3 text-xs text-[#DC2626]">
              {codeError}
            </div>
          )}

          {success ? (
            <div className="mt-5 space-y-4">
              <div className="flex items-start gap-2 rounded border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-[#16A34A]">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>Your password has been updated. You can now sign in with your new password.</span>
              </div>
              <Link to="/student/login" className="block">
                <Button variant="secondary" className="w-full">
                  Go to Sign In
                </Button>
              </Link>
            </div>
          ) : (
            !codeError && (
              <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#0F172A]">
                    New Password
                  </label>
                  <div className="relative">
                    <Input
                      type={showPass ? 'text' : 'password'}
                      className="pr-10"
                      error={errors.password?.message}
                      {...register('password')}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((p) => !p)}
                      className="absolute right-2.5 top-2 text-[#64748B]"
                    >
                      {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {errors.password && (
                    <p className="mt-1 text-xs text-[#DC2626]">{errors.password.message}</p>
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

                <Button type="submit" variant="secondary" className="w-full" loading={isSubmitting}>
                  Update Password
                </Button>
              </form>
            )
          )}
        </div>
      </main>
      <CompanyFooter />
    </div>
  );
}
