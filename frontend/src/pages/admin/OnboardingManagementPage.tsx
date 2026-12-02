import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Clock, Eye, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { ProgressBar, Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { apiRequest } from '@/lib/api';
import { formatDate } from '@/lib/utils';

interface OnboardingOverviewData {
  stats: {
    totalAssigned: number;
    awaitingAssignment: number;
    notStarted: number;
    inProgress: number;
    offerAcceptancePending: number;
    documentUploadPending: number;
    documentVerificationPending: number;
    agreementSigningPending: number;
    actionRequired: number;
    overdueOnboarding: number;
    finalApprovalPending: number;
    completedOnboarding: number;
    declinedOffers: number;
    withdrawnCandidates: number;
  };
  candidates: Array<{
    uid: string;
    candidateId: string;
    displayName: string;
    departmentName: string;
    batchName: string;
    onboardingStatus: string;
    workflowName: string | null;
    workflowVersion: number | null;
    progressPercentage: number;
    currentProcessCode: string | null;
    dueDate: string | null;
    updatedAt: string;
  }>;
}

export function OnboardingManagementPage() {
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['admin-onboarding'],
    queryFn: async () => (await apiRequest<OnboardingOverviewData>('/admin/onboarding')).data,
  });

  if (isLoading) return <Skeleton className="h-96 w-full" />;
  if (!data) return null;

  const { stats, candidates } = data;
  const filtered = candidates.filter((c) => {
    const matchesSearch =
      !search.trim() ||
      c.candidateId.toLowerCase().includes(search.toLowerCase()) ||
      c.displayName.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = !statusFilter || c.onboardingStatus === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const statItems = [
    { label: 'Total Assigned', value: stats.totalAssigned },
    { label: 'Awaiting Assignment', value: stats.awaitingAssignment },
    { label: 'Not Started', value: stats.notStarted },
    { label: 'In Progress', value: stats.inProgress },
    { label: 'Offer Pending', value: stats.offerAcceptancePending },
    { label: 'Doc Upload Pending', value: stats.documentUploadPending },
    { label: 'Doc Verification Pending', value: stats.documentVerificationPending },
    { label: 'Agreement Signing Pending', value: stats.agreementSigningPending },
    { label: 'Action Required', value: stats.actionRequired },
    { label: 'Overdue', value: stats.overdueOnboarding },
    { label: 'Final Approval Pending', value: stats.finalApprovalPending },
    { label: 'Completed', value: stats.completedOnboarding },
    { label: 'Declined Offers', value: stats.declinedOffers },
    { label: 'Withdrawn', value: stats.withdrawnCandidates },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Onboarding Management"
        description="Monitor candidate DP01–DP10 onboarding progress, pending verifications, and final HR approvals."
        breadcrumbs={[
          { label: 'Dashboard', to: '/admin/dashboard' },
          { label: 'Onboarding Overview' },
        ]}
        actions={
          <Link to="/admin/workflows">
            <Button variant="secondary" size="sm">
              Assign Workflows
            </Button>
          </Link>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {statItems.map((s) => (
          <Card key={s.label}>
            <CardContent className="p-3.5">
              <p className="truncate text-[11px] text-[#64748B]" title={s.label}>
                {s.label}
              </p>
              <p className="mt-1 text-xl font-semibold text-[#0F172A]">{s.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-[#64748B]" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search candidate ID or name..."
              className="pl-8"
            />
          </div>
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-48"
          >
            <option value="">All Onboarding Statuses</option>
            <option value="AWAITING_ASSIGNMENT">Awaiting Assignment</option>
            <option value="NOT_STARTED">Not Started</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="UNDER_REVIEW">Under Review</option>
            <option value="ACTION_REQUIRED">Action Required</option>
            <option value="COMPLETED">Completed</option>
            <option value="DECLINED">Declined</option>
            <option value="WITHDRAWN">Withdrawn</option>
          </Select>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {filtered.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Clock className="h-7 w-7" />}
                title="No candidates in onboarding"
                description="Candidates appear here once they complete their profile and await or begin onboarding."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3">Candidate</th>
                    <th className="px-4 py-3">Dept / Batch</th>
                    <th className="px-4 py-3">Workflow</th>
                    <th className="px-4 py-3">Current Stage</th>
                    <th className="px-4 py-3">Progress</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Due Date</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {filtered.map((c) => (
                    <tr key={c.uid} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#0F172A]">{c.displayName}</p>
                        <p className="font-mono text-[11px] text-[#64748B]">{c.candidateId}</p>
                      </td>
                      <td className="px-4 py-3 text-[#64748B]">
                        {c.departmentName || '—'} / {c.batchName || '—'}
                      </td>
                      <td className="px-4 py-3 text-[#0F172A]">
                        {c.workflowName ? `${c.workflowName} (v${c.workflowVersion})` : 'Unassigned'}
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-[#2563EB]">
                        {c.currentProcessCode || (c.onboardingStatus === 'COMPLETED' ? 'DONE' : '—')}
                      </td>
                      <td className="w-32 px-4 py-3">
                        <div className="flex items-center gap-2">
                          <ProgressBar value={c.progressPercentage} className="h-1.5" />
                          <span>{c.progressPercentage}%</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={c.onboardingStatus} />
                      </td>
                      <td className="px-4 py-3 text-[#64748B]">{formatDate(c.dueDate)}</td>
                      <td className="px-4 py-3 text-right">
                        <Link to={`/admin/candidates/${c.uid}`}>
                          <Button size="sm" variant="outline">
                            {c.currentProcessCode === 'DP10' ? (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5 text-[#16A34A]" />
                                Review DP10
                              </>
                            ) : (
                              <>
                                <Eye className="h-3.5 w-3.5" />
                                Manage
                              </>
                            )}
                          </Button>
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
