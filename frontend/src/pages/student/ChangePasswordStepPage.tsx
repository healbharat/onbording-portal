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
import { apiRequest } from '@/lib/api';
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

  const onSubmit = async (values: FormValues) => {
    setErrorMsg(null);
    const fbUser = auth.currentUser;
    if (!fbUser || !fbUser.email) return;

    try {
      const cred = EmailAuthProvider.credential(fbUser.email, values.currentPassword);
      await reauthenticateWithCredential(fbUser, cred);
      await updatePassword(fbUser, values.newPassword);

      await apiRequest(
        '/auth/complete-password-change',
        { method: 'POST' },
        { forceRefreshToken: true }
      );

      await refreshSession(true);
      navigate('/student/setup/profile', { replace: true });
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
        setErrorMsg('Current temporary password is incorrect.');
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

          <Button type="submit" variant="secondary" className="w-full" loading={isSubmitting}>
            Update Password &amp; Continue
          </Button>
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
