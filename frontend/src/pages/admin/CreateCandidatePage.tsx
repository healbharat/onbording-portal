import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  createCandidateSchema,
  evaluatePasswordStrength,
  type CandidateRecord,
  type UserRecord,
} from '@workdesk/shared';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  RefreshCw,
  Send,
} from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import type { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { apiRequest } from '@/lib/api';
import { generateCryptographicPassword } from '@/lib/utils';

type FormValues = z.infer<typeof createCandidateSchema>;

interface CreationResult {
  user: UserRecord;
  candidate: CandidateRecord;
  invitation: {
    created: boolean;
    emailSent: boolean;
    status?: string;
    message: string;
  };
}

export function CreateCandidatePage() {
  const [showPassword, setShowPassword] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [createdResult, setCreatedResult] = React.useState<CreationResult | null>(null);
  const [copiedField, setCopiedField] = React.useState<string | null>(null);
  const [resending, setResending] = React.useState(false);
  const [resendFeedback, setResendFeedback] = React.useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(createCandidateSchema),
    defaultValues: {
      email: '',
      temporaryPassword: '',
      requirePasswordChange: true,
      sendInvitation: true,
      accountStatus: 'ACTIVE',
    },
  });

  const currentPass = watch('temporaryPassword') || '';
  const strength = evaluatePasswordStrength(currentPass);

  const handleGeneratePassword = () => {
    const generated = generateCryptographicPassword(14);
    setValue('temporaryPassword', generated, { shouldValidate: true });
    setShowPassword(true);
  };

  const copyText = async (label: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedField(label);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const onSubmit = async (values: FormValues) => {
    setServerError(null);
    setResendFeedback(null);
    try {
      const res = await apiRequest<CreationResult>('/admin/candidates', {
        method: 'POST',
        body: JSON.stringify({ ...values, sendInvitation: true }),
      });
      setCreatedResult(res.data);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Failed to create candidate account');
    }
  };

  const handleResendInvitation = async () => {
    if (!createdResult || resending) return;
    setResending(true);
    setResendFeedback(null);
    try {
      const res = await apiRequest<{ emailSent: boolean; status: string; message: string }>(
        `/admin/candidates/${createdResult.user.uid}/send-invitation`,
        { method: 'POST' }
      );
      setCreatedResult((prev) =>
        prev
          ? {
              ...prev,
              invitation: {
                ...prev.invitation,
                emailSent: res.data.emailSent,
                status: res.data.status,
                message: res.data.message,
              },
            }
          : prev
      );
      setResendFeedback(res.data.message);
    } catch (err) {
      setResendFeedback(err instanceof Error ? err.message : 'Failed to resend invitation');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Create Candidate Account"
        description="Provision a new student/intern account. Candidates will complete their personal, educational, and professional profile independently after first login."
        breadcrumbs={[
          { label: 'Dashboard', to: '/admin/dashboard' },
          { label: 'Candidates', to: '/admin/candidates' },
          { label: 'Create Candidate' },
        ]}
      />

      {createdResult ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-[#16A34A]">
              <CheckCircle2 className="h-5 w-5" />
              Candidate Account Created Successfully
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="grid gap-4 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-4 sm:grid-cols-2">
              <div>
                <p className="text-xs text-[#64748B]">Candidate ID</p>
                <div className="mt-1 flex items-center gap-2">
                  <span className="font-mono font-semibold text-[#0F172A]">
                    {createdResult.candidate.candidateId}
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyText('id', createdResult.candidate.candidateId)}
                    className="text-[#2563EB] hover:underline"
                    title="Copy Candidate ID"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  {copiedField === 'id' && <span className="text-[11px] text-[#16A34A]">Copied</span>}
                </div>
              </div>
              <div>
                <p className="text-xs text-[#64748B]">Student Email</p>
                <p className="mt-1 font-medium text-[#0F172A]">{createdResult.user.email}</p>
              </div>
              <div>
                <p className="text-xs text-[#64748B]">Invitation Email Status</p>
                <div className="mt-1 flex items-center gap-2">
                  <StatusBadge
                    status={
                      createdResult.invitation.status ||
                      (createdResult.invitation.emailSent ? 'PROVIDER_ACCEPTED' : 'QUEUED')
                    }
                  />
                  <span className="text-xs text-[#64748B]">{createdResult.invitation.message}</span>
                </div>
              </div>
              <div>
                <p className="text-xs text-[#64748B]">Account Status</p>
                <p className="mt-1 font-medium text-[#0F172A]">{createdResult.user.accountStatus}</p>
              </div>
            </div>

            {resendFeedback && (
              <div className="rounded border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-[#2563EB]">
                {resendFeedback}
              </div>
            )}

            {!createdResult.invitation.emailSent && (
              <div className="flex items-start gap-2.5 rounded-md border border-amber-200 bg-amber-50 p-3.5 text-xs text-[#D97706]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-semibold">
                    Welcome Email {createdResult.invitation.status || 'QUEUED'}
                  </p>
                  <p className="mt-0.5 text-amber-900">{createdResult.invitation.message}</p>
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-3 pt-2">
              <Button
                type="button"
                variant="secondary"
                loading={resending}
                onClick={() => void handleResendInvitation()}
              >
                <Send className="h-4 w-4" />
                Resend Invitation
              </Button>
              <Link to={`/admin/candidates/${createdResult.user.uid}`}>
                <Button variant="primary">View Candidate Profile</Button>
              </Link>
              <Button
                variant="outline"
                onClick={() => {
                  setCreatedResult(null);
                  setResendFeedback(null);
                  reset();
                }}
              >
                Create Another Candidate
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card className="max-w-2xl">
          <CardHeader>
            <CardTitle>Candidate Account Credentials</CardTitle>
          </CardHeader>
          <CardContent>
            {serverError && (
              <div className="mb-4 rounded border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-[#DC2626]">
                {serverError}
              </div>
            )}

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
              <div>
                <label htmlFor="email" className="mb-1.5 block text-xs font-medium text-[#0F172A]">
                  Student Email Address <span className="text-[#DC2626]">*</span>
                </label>
                <Input
                  id="email"
                  type="email"
                  placeholder="candidate@example.com"
                  error={errors.email?.message}
                  {...register('email')}
                />
                {errors.email && (
                  <p className="mt-1 text-xs text-[#DC2626]">{errors.email.message}</p>
                )}
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label
                    htmlFor="temporaryPassword"
                    className="block text-xs font-medium text-[#0F172A]"
                  >
                    Temporary Password <span className="text-[#DC2626]">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleGeneratePassword}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Generate Secure Password
                  </button>
                </div>
                <div className="relative">
                  <KeyRound className="absolute left-3 top-2.5 h-4 w-4 text-[#64748B]" />
                  <Input
                    id="temporaryPassword"
                    type={showPassword ? 'text' : 'password'}
                    className="pl-9 pr-10 font-mono"
                    placeholder="Minimum 10 characters with upper, lower, number, symbol"
                    error={errors.temporaryPassword?.message}
                    {...register('temporaryPassword')}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute right-2.5 top-2 text-[#64748B] hover:text-[#0F172A]"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {currentPass && (
                  <p className="mt-1 text-xs text-[#64748B]">
                    Strength: <span className="font-semibold text-[#0F172A]">{strength.label}</span>
                  </p>
                )}
                {errors.temporaryPassword && (
                  <p className="mt-1 text-xs text-[#DC2626]">{errors.temporaryPassword.message}</p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="accountStatus"
                    className="mb-1.5 block text-xs font-medium text-[#0F172A]"
                  >
                    Account Activation Status
                  </label>
                  <Select id="accountStatus" {...register('accountStatus')}>
                    <option value="ACTIVE">Active (Can Sign In)</option>
                    <option value="DISABLED">Disabled (Provisioned Locked)</option>
                  </Select>
                </div>
              </div>

              <div className="space-y-2.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs">
                <label className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-slate-300"
                    {...register('requirePasswordChange')}
                  />
                  <span className="font-medium text-[#0F172A]">
                    Require password change on first login (Recommended)
                  </span>
                </label>

                <div className="flex items-start gap-2.5 rounded border border-blue-200 bg-blue-50 px-3 py-2.5 text-[#1E3A8A]">
                  <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" />
                  <span>
                    An official account activation and onboarding guide email will automatically be
                    sent to this student.
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3 pt-2">
                <Button type="submit" variant="secondary" loading={isSubmitting}>
                  Create Candidate Account
                </Button>
                <Link to="/admin/candidates">
                  <Button type="button" variant="outline">
                    Cancel
                  </Button>
                </Link>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
