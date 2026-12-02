import * as React from 'react';
import { passwordSchema } from '@workdesk/shared';
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
  verifyBeforeUpdateEmail,
} from 'firebase/auth';
import { KeyRound, Mail, ShieldOff } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { useCompanySettings } from '@/components/ui/CompanyFooter';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/api';
import { auth } from '@/lib/firebase';
import { formatDateTime } from '@/lib/utils';

export function StudentSettingsPage() {
  const { user, candidate, logout, refreshSession } = useAuth();
  const { data: company } = useCompanySettings();

  const [currentPassword, setCurrentPassword] = React.useState('');
  const [newPassword, setNewPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');

  const [newEmail, setNewEmail] = React.useState('');
  const [emailReauthPassword, setEmailReauthPassword] = React.useState('');

  const [msg, setMsg] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);

    if (newPassword !== confirmPassword) {
      setErr('New passwords do not match.');
      return;
    }
    const parsed = passwordSchema.safeParse(newPassword);
    if (!parsed.success) {
      setErr(parsed.error.issues[0]?.message || 'Password does not meet security policy.');
      return;
    }

    const fbUser = auth.currentUser;
    if (!fbUser || !fbUser.email) return;

    setBusy(true);
    try {
      const cred = EmailAuthProvider.credential(fbUser.email, currentPassword);
      await reauthenticateWithCredential(fbUser, cred);
      await updatePassword(fbUser, newPassword);
      await apiRequest('/auth/complete-password-change', { method: 'POST' }, { forceRefreshToken: true });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setMsg('Password updated successfully.');
      await refreshSession(true);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to update password');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    const fbUser = auth.currentUser;
    if (!fbUser || !fbUser.email) return;

    setBusy(true);
    try {
      const cred = EmailAuthProvider.credential(fbUser.email, emailReauthPassword);
      await reauthenticateWithCredential(fbUser, cred);
      await verifyBeforeUpdateEmail(fbUser, newEmail);
      setNewEmail('');
      setEmailReauthPassword('');
      setMsg(
        'Verification link sent to your new email address. Your registered email will update after verification.'
      );
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to initiate email change');
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeAll = async () => {
    await apiRequest('/auth/revoke-sessions', { method: 'POST' });
    setMsg('All active sessions revoked. Signing out...');
    setTimeout(() => void logout(), 1200);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Account Settings"
        description="Manage your password, registered email, sessions, and security details."
      />

      {msg && (
        <div className="rounded border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-[#16A34A]">
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-[#DC2626]">
          {err}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="h-4 w-4" />
              Change Password
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                  Current Password
                </label>
                <Input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                  New Password
                </label>
                <Input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                  Confirm New Password
                </label>
                <Input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </div>
              <Button type="submit" variant="secondary" size="sm" loading={busy}>
                Update Password
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Mail className="h-4 w-4" />
              Update Registered Email
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handleUpdateEmail(e)} className="space-y-3">
              <p className="text-xs text-[#64748B]">
                Current Email: <strong className="text-[#0F172A]">{user?.email}</strong>
              </p>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                  New Email Address
                </label>
                <Input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                  Confirm Current Password
                </label>
                <Input
                  type="password"
                  value={emailReauthPassword}
                  onChange={(e) => setEmailReauthPassword(e.target.value)}
                  required
                />
              </div>
              <Button type="submit" variant="outline" size="sm" loading={busy}>
                Send Verification to New Email
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Account &amp; Session Management</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          <div className="flex justify-between border-b border-slate-100 pb-2">
            <span className="text-[#64748B]">Candidate ID</span>
            <span className="font-mono font-semibold text-[#0F172A]">{candidate?.candidateId}</span>
          </div>
          <div className="flex justify-between border-b border-slate-100 pb-2">
            <span className="text-[#64748B]">Last Login</span>
            <span className="font-medium text-[#0F172A]">{formatDateTime(user?.lastLoginAt)}</span>
          </div>
          <div className="flex justify-between border-b border-slate-100 pb-2">
            <span className="text-[#64748B]">Last Password Update</span>
            <span className="font-medium text-[#0F172A]">
              {formatDateTime(user?.passwordChangedAt)}
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => void logout()}>
                Sign Out Current Session
              </Button>
              <Button variant="danger" size="sm" onClick={() => void handleRevokeAll()}>
                <ShieldOff className="h-3.5 w-3.5" />
                Sign Out of All Sessions
              </Button>
            </div>
            <a
              href={`mailto:${company?.supportEmail || 'healbharatofficial@gmail.com'}`}
              className="font-medium text-[#2563EB] hover:underline"
            >
              Contact Administrator ({company?.supportEmail || 'healbharatofficial@gmail.com'})
            </a>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
