import type { AuditLogRecord } from '@workdesk/shared';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  Building2,
  CheckCircle2,
  Clock,
  Layers,
  ShieldAlert,
  UserCheck,
  UserPlus,
  Users,
  UserX,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { apiRequest } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';

interface AdminDashboardData {
  stats: {
    totalCandidates: number;
    activeCandidates: number;
    disabledCandidates: number;
    accountsCreatedToday: number;
    candidatesYetToLogin: number;
    emailVerificationPending: number;
    passwordChangePending: number;
    profileIncomplete: number;
    profileCompleted: number;
    awaitingOnboarding: number;
    onboardingCompleted: number;
  };
  registrationTrends: Array<{ date: string; count: number }>;
  departmentDistribution: Array<{ name: string; count: number }>;
  batchDistribution: Array<{ name: string; count: number }>;
  recentRegistrations: Array<{
    uid: string;
    candidateId: string;
    displayName: string;
    email: string;
    profileStatus: string;
    onboardingStatus: string;
    createdAt: string;
  }>;
  recentActivity: AuditLogRecord[];
}

const CHART_COLORS = ['#10243B', '#2563EB', '#16A34A', '#D97706', '#64748B', '#0EA5E9'];

export function AdminDashboardPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: async () => {
      const res = await apiRequest<AdminDashboardData>('/admin/dashboard');
      return res.data;
    },
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-12 w-64" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-[#DC2626]">
        Failed to load dashboard metrics. {error instanceof Error ? error.message : ''}
      </div>
    );
  }

  const { stats } = data;

  const metricCards = [
    { label: 'Total Candidates', value: stats.totalCandidates, icon: Users },
    { label: 'Active Candidates', value: stats.activeCandidates, icon: UserCheck },
    { label: 'Disabled Candidates', value: stats.disabledCandidates, icon: UserX },
    { label: 'Created Today', value: stats.accountsCreatedToday, icon: UserPlus },
    { label: 'Yet to Login', value: stats.candidatesYetToLogin, icon: Clock },
    { label: 'Email Verification Pending', value: stats.emailVerificationPending, icon: ShieldAlert },
    { label: 'Password Change Pending', value: stats.passwordChangePending, icon: ShieldAlert },
    { label: 'Profile Incomplete', value: stats.profileIncomplete, icon: Clock },
    { label: 'Profile Completed', value: stats.profileCompleted, icon: CheckCircle2 },
    { label: 'Awaiting Onboarding', value: stats.awaitingOnboarding, icon: Layers },
    { label: 'Onboarding Completed', value: stats.onboardingCompleted, icon: CheckCircle2 },
  ];

  const statusDistribution = [
    { name: 'Active', value: stats.activeCandidates },
    { name: 'Disabled', value: stats.disabledCandidates },
  ].filter((x) => x.value > 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Administrator Dashboard"
        description="Real-time overview of candidate provisioning, account setup, and onboarding readiness."
        actions={
          <>
            <Link to="/admin/candidates/create">
              <Button variant="secondary" size="sm">
                <UserPlus className="h-4 w-4" />
                Create Candidate
              </Button>
            </Link>
            <Link to="/admin/candidates">
              <Button variant="outline" size="sm">
                View Candidates
              </Button>
            </Link>
            <Link to="/admin/departments">
              <Button variant="outline" size="sm">
                <Building2 className="h-4 w-4" />
                Departments
              </Button>
            </Link>
            <Link to="/admin/batches">
              <Button variant="outline" size="sm">
                <Layers className="h-4 w-4" />
                Batches
              </Button>
            </Link>
          </>
        }
      />

      {/* KPI Grid */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {metricCards.map((m) => {
          const Icon = m.icon;
          return (
            <Card key={m.label}>
              <CardContent className="flex items-center justify-between p-4">
                <div>
                  <p className="text-xs font-medium text-[#64748B]">{m.label}</p>
                  <p className="mt-1 text-2xl font-semibold text-[#0F172A]">{m.value}</p>
                </div>
                <div className="flex h-9 w-9 items-center justify-center rounded-md bg-slate-100 text-[#10243B]">
                  <Icon className="h-4 w-4" />
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Quick Actions Banner */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3.5">
          <span className="text-xs font-semibold text-[#0F172A]">Quick Actions</span>
          <div className="flex flex-wrap gap-2">
            <Link to="/admin/candidates/create">
              <Button size="sm" variant="primary">Create Candidate</Button>
            </Link>
            <Link to="/admin/candidates?profileStatus=DRAFT">
              <Button size="sm" variant="outline">View Pending Profiles</Button>
            </Link>
            <Link to="/admin/departments">
              <Button size="sm" variant="outline">Create Department</Button>
            </Link>
            <Link to="/admin/batches">
              <Button size="sm" variant="outline">Create Batch</Button>
            </Link>
            <Link to="/admin/audit-logs">
              <Button size="sm" variant="outline">View Audit Logs</Button>
            </Link>
          </div>
        </CardContent>
      </Card>

      {/* Charts Row */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Candidate Registration Trends (Last 14 Days)</CardTitle>
          </CardHeader>
          <CardContent>
            {stats.totalCandidates === 0 ? (
              <EmptyState
                title="No registrations yet"
                description="Registration trends will appear here once candidate accounts are created."
              />
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.registrationTrends}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="date" tick={{ fontSize: 10 }} tickFormatter={(v) => v.slice(5)} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#2563EB" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Department &amp; Account Status Distribution</CardTitle>
          </CardHeader>
          <CardContent>
            {data.departmentDistribution.length === 0 && statusDistribution.length === 0 ? (
              <EmptyState
                title="No distribution data"
                description="Assign candidates to departments to view distribution analytics."
              />
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="h-56">
                  <p className="mb-1 text-center text-xs font-medium text-[#64748B]">By Department</p>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={data.departmentDistribution}
                        dataKey="count"
                        nameKey="name"
                        outerRadius={70}
                        label
                      >
                        {data.departmentDistribution.map((_, idx) => (
                          <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="h-56">
                  <p className="mb-1 text-center text-xs font-medium text-[#64748B]">By Account Status</p>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={statusDistribution}
                        dataKey="value"
                        nameKey="name"
                        outerRadius={70}
                        label
                      >
                        <Cell fill="#16A34A" />
                        <Cell fill="#DC2626" />
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Registrations & Activity */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Recent Candidate Registrations</CardTitle>
            <Link to="/admin/candidates" className="text-xs font-medium text-[#2563EB] hover:underline">
              View all
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            {data.recentRegistrations.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  title="No candidates created"
                  description="Create your first candidate account to begin onboarding."
                  action={
                    <Link to="/admin/candidates/create">
                      <Button size="sm" variant="secondary">Create Candidate</Button>
                    </Link>
                  }
                />
              </div>
            ) : (
              <div className="divide-y divide-[#E2E8F0]">
                {data.recentRegistrations.map((c) => (
                  <Link
                    key={c.uid}
                    to={`/admin/candidates/${c.uid}`}
                    className="flex items-center justify-between px-5 py-3 text-xs hover:bg-slate-50"
                  >
                    <div>
                      <p className="font-semibold text-[#0F172A]">{c.displayName}</p>
                      <p className="text-[#64748B]">
                        {c.candidateId} · {c.email}
                      </p>
                    </div>
                    <StatusBadge status={c.profileStatus} />
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Recent Account Activity</CardTitle>
            <Link to="/admin/audit-logs" className="text-xs font-medium text-[#2563EB] hover:underline">
              Audit Logs
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            {data.recentActivity.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon={<Activity className="h-6 w-6" />}
                  title="No activity recorded"
                  description="Audit events will appear here as actions occur."
                />
              </div>
            ) : (
              <div className="divide-y divide-[#E2E8F0]">
                {data.recentActivity.slice(0, 6).map((log) => (
                  <div key={log.id} className="px-5 py-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-[#0F172A]">{log.action}</span>
                      <StatusBadge status={log.result} />
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#64748B]">
                      {log.eventType} · {formatDateTime(log.timestamp)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
