import * as React from 'react';
import { AUDIT_EVENT_TYPES, type AuditLogRecord } from '@workdesk/shared';
import { useQuery } from '@tanstack/react-query';
import { Activity, Search } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { apiRequest } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';

export function AuditLogsPage() {
  const [search, setSearch] = React.useState('');
  const [eventType, setEventType] = React.useState('');
  const [page, setPage] = React.useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-audit-logs', page, eventType, search],
    queryFn: async () => {
      const p = new URLSearchParams();
      p.set('page', String(page));
      p.set('limit', '25');
      if (eventType) p.set('eventType', eventType);
      if (search.trim()) p.set('search', search.trim());
      return apiRequest<AuditLogRecord[]>(`/admin/audit-logs?${p.toString()}`);
    },
  });

  const logs = data?.data || [];
  const meta = data?.meta || { page: 1, totalPages: 1, total: 0 };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit Logs"
        description="Immutable security and administrative event trail across Heal Bharat WorkDesk."
        breadcrumbs={[
          { label: 'Dashboard', to: '/admin/dashboard' },
          { label: 'Audit Logs' },
        ]}
      />

      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative min-w-[240px] flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-[#64748B]" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by action, actor UID, or target UID..."
              className="pl-8"
            />
          </div>
          <Select
            value={eventType}
            onChange={(e) => {
              setEventType(e.target.value);
              setPage(1);
            }}
            className="w-64"
          >
            <option value="">All Event Types</option>
            {AUDIT_EVENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="space-y-3 p-5">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : logs.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Activity className="h-7 w-7" />}
                title="No audit logs found"
                description="No events match your current filters."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3">Event Type</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Actor</th>
                    <th className="px-4 py-3">Target UID</th>
                    <th className="px-4 py-3">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {logs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/60">
                      <td className="whitespace-nowrap px-4 py-2.5 text-[#64748B]">
                        {formatDateTime(log.timestamp)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] font-medium text-[#0F172A]">
                        {log.eventType}
                      </td>
                      <td className="px-4 py-2.5 text-[#0F172A]">{log.action}</td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-[#64748B]">
                        {log.actorRole} ({log.actorUid.slice(0, 8)}…)
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-[#64748B]">
                        {log.targetUid ? `${log.targetUid.slice(0, 10)}…` : '—'}
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusBadge status={log.result} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {meta.totalPages && meta.totalPages > 1 ? (
            <div className="flex items-center justify-between border-t border-[#E2E8F0] px-4 py-3 text-xs text-[#64748B]">
              <span>
                Page {meta.page} of {meta.totalPages} ({meta.total} events)
              </span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page >= meta.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
