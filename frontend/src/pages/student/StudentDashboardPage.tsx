import {
  formatCandidateDisplayName,
  type AuditLogRecord,
  type CandidateRecord,
  type NotificationRecord,
  type UserRecord,
} from '@workdesk/shared';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Bell, Building2, CheckCircle2, Clock, Layers, Settings, User } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { ProgressBar, Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { apiRequest } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/utils';

interface StudentNextStep {
  processCode: string | null;
  title: string;
  description: string;
  dueDate: string | null;
  actionLabel: string | null;
  actionUrl: string | null;
  waitingForAdmin: boolean;
  waitingReason: string | null;
  isCompleted: boolean;
  progressPercentage: number;
}

interface StudentDashboardData {
  user: UserRecord;
  candidate: CandidateRecord;
  notifications: NotificationRecord[];
  recentActivity: AuditLogRecord[];
  nextStep?: StudentNextStep;
  progressPercentage?: number;
}

export function StudentDashboardPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['student-dashboard'],
    queryFn: async () => (await apiRequest<StudentDashboardData>('/student/dashboard')).data,
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-20 w-full" />
        <div className="grid gap-4 sm:grid-cols-3">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      </div>
    );
  }

  if (!data) return null;

  const { user, candidate, notifications, recentActivity } = data;
  const displayName = formatCandidateDisplayName(candidate);
  const adm = candidate.administrativeInformation || {};

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome, ${displayName}`}
        description={`Candidate ID: ${candidate.candidateId} · Manage your profile and track your onboarding progress.`}
        actions={
          <>
            <Link to="/student/profile">
              <Button size="sm" variant="outline">
                <User className="h-3.5 w-3.5" />
                My Profile
              </Button>
            </Link>
            <Link to="/student/settings">
              <Button size="sm" variant="outline">
                <Settings className="h-3.5 w-3.5" />
                Account Settings
              </Button>
            </Link>
          </>
        }
      />

      {/* Primary "Your Next Step" Card */}
      {data.nextStep ? (
        <Card
          className={
            data.nextStep.isCompleted
              ? 'border-emerald-200 bg-emerald-50/50'
              : data.nextStep.waitingForAdmin
              ? 'border-amber-200 bg-amber-50/50'
              : 'border-blue-200 bg-blue-50/40'
          }
        >
          <CardContent className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                {data.nextStep.isCompleted ? (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#16A34A]" />
                ) : (
                  <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#2563EB]" />
                )}
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#2563EB]">
                    Your Next Step · Onboarding Progress {data.nextStep.progressPercentage}%
                  </p>
                  <h2 className="mt-1 text-base font-semibold text-[#0F172A]">
                    {data.nextStep.title}
                  </h2>
                  <p className="mt-1 text-xs text-[#475569]">{data.nextStep.description}</p>
                  {data.nextStep.waitingForAdmin && data.nextStep.waitingReason && (
                    <p className="mt-2 rounded border border-amber-200 bg-white/80 px-3 py-2 text-xs text-amber-900">
                      {data.nextStep.waitingReason}
                    </p>
                  )}
                  {data.nextStep.dueDate && (
                    <p className="mt-1.5 text-[11px] text-[#64748B]">
                      Target Due Date: {formatDate(data.nextStep.dueDate)}
                    </p>
                  )}
                </div>
              </div>

              {data.nextStep.actionUrl && data.nextStep.actionLabel && (
                <Link to={data.nextStep.actionUrl}>
                  <Button size="sm" variant="primary">
                    {data.nextStep.actionLabel}
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
              )}
            </div>
            <ProgressBar value={data.nextStep.progressPercentage} className="mt-4" />
          </CardContent>
        </Card>
      ) : (
        candidate.onboardingStatus === 'AWAITING_ASSIGNMENT' && (
          <Card className="border-emerald-200 bg-emerald-50/50">
            <CardContent className="flex items-start gap-3 p-4">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#16A34A]" />
              <div className="text-xs">
                <p className="font-semibold text-[#0F172A]">Profile Completed</p>
                <p className="mt-1 text-[#0F172A]">
                  Your profile has been successfully completed. Our HR team will assign your onboarding tasks shortly. You will receive a notification when your onboarding process begins.
                </p>
              </div>
            </CardContent>
          </Card>
        )
      )}

      {/* Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-[#64748B]">Account Status</p>
            <div className="mt-2 flex items-center justify-between">
              <StatusBadge status={user.accountStatus} />
              <span className="font-mono text-xs font-semibold text-[#0F172A]">
                {candidate.candidateId}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#64748B]">Profile Completion</span>
              <span className="font-semibold text-[#0F172A]">
                {candidate.profileCompletionPercentage}%
              </span>
            </div>
            <ProgressBar value={candidate.profileCompletionPercentage} className="mt-2.5" />
            <p className="mt-2 text-[11px] text-[#64748B]">Status: {candidate.profileStatus}</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2 text-xs text-[#64748B]">
              <Building2 className="h-3.5 w-3.5" />
              <span>Department &amp; Designation</span>
            </div>
            <p className="mt-1.5 text-sm font-semibold text-[#0F172A]">
              {adm.departmentName || 'Not Assigned Yet'}
            </p>
            <p className="mt-0.5 text-xs text-[#64748B]">{adm.designation || 'Designation pending'}</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2 text-xs text-[#64748B]">
              <Layers className="h-3.5 w-3.5" />
              <span>Batch &amp; Onboarding</span>
            </div>
            <p className="mt-1.5 text-sm font-semibold text-[#0F172A]">
              {adm.batchName || 'Not Assigned Yet'}
            </p>
            <div className="mt-1">
              <StatusBadge status={candidate.onboardingStatus} />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Internship Details & Notifications */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Internship Information</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            <Row label="Department" value={adm.departmentName} />
            <Row label="Batch" value={adm.batchName} />
            <Row label="Designation" value={adm.designation} />
            <Row label="Reporting Manager" value={adm.reportingManager} />
            <Row label="Internship Type" value={adm.internshipType?.replace(/_/g, ' ')} />
            <Row label="Internship Mode" value={adm.internshipMode} />
            <Row label="Start Date" value={formatDate(adm.internshipStartDate)} />
            <Row label="End Date" value={formatDate(adm.internshipEndDate)} />
            <Row label="Duration" value={adm.internshipDuration} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Recent Notifications</CardTitle>
            <Link to="/student/notifications" className="text-xs font-medium text-[#2563EB] hover:underline">
              View all
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            {notifications.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon={<Bell className="h-6 w-6" />}
                  title="No notifications"
                  description="HR updates and onboarding alerts will appear here."
                />
              </div>
            ) : (
              <div className="divide-y divide-[#E2E8F0]">
                {notifications.slice(0, 5).map((n) => (
                  <div key={n.id} className="px-5 py-3 text-xs">
                    <p className="font-semibold text-[#0F172A]">{n.title}</p>
                    <p className="mt-0.5 text-[#64748B]">{n.message}</p>
                    <p className="mt-1 text-[11px] text-slate-400">{formatDateTime(n.createdAt)}</p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Activity */}
      <Card>
        <CardHeader>
          <CardTitle>Recent Account Activity</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {recentActivity.length === 0 ? (
            <div className="p-5 text-xs text-[#64748B]">No recent activity recorded.</div>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {recentActivity.slice(0, 6).map((log) => (
                <div key={log.id} className="flex items-center justify-between px-5 py-3 text-xs">
                  <span className="font-medium text-[#0F172A]">{log.action}</span>
                  <span className="text-[#64748B]">{formatDateTime(log.timestamp)}</span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Row({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="flex justify-between border-b border-slate-100 pb-2">
      <span className="text-[#64748B]">{label}</span>
      <span className="font-medium text-[#0F172A]">{value || 'Pending Assignment'}</span>
    </div>
  );
}
