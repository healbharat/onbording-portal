import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import type { AppRole } from '@workdesk/shared';
import { signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { Building2, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { CompanyFooter, useCompanySettings } from '@/components/ui/CompanyFooter';
import { Input } from '@/components/ui/Input';
import { useAuth } from '@/context/AuthContext';
import { ApiClientError, apiRequest } from '@/lib/api';
import { auth } from '@/lib/firebase';

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

type LoginFormValues = z.infer<typeof loginSchema>;

function getSafePostLoginPath(candidatePath: string | null | undefined, role: AppRole): string | null {
  if (!candidatePath || !candidatePath.startsWith('/') || candidatePath.startsWith('//')) {
    return null;
  }
  const requiredPrefix =
    role === 'ADMIN' ? '/admin/' : role === 'INTERVIEW_HR' ? '/hr/' : '/student/';
  if (
    !candidatePath.startsWith(requiredPrefix) ||
    candidatePath.startsWith('/student/login') ||
    candidatePath.startsWith('/admin/login') ||
    candidatePath.startsWith('/hr/login')
  ) {
    return null;
  }
  return candidatePath;
}

export function LoginPage({ mode }: { mode: AppRole }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { refreshSession } = useAuth();
  const { data: company } = useCompanySettings();
  const [showPassword, setShowPassword] = React.useState(false);
  const [authError, setAuthError] = React.useState<string | null>(null);

  const isAdmin = mode === 'ADMIN';
  const isHr = mode === 'INTERVIEW_HR';
  const stateFrom = (location.state as { from?: { pathname?: string; search?: string } } | null)?.from;
  const rawRedirect =
    stateFrom?.pathname
      ? `${stateFrom.pathname}${stateFrom.search || ''}`
      : searchParams.get('redirect');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (values: LoginFormValues) => {
    setAuthError(null);
    try {
      await signInWithEmailAndPassword(auth, values.email, values.password);

      // Call first-login endpoint to verify account status, role, and record login timestamp
      const res = await apiRequest<{
        user: { role: AppRole; accountStatus: string };
        setupStep: string;
      }>('/auth/first-login', { method: 'POST' }, { forceRefreshToken: true });

      if (res.data.user.role !== mode) {
        await signOut(auth);
        setAuthError(
          isAdmin
            ? 'This portal is restricted to company administrators.'
            : isHr
            ? 'This portal is restricted to authorized HR Interview Staff.'
            : 'Please use the Administrator or HR login for staff accounts.'
        );
        return;
      }

      const session = await refreshSession(true);

      if (isAdmin) {
        navigate(getSafePostLoginPath(rawRedirect, 'ADMIN') || '/admin/dashboard', { replace: true });
      } else if (isHr) {
        navigate(getSafePostLoginPath(rawRedirect, 'INTERVIEW_HR') || '/hr/dashboard', { replace: true });
      } else {
        const step = session?.setupStep || res.data.setupStep;
        if (step === 'VERIFY_EMAIL') navigate('/student/setup/verify-email', { replace: true });
        else if (step === 'CHANGE_PASSWORD') navigate('/student/setup/change-password', { replace: true });
        else if (step === 'CREATE_PROFILE') navigate('/student/setup/profile', { replace: true });
        else {
          navigate(getSafePostLoginPath(rawRedirect, 'STUDENT') || '/student/dashboard', {
            replace: true,
          });
        }
      }
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'ACCOUNT_DISABLED') {
        navigate('/account-disabled', { replace: true });
        return;
      }
      if (err instanceof ApiClientError && err.code === 'MFA_REQUIRED') {
        setAuthError('Multi-factor authentication is required for administrator access in production.');
        return;
      }
      const fbCode = (err as { code?: string })?.code || '';
      if (fbCode === 'auth/invalid-credential' || fbCode === 'auth/wrong-password' || fbCode === 'auth/user-not-found') {
        setAuthError('Invalid email address or password.');
      } else if (fbCode === 'auth/user-disabled') {
        navigate('/account-disabled', { replace: true });
      } else if (fbCode === 'auth/too-many-requests') {
        setAuthError('Too many failed sign-in attempts. Please try again later.');
      } else {
        setAuthError(err instanceof Error ? err.message : 'Unable to sign in. Please try again.');
      }
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC]">
      <main className="flex flex-1 flex-col lg:flex-row">
        {/* Left Branding Panel */}
        <section className="flex flex-col justify-between bg-[#10243B] px-8 py-10 text-white lg:w-[46%] lg:px-14 lg:py-14">
          <div>
            <div className="flex items-center gap-3">
              {company?.logoUrl ? (
                <img
                  src={company.logoUrl}
                  alt={company.companyLegalName}
                  className="h-9 w-9 rounded bg-white object-contain p-1"
                />
              ) : (
                <div className="flex h-9 w-9 items-center justify-center rounded bg-[#2563EB] text-white">
                  <Building2 className="h-5 w-5" />
                </div>
              )}
              <div>
                <p className="text-sm font-semibold tracking-wide">
                  {company?.companyLegalName || 'Heal Bharat Services LLP'}
                </p>
                <p className="text-xs text-slate-300">
                  {company?.displayName || 'Heal Bharat WorkDesk'}
                </p>
              </div>
            </div>

            <div className="mt-14 max-w-md">
              <div className="inline-flex items-center gap-2 rounded border border-slate-700 bg-[#1B3657] px-2.5 py-1 text-xs font-medium text-slate-200">
                <ShieldCheck className="h-3.5 w-3.5 text-blue-400" />
                {isAdmin
                  ? 'Enterprise Administration'
                  : isHr
                  ? 'HR Interview Staff Workspace'
                  : 'Candidate Onboarding Portal'}
              </div>
              <h1 className="mt-5 text-2xl font-semibold tracking-tight sm:text-3xl">
                {isAdmin
                  ? 'Administrator Workspace'
                  : isHr
                  ? 'HR Interview Workspace'
                  : 'Welcome to Heal Bharat WorkDesk'}
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-slate-300">
                {isAdmin
                  ? 'Securely manage candidate accounts, profiles and onboarding operations.'
                  : isHr
                  ? 'Sign in with your authorized Heal Bharat HR Interview Staff account.'
                  : 'Sign in using the credentials provided by your company administrator to complete your account setup and onboarding process.'}
              </p>
            </div>
          </div>

          <div className="mt-12 border-t border-slate-700/70 pt-6 text-xs text-slate-400">
            <p>
              {company?.registeredOfficeAddress ||
                'Gat No 21 Karab Road, Ram Krishna Nagar, Bhadgaon, Jalgaon - 424105, Maharashtra, India'}
            </p>
          </div>
        </section>

        {/* Right Sign-in Form Panel */}
        <section className="flex flex-1 items-center justify-center px-6 py-12 sm:px-10">
          <div className="w-full max-w-md rounded-md border border-[#E2E8F0] bg-white p-7 shadow-sm sm:p-8">
            <div className="mb-6">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#2563EB]">
                <Lock className="h-3.5 w-3.5" />
                {isAdmin ? 'Admin Sign In' : isHr ? 'HR Staff Sign In' : 'Candidate Sign In'}
              </div>
              <h2 className="mt-1.5 text-xl font-semibold text-[#0F172A]">
                Sign in to your account
              </h2>
              <p className="mt-1 text-xs text-[#64748B]">
                Accounts are provisioned exclusively by authorized Heal Bharat administrators.
              </p>
            </div>

            {authError && (
              <div
                role="alert"
                className="mb-5 rounded border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-[#DC2626]"
              >
                {authError}
              </div>
            )}

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
              <div>
                <label htmlFor="email" className="mb-1.5 block text-xs font-medium text-[#0F172A]">
                  Email Address
                </label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="name@example.com"
                  error={errors.email?.message}
                  {...register('email')}
                />
                {errors.email && (
                  <p className="mt-1 text-xs text-[#DC2626]">{errors.email.message}</p>
                )}
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="password" className="block text-xs font-medium text-[#0F172A]">
                    Password
                  </label>
                  <Link
                    to="/forgot-password"
                    className="text-xs font-medium text-[#2563EB] hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    className="pr-10"
                    error={errors.password?.message}
                    {...register('password')}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-2 text-[#64748B] hover:text-[#0F172A]"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {errors.password && (
                  <p className="mt-1 text-xs text-[#DC2626]">{errors.password.message}</p>
                )}
              </div>

              <Button
                type="submit"
                variant="secondary"
                className="w-full"
                loading={isSubmitting}
              >
                Sign In
              </Button>
            </form>

            <div className="mt-6 border-t border-[#E2E8F0] pt-4 text-xs text-[#64748B]">
              <p>
                Need assistance? Contact{' '}
                <a
                  href={`mailto:${company?.supportEmail || 'healbharatofficial@gmail.com'}`}
                  className="font-medium text-[#2563EB] hover:underline"
                >
                  {company?.supportEmail || 'healbharatofficial@gmail.com'}
                </a>
              </p>
              <p className="mt-2">
                {isAdmin ? (
                  <Link to="/student/login" className="text-[#64748B] hover:text-[#0F172A] hover:underline">
                    Switch to Candidate Login →
                  </Link>
                ) : (
                  <Link to="/admin/login" className="text-[#64748B] hover:text-[#0F172A] hover:underline">
                    Administrator Workspace Login →
                  </Link>
                )}
              </p>
            </div>
          </div>
        </section>
      </main>

      <CompanyFooter />
    </div>
  );
}
