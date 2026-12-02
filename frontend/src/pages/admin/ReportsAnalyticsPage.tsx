import * as React from 'react';
import type { BatchRecord, DepartmentRecord } from '@workdesk/shared';
import { useQuery } from '@tanstack/react-query';
import { Download, Printer } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiRequest, fetchAuthorizedBlob } from '@/lib/api';

interface ReportsPayload {
  candidateReports: {
    totalRegistered: number;
    activeAccounts: number;
    disabledAccounts: number;
    profileCompleted: number;
  };
  onboardingReports: {
    totalAssignments: number;
    completed: number;
    inProgress: number;
    avgCompletionHours: number;
    offerAcceptanceRate: number;
    offerDeclineRate: number;
  };
  documentReports: {
    totalUploaded: number;
    pendingVerification: number;
    verified: number;
    rejected: number;
    reuploadRequired: number;
  };
  agreementReports: {
    assigned: number;
    signed: number;
    pending: number;
  };
  exitReports: {
    totalRequests: number;
    closedClearances: number;
    pendingHandovers: number;
  };
}

export function ReportsAnalyticsPage() {
  const [departmentId, setDepartmentId] = React.useState('');
  const [batchId, setBatchId] = React.useState('');

  const { data: departments } = useQuery({
    queryKey: ['admin-departments'],
    queryFn: async () => (await apiRequest<DepartmentRecord[]>('/admin/departments')).data,
  });

  const { data: batches } = useQuery({
    queryKey: ['admin-batches'],
    queryFn: async () => (await apiRequest<BatchRecord[]>('/admin/batches')).data,
  });

  const { data: report, isLoading } = useQuery({
    queryKey: ['admin-reports', departmentId, batchId],
    queryFn: async () => {
      const p = new URLSearchParams();
      if (departmentId) p.set('departmentId', departmentId);
      if (batchId) p.set('batchId', batchId);
      const q = p.toString() ? `?${p.toString()}` : '';
      return (await apiRequest<ReportsPayload>(`/admin/reports${q}`)).data;
    },
  });

  const downloadCsv = async () => {
    const { url } = await fetchAuthorizedBlob('/admin/reports/export-csv');
    const a = document.createElement('a');
    a.href = url;
    a.download = `workdesk-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  };

  if (isLoading) return <Skeleton className="h-96 w-full" />;
  if (!report) return null;

  const chartData = [
    { name: 'Registered', count: report.candidateReports.totalRegistered },
    { name: 'Profile Done', count: report.candidateReports.profileCompleted },
    { name: 'Onb. Assigned', count: report.onboardingReports.totalAssignments },
    { name: 'Onb. Completed', count: report.onboardingReports.completed },
    { name: 'Docs Verified', count: report.documentReports.verified },
    { name: 'Agreements Signed', count: report.agreementReports.signed },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports & Analytics"
        description="Server-aggregated metrics across candidates, onboarding, document verification, agreements, and exits."
        breadcrumbs={[
          { label: 'Dashboard', to: '/admin/dashboard' },
          { label: 'Reports & Analytics' },
        ]}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5" />
              Print Report
            </Button>
            <Button variant="secondary" size="sm" onClick={() => void downloadCsv()}>
              <Download className="h-3.5 w-3.5" />
              Export Safe CSV
            </Button>
          </>
        }
      />

      <Card>
        <CardContent className="flex flex-wrap gap-3 p-4">
          <Select
            value={departmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
            className="w-52"
          >
            <option value="">All Departments</option>
            {departments?.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
          <Select value={batchId} onChange={(e) => setBatchId(e.target.value)} className="w-52">
            <option value="">All Batches</option>
            {batches?.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Onboarding Funnel Metrics</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#10243B" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <SummaryCard
          title="Candidate Reports"
          items={[
            ['Total Registered', report.candidateReports.totalRegistered],
            ['Active Accounts', report.candidateReports.activeAccounts],
            ['Disabled Accounts', report.candidateReports.disabledAccounts],
            ['Profiles Completed', report.candidateReports.profileCompleted],
          ]}
        />
        <SummaryCard
          title="Onboarding & Offer Reports"
          items={[
            ['Total Assignments', report.onboardingReports.totalAssignments],
            ['Completed Onboarding', report.onboardingReports.completed],
            ['Offer Acceptance Rate', `${report.onboardingReports.offerAcceptanceRate}%`],
            ['Avg. Completion Time', `${report.onboardingReports.avgCompletionHours} hrs`],
          ]}
        />
        <SummaryCard
          title="Documents, Agreements & Exit"
          items={[
            ['Docs Pending Review', report.documentReports.pendingVerification],
            ['Docs Verified', report.documentReports.verified],
            ['Agreements Signed', `${report.agreementReports.signed} / ${report.agreementReports.assigned}`],
            ['Exit Requests / Closed', `${report.exitReports.totalRequests} / ${report.exitReports.closedClearances}`],
          ]}
        />
      </div>
    </div>
  );
}

function SummaryCard({
  title,
  items,
}: {
  title: string;
  items: Array<[string, string | number]>;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-xs">
        {items.map(([k, v]) => (
          <div key={k} className="flex justify-between border-b border-slate-100 pb-1.5">
            <span className="text-[#64748B]">{k}</span>
            <span className="font-semibold text-[#0F172A]">{v}</span>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
