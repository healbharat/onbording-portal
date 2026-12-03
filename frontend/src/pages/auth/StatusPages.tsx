import * as React from 'react';
import { applyActionCode } from 'firebase/auth';
import { Ban, Building2, CheckCircle2, ShieldAlert } from 'lucide-react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { CompanyFooter } from '@/components/ui/CompanyFooter';
import { useAuth } from '@/context/AuthContext';
import { auth } from '@/lib/firebase';

export function LandingRedirectPage() {
  const { user, loading } = useAuth();

  if (loading) return null;
  if (user?.role === 'ADMIN') return <Navigate to="/admin/dashboard" replace />;
  if (user?.role === 'INTERVIEW_HR') return <Navigate to="/hr/dashboard" replace />;
  if (user?.role === 'STUDENT') return <Navigate to="/student/dashboard" replace />;

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC]">
      <main className="flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-lg rounded-md border border-[#E2E8F0] bg-white p-8 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded bg-[#10243B] text-white">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-[#0F172A]">Heal Bharat WorkDesk</h1>
              <p className="text-xs text-[#64748B]">
                Enterprise Candidate Onboarding &amp; Management Portal
              </p>
            </div>
          </div>

          <p className="mt-5 text-sm text-[#64748B]">
            Select your workspace portal to sign in. Accounts are provisioned by Heal Bharat Services LLP administrators.
          </p>

          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            <Link to="/student/login">
              <Button variant="secondary" className="w-full">
                Candidate Portal
              </Button>
            </Link>
            <Link to="/hr/login">
              <Button variant="outline" className="w-full">
                HR Interview Staff
              </Button>
            </Link>
            <Link to="/admin/login">
              <Button variant="outline" className="w-full">
                Administrator
              </Button>
            </Link>
          </div>
        </div>
      </main>
      <CompanyFooter />
    </div>
  );
}

export function UnauthorizedPage() {
  const { logout } = useAuth();
  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC]">
      <main className="flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-md rounded-md border border-[#E2E8F0] bg-white p-8 text-center shadow-sm">
          <ShieldAlert className="mx-auto h-10 w-10 text-[#D97706]" />
          <h1 className="mt-4 text-lg font-semibold text-[#0F172A]">Unauthorized Access</h1>
          <p className="mt-2 text-xs text-[#64748B]">
            You do not have permission to access this resource. Please sign in with an authorized account.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link to="/">
              <Button variant="outline">Go Home</Button>
            </Link>
            <Button variant="primary" onClick={() => void logout()}>
              Sign Out
            </Button>
          </div>
        </div>
      </main>
      <CompanyFooter />
    </div>
  );
}

export function AccountDisabledPage() {
  const { logout } = useAuth();
  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC]">
      <main className="flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-md rounded-md border border-[#E2E8F0] bg-white p-8 text-center shadow-sm">
          <Ban className="mx-auto h-10 w-10 text-[#DC2626]" />
          <h1 className="mt-4 text-lg font-semibold text-[#0F172A]">Account Disabled</h1>
          <p className="mt-2 text-xs text-[#64748B]">
            Your Heal Bharat WorkDesk account has been deactivated by an administrator. Contact HR or your administrator for assistance.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Button variant="outline" onClick={() => void logout()}>
              Sign Out
            </Button>
          </div>
        </div>
      </main>
      <CompanyFooter />
    </div>
  );
}

export function VerifyEmailCallbackPage() {
  const [params] = useSearchParams();
  const oobCode = params.get('oobCode');
  const [status, setStatus] = React.useState<'loading' | 'success' | 'error'>('loading');

  React.useEffect(() => {
    if (!oobCode) {
      setStatus('error');
      return;
    }
    applyActionCode(auth, oobCode)
      .then(() => setStatus('success'))
      .catch(() => setStatus('error'));
  }, [oobCode]);

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC]">
      <main className="flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-md rounded-md border border-[#E2E8F0] bg-white p-8 text-center shadow-sm">
          {status === 'loading' && <p className="text-sm text-[#64748B]">Verifying your email...</p>}
          {status === 'success' && (
            <>
              <CheckCircle2 className="mx-auto h-10 w-10 text-[#16A34A]" />
              <h1 className="mt-4 text-lg font-semibold text-[#0F172A]">Email Verified</h1>
              <p className="mt-2 text-xs text-[#64748B]">
                Your email address has been verified. Return to setup to continue.
              </p>
              <Link to="/student/setup/verify-email" className="mt-5 inline-block">
                <Button variant="secondary">Continue Account Setup</Button>
              </Link>
            </>
          )}
          {status === 'error' && (
            <>
              <ShieldAlert className="mx-auto h-10 w-10 text-[#DC2626]" />
              <h1 className="mt-4 text-lg font-semibold text-[#0F172A]">Verification Failed</h1>
              <p className="mt-2 text-xs text-[#64748B]">
                The verification link is invalid or expired. Please request a new link after signing in.
              </p>
              <Link to="/student/login" className="mt-5 inline-block">
                <Button variant="outline">Back to Sign In</Button>
              </Link>
            </>
          )}
        </div>
      </main>
      <CompanyFooter />
    </div>
  );
}
