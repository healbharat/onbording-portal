import * as React from 'react';
import type { AdminRolePermissionConfig, PrivacyRequestRecord } from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, CheckCircle2, Lock, Shield, ShieldAlert } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { apiRequest } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';

export function PrivacyRequestsPage() {
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = React.useState<string | null>(null);

  const { data: requests, isLoading } = useQuery({
    queryKey: ['admin-privacy-requests'],
    queryFn: async () => (await apiRequest<PrivacyRequestRecord[]>('/admin/privacy-requests')).data,
  });

  const processReq = async (
    id: string,
    status: 'UNDER_REVIEW' | 'LEGAL_HOLD' | 'COMPLETED' | 'REJECTED',
    confirmDeletion = false
  ) => {
    await apiRequest(`/admin/privacy-requests/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        status,
        legalHold: status === 'LEGAL_HOLD',
        confirmDeletion,
      }),
    });
    setFeedback(`Privacy request updated to ${status}.`);
    await queryClient.invalidateQueries({ queryKey: ['admin-privacy-requests'] });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Privacy & Data Requests"
        description="Review candidate data access, correction, deletion, and account closure requests with legal-hold protection."
        breadcrumbs={[
          { label: 'Dashboard', to: '/admin/dashboard' },
          { label: 'Privacy Requests' },
        ]}
      />

      {feedback && (
        <div className="rounded border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-[#16A34A]">
          {feedback}
        </div>
      )}

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <Skeleton className="h-48 w-full" />
          ) : !requests || requests.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Lock className="h-6 w-6" />}
                title="No privacy requests"
                description="Candidate privacy and data deletion requests will appear here."
              />
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {requests.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-col justify-between gap-3 px-5 py-4 text-xs sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge variant="navy">{r.requestType.replace(/_/g, ' ')}</Badge>
                      <span className="font-mono font-semibold">{r.candidateId}</span>
                      <StatusBadge status={r.status} />
                      {r.legalHold && <Badge variant="error">Legal Hold</Badge>}
                    </div>
                    <p className="mt-1 text-[#0F172A]">{r.details}</p>
                    <p className="mt-0.5 text-[11px] text-[#64748B]">
                      Submitted {formatDateTime(r.createdAt)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void processReq(r.id, 'LEGAL_HOLD')}
                    >
                      Place Legal Hold
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => {
                        if (window.confirm('Confirm permanent anonymization/deletion of eligible candidate data?')) {
                          void processReq(r.id, 'COMPLETED', true);
                        }
                      }}
                    >
                      Approve &amp; Execute
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function RolesPermissionsPage() {
  const { data: roles, isLoading } = useQuery({
    queryKey: ['admin-roles-permissions'],
    queryFn: async () =>
      (await apiRequest<AdminRolePermissionConfig[]>('/admin/roles-permissions')).data,
  });

  if (isLoading) return <Skeleton className="h-64 w-full" />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Roles & Permissions"
        description="Internal administrative permission matrix (primary Firebase Auth roles remain ADMIN and STUDENT)."
        breadcrumbs={[
          { label: 'Dashboard', to: '/admin/dashboard' },
          { label: 'Roles & Permissions' },
        ]}
      />
      <div className="grid gap-4 md:grid-cols-2">
        {roles?.map((r) => (
          <Card key={r.id}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-[#2563EB]" />
                {r.displayName}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <p className="text-[#64748B]">{r.description}</p>
              <div className="flex flex-wrap gap-1.5">
                {r.permissions.map((p) => (
                  <Badge key={p} variant="info">
                    {p}
                  </Badge>
                ))}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function SystemHealthPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['admin-system-health'],
    queryFn: async () =>
      (
        await apiRequest<{
          status: string;
          environment: string;
          timestamp: string;
          services: Record<string, string>;
          queues: Record<string, number>;
        }>('/admin/system-health')
      ).data,
  });

  if (isLoading) return <Skeleton className="h-64 w-full" />;
  if (!data) return null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="System Health & Monitoring"
        description="Live backend connectivity, service configuration, and background job queue status."
        breadcrumbs={[
          { label: 'Dashboard', to: '/admin/dashboard' },
          { label: 'System Health' },
        ]}
      />

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#16A34A]" />
              Service Connectivity ({data.status})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {Object.entries(data.services).map(([k, v]) => (
              <div key={k} className="flex justify-between border-b border-slate-100 pb-2">
                <span className="text-[#64748B]">{k}</span>
                <StatusBadge status={v} />
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Background Queues</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {Object.entries(data.queues).map(([k, v]) => (
              <div key={k} className="flex justify-between border-b border-slate-100 pb-2">
                <span className="text-[#64748B]">{k}</span>
                <span className="font-semibold text-[#0F172A]">{v}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function ProductionReadinessPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['admin-readiness'],
    queryFn: async () =>
      (
        await apiRequest<{
          checks: Array<{ key: string; label: string; status: string }>;
          generatedAt: string;
        }>('/admin/readiness')
      ).data,
  });

  if (isLoading) return <Skeleton className="h-64 w-full" />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Production Readiness Checklist"
        description="Honest runtime inspection of required Firebase, security, policy, and operational integrations."
        breadcrumbs={[
          { label: 'Dashboard', to: '/admin/dashboard' },
          { label: 'Production Readiness' },
        ]}
      />

      <Card>
        <CardContent className="divide-y divide-[#E2E8F0] p-0">
          {data?.checks.map((c) => (
            <div key={c.key} className="flex items-center justify-between px-5 py-3.5 text-xs">
              <div className="flex items-center gap-2.5">
                {c.status === 'VERIFIED' ? (
                  <CheckCircle2 className="h-4 w-4 text-[#16A34A]" />
                ) : (
                  <ShieldAlert className="h-4 w-4 text-[#D97706]" />
                )}
                <span className="font-medium text-[#0F172A]">{c.label}</span>
              </div>
              <StatusBadge status={c.status} />
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
