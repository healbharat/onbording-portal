import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  adminCandidateUpdateSchema,
  formatCandidateDisplayName,
  INTERNSHIP_MODES,
  INTERNSHIP_TYPES,
  STIPEND_TYPES,
  type AuditLogRecord,
  type BatchRecord,
  type CandidateRecord,
  type DepartmentRecord,
  type UserRecord,
} from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Ban,
  CheckCircle2,
  KeyRound,
  Mail,
  ShieldOff,
} from 'lucide-react';
import { useForm } from 'react-hook-form';
import { useParams } from 'react-router-dom';
import type { z } from 'zod';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { ProgressBar, Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Textarea } from '@/components/ui/Textarea';
import { apiRequest } from '@/lib/api';
import { cn, formatDate, formatDateTime, generateCryptographicPassword } from '@/lib/utils';
import { CandidateOnboardingTabs } from './CandidateOnboardingTabs';

type TabKey =
  | 'overview'
  | 'personal'
  | 'educational'
  | 'professional'
  | 'security'
  | 'internship'
  | 'offers'
  | 'onboarding'
  | 'documents'
  | 'agreements'
  | 'activity';

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'overview', label: 'Overview' },
  { key: 'personal', label: 'Personal Information' },
  { key: 'educational', label: 'Educational Information' },
  { key: 'professional', label: 'Professional Information' },
  { key: 'security', label: 'Account & Security' },
  { key: 'internship', label: 'Internship Information' },
  { key: 'offers', label: 'Offer Letters' },
  { key: 'onboarding', label: 'Onboarding Progress' },
  { key: 'documents', label: 'Documents' },
  { key: 'agreements', label: 'Agreements' },
  { key: 'activity', label: 'Activity Timeline' },
];

type AdminInfoValues = z.infer<typeof adminCandidateUpdateSchema>;

export function CandidateDetailPage() {
  const { uid = '' } = useParams();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = React.useState<TabKey>('overview');
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [resetModalOpen, setResetModalOpen] = React.useState(false);
  const [newTempPass, setNewTempPass] = React.useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['admin-candidate-detail', uid],
    queryFn: async () => {
      const res = await apiRequest<{ user: UserRecord; candidate: CandidateRecord }>(
        `/admin/candidates/${uid}`
      );
      return res.data;
    },
    enabled: Boolean(uid),
  });

  const { data: activityLogs } = useQuery({
    queryKey: ['admin-candidate-activity', uid],
    queryFn: async () =>
      (await apiRequest<AuditLogRecord[]>(`/admin/candidates/${uid}/activity`)).data,
    enabled: Boolean(uid) && activeTab === 'activity',
  });

  const { data: departments } = useQuery({
    queryKey: ['admin-departments'],
    queryFn: async () => (await apiRequest<DepartmentRecord[]>('/admin/departments')).data,
  });

  const { data: batches } = useQuery({
    queryKey: ['admin-batches'],
    queryFn: async () => (await apiRequest<BatchRecord[]>('/admin/batches')).data,
  });

  const {
    register,
    handleSubmit,
    reset: resetForm,
    formState: { isSubmitting: savingAdminInfo },
  } = useForm<AdminInfoValues>({
    resolver: zodResolver(adminCandidateUpdateSchema),
  });

  React.useEffect(() => {
    if (data?.candidate) {
      const a = data.candidate.administrativeInformation || {};
      resetForm({
        designation: a.designation || '',
        departmentId: data.candidate.departmentId || '',
        batchId: data.candidate.batchId || '',
        reportingManager: a.reportingManager || '',
        internshipType: a.internshipType || '',
        internshipMode: a.internshipMode || '',
        internshipStartDate: a.internshipStartDate || '',
        internshipEndDate: a.internshipEndDate || '',
        internshipDuration: a.internshipDuration || '',
        stipendType: a.stipendType || '',
        stipendAmount: a.stipendAmount ?? null,
        internalNotes: a.internalNotes || '',
      });
    }
  }, [data, resetForm]);

  const onSaveAdminInfo = async (values: AdminInfoValues) => {
    setFeedback(null);
    setErrorMsg(null);
    try {
      await apiRequest(`/admin/candidates/${uid}`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...values,
          departmentId: values.departmentId || null,
          batchId: values.batchId || null,
          stipendAmount: values.stipendAmount ? Number(values.stipendAmount) : null,
        }),
      });
      setFeedback('Administrative internship information saved.');
      await queryClient.invalidateQueries({ queryKey: ['admin-candidate-detail', uid] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save changes');
    }
  };

  const runAction = async (path: string, successText: string, body?: unknown) => {
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ message?: string; passwordResetLink?: string }>(path, {
        method: 'POST',
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      setFeedback(res.data?.message || successText);
      await queryClient.invalidateQueries({ queryKey: ['admin-candidate-detail', uid] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Action failed');
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!data) {
    return (
      <EmptyState
        title="Candidate not found"
        description="The requested candidate record could not be located."
      />
    );
  }

  const { user, candidate } = data;
  const displayName = formatCandidateDisplayName(candidate);
  const p = candidate.personalInformation || {};
  const a = candidate.addressInformation || {};
  const e = candidate.educationalInformation || {};
  const pr = candidate.professionalInformation || {};
  const adm = candidate.administrativeInformation || {};

  return (
    <div className="space-y-6">
      <PageHeader
        title={displayName}
        description={`${candidate.candidateId} · ${user.email}`}
        breadcrumbs={[
          { label: 'Dashboard', to: '/admin/dashboard' },
          { label: 'Candidates', to: '/admin/candidates' },
          { label: candidate.candidateId },
        ]}
        actions={
          <>
            {user.accountStatus === 'ACTIVE' ? (
              <Button
                size="sm"
                variant="danger"
                onClick={() =>
                  void runAction(
                    `/admin/candidates/${uid}/deactivate`,
                    'Candidate account deactivated and sessions revoked.'
                  )
                }
              >
                <Ban className="h-3.5 w-3.5" />
                Deactivate
              </Button>
            ) : (
              <Button
                size="sm"
                variant="primary"
                onClick={() =>
                  void runAction(
                    `/admin/candidates/${uid}/activate`,
                    'Candidate account activated.'
                  )
                }
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Activate
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setNewTempPass(generateCryptographicPassword(14));
                setResetModalOpen(true);
              }}
            >
              <KeyRound className="h-3.5 w-3.5" />
              Reset Password
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                void runAction(
                  `/admin/candidates/${uid}/send-invitation`,
                  'Invitation record created.'
                )
              }
            >
              <Mail className="h-3.5 w-3.5" />
              Send Invitation
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                void runAction(
                  `/admin/candidates/${uid}/revoke-sessions`,
                  'All active sessions revoked.'
                )
              }
            >
              <ShieldOff className="h-3.5 w-3.5" />
              Revoke Sessions
            </Button>
          </>
        }
      />

      {feedback && (
        <div className="rounded border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-[#16A34A]">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="rounded border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-[#DC2626]">
          {errorMsg}
        </div>
      )}

      {/* Header Summary Strip */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="flex items-center gap-4">
            {p.profilePhotoUrl ? (
              <img
                src={p.profilePhotoUrl}
                alt={displayName}
                className="h-14 w-14 rounded-full border border-[#E2E8F0] object-cover"
              />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#10243B] text-base font-semibold text-white">
                {displayName === 'Profile Not Completed'
                  ? 'NP'
                  : displayName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-[#0F172A]">{displayName}</h2>
                <StatusBadge status={user.accountStatus} />
                <StatusBadge status={candidate.onboardingStatus} />
              </div>
              <p className="mt-1 text-xs text-[#64748B]">
                Department: <strong className="text-[#0F172A]">{adm.departmentName || 'Unassigned'}</strong>{' '}
                · Batch: <strong className="text-[#0F172A]">{adm.batchName || 'Unassigned'}</strong>
              </p>
            </div>
          </div>

          <div className="w-full sm:w-52">
            <div className="mb-1 flex justify-between text-xs">
              <span className="text-[#64748B]">Profile Completion</span>
              <span className="font-semibold text-[#0F172A]">
                {candidate.profileCompletionPercentage}%
              </span>
            </div>
            <ProgressBar value={candidate.profileCompletionPercentage} />
          </div>
        </CardContent>
      </Card>

      {/* Tabs */}
      <div className="flex gap-1 overflow-x-auto border-b border-[#E2E8F0]">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setActiveTab(t.key)}
            className={cn(
              'whitespace-nowrap border-b-2 px-3.5 py-2.5 text-xs font-medium transition-colors',
              activeTab === t.key
                ? 'border-[#2563EB] text-[#2563EB]'
                : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {activeTab === 'overview' && (
        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Account Summary</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              <InfoRow label="Candidate ID" value={candidate.candidateId} mono />
              <InfoRow label="Firebase UID" value={user.uid} mono />
              <InfoRow label="Registered Email" value={user.email} />
              <InfoRow label="Account Status" value={user.accountStatus} />
              <InfoRow label="Email Verified" value={user.emailVerified ? 'Verified' : 'Pending'} />
              <InfoRow label="Temporary Password" value={user.mustChangePassword ? 'Change Pending' : 'Updated'} />
              <InfoRow label="Profile Status" value={candidate.profileStatus} />
              <InfoRow label="Onboarding Status" value={candidate.onboardingStatus} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Timeline Milestones</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              <InfoRow label="Created Date" value={formatDateTime(user.createdAt)} />
              <InfoRow label="Created By" value={user.createdBy} mono />
              <InfoRow label="First Login Date" value={formatDateTime(user.firstLoginAt)} />
              <InfoRow label="Last Login Date" value={formatDateTime(user.lastLoginAt)} />
              <InfoRow label="Password Changed" value={formatDateTime(user.passwordChangedAt)} />
              <InfoRow label="Profile Submitted" value={formatDateTime(candidate.submittedAt)} />
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === 'personal' && (
        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Personal Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              <InfoRow label="Full Legal Name" value={p.fullLegalName} />
              <InfoRow label="First / Middle / Last" value={[p.firstName, p.middleName, p.lastName].filter(Boolean).join(' ')} />
              <InfoRow label="Date of Birth" value={formatDate(p.dateOfBirth)} />
              <InfoRow label="Gender" value={p.gender} />
              <InfoRow label="Mobile Number" value={p.mobileNumber} />
              <InfoRow label="Alternate Mobile" value={p.alternateMobileNumber} />
              <InfoRow label="Registered Email" value={p.registeredEmail || user.email} />
              <InfoRow label="Alternate Email" value={p.alternateEmail} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Address &amp; Emergency Contact</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              <InfoRow label="Address Line 1" value={a.addressLine1} />
              <InfoRow label="Address Line 2" value={a.addressLine2} />
              <InfoRow label="City / District" value={[a.city, a.district].filter(Boolean).join(', ')} />
              <InfoRow label="State / Country" value={[a.state, a.country].filter(Boolean).join(', ')} />
              <InfoRow label="PIN Code" value={a.pinCode} />
              <div className="my-2 border-t border-[#E2E8F0] pt-2">
                <p className="mb-1.5 font-semibold text-[#0F172A]">Emergency Contact</p>
                <InfoRow label="Contact Name" value={candidate.emergencyContact?.contactPersonName} />
                <InfoRow label="Relationship" value={candidate.emergencyContact?.relationship} />
                <InfoRow label="Contact Number" value={candidate.emergencyContact?.contactNumber} />
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === 'educational' && (
        <Card>
          <CardHeader>
            <CardTitle>Educational Information</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 text-xs sm:grid-cols-2">
            <InfoRow label="College / University" value={e.collegeName} />
            <InfoRow label="Degree / Qualification" value={e.degree} />
            <InfoRow label="Branch / Specialization" value={e.branch} />
            <InfoRow label="Current Academic Year" value={e.currentAcademicYear} />
            <InfoRow label="Semester" value={e.semester} />
            <InfoRow label="Admission Year" value={e.admissionYear ? String(e.admissionYear) : ''} />
            <InfoRow label="Expected Graduation" value={e.expectedGraduationYear ? String(e.expectedGraduationYear) : ''} />
            <InfoRow label="Enrollment Number" value={e.enrollmentNumber} />
            <InfoRow label="College Email" value={e.collegeEmail} />
            <InfoRow label="CGPA / Percentage" value={e.cgpaOrPercentage} />
          </CardContent>
        </Card>
      )}

      {activeTab === 'professional' && (
        <Card>
          <CardHeader>
            <CardTitle>Professional Information</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div>
              <p className="font-medium text-[#64748B]">Technical Skills</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {pr.technicalSkills && pr.technicalSkills.length > 0 ? (
                  pr.technicalSkills.map((s) => <Badge key={s} variant="info">{s}</Badge>)
                ) : (
                  <span className="text-[#64748B]">—</span>
                )}
              </div>
            </div>
            <div>
              <p className="font-medium text-[#64748B]">Non-Technical Skills</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {pr.nonTechnicalSkills && pr.nonTechnicalSkills.length > 0 ? (
                  pr.nonTechnicalSkills.map((s) => <Badge key={s}>{s}</Badge>)
                ) : (
                  <span className="text-[#64748B]">—</span>
                )}
              </div>
            </div>
            <InfoRow label="Career Interests" value={(pr.careerInterests || []).join(', ')} />
            <InfoRow label="Previous Experience" value={pr.previousInternshipExperience} />
            <InfoRow label="LinkedIn URL" value={pr.linkedInUrl} />
            <InfoRow label="GitHub URL" value={pr.githubUrl} />
            <InfoRow label="Portfolio URL" value={pr.portfolioUrl} />
            <InfoRow label="Professional Intro" value={pr.professionalIntro} />
          </CardContent>
        </Card>
      )}

      {activeTab === 'security' && (
        <Card>
          <CardHeader>
            <CardTitle>Account &amp; Security Status</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <InfoRow label="Account Status" value={user.accountStatus} />
            <InfoRow label="Account Setup Status" value={user.accountSetupStatus} />
            <InfoRow label="Email Verified" value={user.emailVerified ? 'Yes' : 'No'} />
            <InfoRow label="First Login Completed" value={user.firstLoginCompleted ? 'Yes' : 'No'} />
            <InfoRow label="Password Change Required" value={user.mustChangePassword ? 'Yes' : 'No'} />
            <InfoRow label="Last Password Change" value={formatDateTime(user.passwordChangedAt)} />
            <InfoRow label="Last Login" value={formatDateTime(user.lastLoginAt)} />
          </CardContent>
        </Card>
      )}

      {activeTab === 'internship' && (
        <Card>
          <CardHeader>
            <CardTitle>Administrative Internship Information</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit(onSaveAdminInfo)} className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">Designation</label>
                <Input placeholder="e.g. Software Engineering Intern" {...register('designation')} />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">Department</label>
                <Select {...register('departmentId')}>
                  <option value="">Unassigned</option>
                  {departments?.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">Batch</label>
                <Select {...register('batchId')}>
                  <option value="">Unassigned</option>
                  {batches?.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">Reporting Manager</label>
                <Input placeholder="Manager Name" {...register('reportingManager')} />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">Internship Type</label>
                <Select {...register('internshipType')}>
                  <option value="">Select Type</option>
                  {INTERNSHIP_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t.replace(/_/g, ' ')}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">Internship Mode</label>
                <Select {...register('internshipMode')}>
                  <option value="">Select Mode</option>
                  {INTERNSHIP_MODES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">Start Date</label>
                <Input type="date" {...register('internshipStartDate')} />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">End Date</label>
                <Input type="date" {...register('internshipEndDate')} />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">Duration</label>
                <Input placeholder="e.g. 6 Months" {...register('internshipDuration')} />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">Stipend Type</label>
                <Select {...register('stipendType')}>
                  <option value="">Select Stipend Type</option>
                  {STIPEND_TYPES.map((s) => (
                    <option key={s} value={s}>
                      {s.replace(/_/g, ' ')}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">Stipend Amount (INR)</label>
                <Input type="number" placeholder="0" {...register('stipendAmount', { valueAsNumber: true })} />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                  Internal Administrative Notes (Confidential — Never visible to student)
                </label>
                <Textarea
                  placeholder="Internal HR remarks, interview notes, or assignment context..."
                  {...register('internalNotes')}
                />
              </div>

              <div className="sm:col-span-2">
                <Button type="submit" variant="secondary" loading={savingAdminInfo}>
                  Save Administrative Information
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {(activeTab === 'onboarding' ||
        activeTab === 'documents' ||
        activeTab === 'agreements' ||
        activeTab === 'offers') && <CandidateOnboardingTabs uid={uid} tab={activeTab} />}

      {activeTab === 'activity' && (
        <Card>
          <CardHeader>
            <CardTitle>Audit &amp; Activity Timeline</CardTitle>
          </CardHeader>
          <CardContent>
            {!activityLogs || activityLogs.length === 0 ? (
              <EmptyState
                icon={<Activity className="h-6 w-6" />}
                title="No activity logs yet"
                description="Audit events for this candidate will appear here."
              />
            ) : (
              <div className="divide-y divide-[#E2E8F0]">
                {activityLogs.map((log) => (
                  <div key={log.id} className="flex items-start justify-between py-3 text-xs">
                    <div>
                      <p className="font-medium text-[#0F172A]">{log.action}</p>
                      <p className="mt-0.5 text-[#64748B]">
                        {log.eventType} · Actor: {log.actorRole} ({log.actorUid})
                      </p>
                    </div>
                    <div className="text-right">
                      <StatusBadge status={log.result} />
                      <p className="mt-1 text-[11px] text-[#64748B]">
                        {formatDateTime(log.timestamp)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Reset Password Dialog */}
      <Dialog
        open={resetModalOpen}
        onClose={() => setResetModalOpen(false)}
        title="Reset Candidate Password"
        description="Set a new temporary password for this candidate. Existing sessions will be revoked."
      >
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#0F172A]">
              New Temporary Password
            </label>
            <Input
              value={newTempPass}
              onChange={(e) => setNewTempPass(e.target.value)}
              className="font-mono"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setResetModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                void runAction(
                  `/admin/candidates/${uid}/reset-password`,
                  'Temporary password updated.',
                  { newTemporaryPassword: newTempPass, requirePasswordChange: true }
                );
                setResetModalOpen(false);
              }}
            >
              Update Temporary Password
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}

function InfoRow({
  label,
  value,
  mono,
}: {
  label: string;
  value?: string | null;
  mono?: boolean;
}) {
  return (
    <div className="flex flex-col justify-between gap-1 border-b border-slate-100 pb-2 sm:flex-row">
      <span className="text-[#64748B]">{label}</span>
      <span className={cn('font-medium text-[#0F172A]', mono && 'font-mono text-[11px]')}>
        {value || '—'}
      </span>
    </div>
  );
}
