import * as React from 'react';
import { INTERVIEW_EMAIL_EVENTS, type EmailDeliveryLogRecord } from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Mail, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';

export function InterviewEmailHistoryPage({
  basePath = '/admin/interviews',
}: {
  basePath?: string;
}) {
  const { user } = useAuth();
  const canRetry =
    user?.role === 'ADMIN' || user?.permissions?.includes('interviews.email_resend');
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = React.useState('');
  const [eventFilter, setEventFilter] = React.useState('');
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<string | null>(null);

  const { data: logs, isLoading } = useQuery({
    queryKey: ['admin-interview-email-logs', statusFilter, eventFilter],
    queryFn: async () => {
      const qs = new URLSearchParams();
      if (statusFilter) qs.set('status', statusFilter);
      if (eventFilter) qs.set('eventKey', eventFilter);
      const q = qs.toString() ? `?${qs.toString()}` : '';
      return (await apiRequest<EmailDeliveryLogRecord[]>(`/admin/interviews/email-logs${q}`)).data;
    },
  });

  const handleRetry = async (id: string) => {
    setBusyId(id);
    setFeedback(null);
    try {
      const res = await apiRequest<{ message: string }>(`/admin/interviews/email-logs/${id}/retry`, {
        method: 'POST',
      });
      setFeedback(res.data.message);
      await queryClient.invalidateQueries({ queryKey: ['admin-interview-email-logs'] });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Interview Email History"
        description="Delivery status and retry controls for Interview Invitation, Reschedule, Cancellation, Selection, Rejection, and On-Hold emails."
        breadcrumbs={[
          {
            label: basePath === '/hr/interviews' ? 'Interview Dashboard' : 'Dashboard',
            to: basePath === '/hr/interviews' ? '/hr/dashboard' : '/admin/dashboard',
          },
          { label: 'Email History' },
        ]}
      />

      {feedback && (
        <div className="rounded border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">
          {feedback}
        </div>
      )}

      <Card>
        <CardHeader className="flex flex-col gap-3 border-b border-[#E2E8F0] pb-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle>Interview Email Logs ({logs?.length ?? 0})</CardTitle>
          <div className="flex flex-wrap gap-2">
            <Select
              value={eventFilter}
              onChange={(e) => setEventFilter(e.target.value)}
              className="h-8 w-52 text-xs"
            >
              <option value="">All Interview Events</option>
              {INTERVIEW_EMAIL_EVENTS.map((ev) => (
                <option key={ev} value={ev}>
                  {ev}
                </option>
              ))}
            </Select>
            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-8 w-44 text-xs"
            >
              <option value="">All Statuses</option>
              <option value="QUEUED">Queued</option>
              <option value="PROVIDER_ACCEPTED">Provider Accepted</option>
              <option value="DELIVERED">Delivered</option>
              <option value="FAILED">Failed</option>
            </Select>
          </div>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          {isLoading ? (
            <div className="p-4">
              <Skeleton className="h-32 w-full" />
            </div>
          ) : !logs || logs.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Mail className="h-6 w-6" />}
                title="No interview email logs yet"
                description="Interview invitations and decision emails will appear here."
              />
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] uppercase text-[#64748B]">
                <tr>
                  <th className="px-3 py-2.5">Timestamp</th>
                  <th className="px-3 py-2.5">Interview / Recipient</th>
                  <th className="px-3 py-2.5">Event</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Details</th>
                  <th className="px-3 py-2.5">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-3 py-2.5 whitespace-nowrap text-[#64748B]">
                      {formatDateTime(log.createdAt)}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-[#0F172A]">{log.recipientEmail}</div>
                      <div className="font-mono text-[11px] text-[#64748B]">
                        {log.candidateId || '—'}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px]">{log.eventKey}</td>
                    <td className="px-3 py-2.5">
                      <StatusBadge status={log.status} />
                    </td>
                    <td className="px-3 py-2.5 max-w-xs truncate text-[#64748B]">
                      {log.failureReason || log.providerReference || '—'}
                    </td>
                    <td className="px-3 py-2.5">
                      {canRetry && (log.status === 'FAILED' || log.status === 'QUEUED') && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyId === log.id}
                          onClick={() => void handleRetry(log.id)}
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          Retry
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
