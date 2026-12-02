import * as React from 'react';
import { sendEmailVerification } from 'firebase/auth';
import { CheckCircle2, Mail, RefreshCw } from 'lucide-react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/api';
import { auth } from '@/lib/firebase';

export function VerifyEmailStepPage() {
  const { user, firebaseUser, refreshSession } = useAuth();
  const navigate = useNavigate();
  const [cooldown, setCooldown] = React.useState(0);
  const [sending, setSending] = React.useState(false);
  const [checking, setChecking] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  if (user?.emailVerified) {
    return (
      <Navigate
        to={user.mustChangePassword ? '/student/setup/change-password' : '/student/setup/profile'}
        replace
      />
    );
  }

  const handleSend = async () => {
    if (!firebaseUser || cooldown > 0) return;
    setSending(true);
    setError(null);
    setMessage(null);
    try {
      await sendEmailVerification(firebaseUser);
      setMessage('Verification email sent. Please check your inbox and spam folder.');
      setCooldown(60);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send verification email.');
    } finally {
      setSending(false);
    }
  };

  const handleCheckStatus = async () => {
    if (!auth.currentUser) return;
    setChecking(true);
    setError(null);
    setMessage(null);
    try {
      await auth.currentUser.reload();
      const res = await apiRequest<{ emailVerified: boolean; setupStep: string }>(
        '/auth/sync-email-verification',
        { method: 'POST' },
        { forceRefreshToken: true }
      );
      if (!res.data.emailVerified) {
        setError('Email is not verified yet. Please click the verification link in your email.');
        return;
      }
      await refreshSession(true);
      navigate('/student/setup/change-password', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify status.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <Card className="mx-auto max-w-xl">
      <CardHeader>
        <CardTitle>Step 01 — Verify Your Email Address</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="text-xs text-[#64748B]">
          Before updating your temporary password and creating your profile, you must verify ownership of your registered email address.
        </p>

        <div className="flex items-center gap-3 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
          <Mail className="h-5 w-5 text-[#2563EB]" />
          <div>
            <p className="text-[11px] text-[#64748B]">Registered Email Address</p>
            <p className="font-semibold text-[#0F172A]">{user?.email}</p>
          </div>
        </div>

        {message && (
          <div className="rounded border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-[#16A34A]">
            {message}
          </div>
        )}
        {error && (
          <div className="rounded border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-[#DC2626]">
            {error}
          </div>
        )}

        <div className="flex flex-wrap gap-3 pt-2">
          <Button
            variant="outline"
            onClick={() => void handleSend()}
            loading={sending}
            disabled={cooldown > 0}
          >
            <Mail className="h-4 w-4" />
            {cooldown > 0 ? `Resend in ${cooldown}s` : 'Send Verification Email'}
          </Button>

          <Button
            variant="secondary"
            onClick={() => void handleCheckStatus()}
            loading={checking}
          >
            <RefreshCw className="h-4 w-4" />
            Check Verification Status
          </Button>
        </div>

        <div className="flex items-center gap-2 border-t border-[#E2E8F0] pt-3 text-[11px] text-[#64748B]">
          <CheckCircle2 className="h-3.5 w-3.5 text-[#16A34A]" />
          <span>You will automatically proceed to Step 02 once verification is confirmed.</span>
        </div>
      </CardContent>
    </Card>
  );
}
