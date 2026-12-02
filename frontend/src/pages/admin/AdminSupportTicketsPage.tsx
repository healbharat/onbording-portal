import * as React from 'react';
import {
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  type SupportTicketMessage,
  type SupportTicketRecord,
} from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, LifeBuoy, Send } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Textarea } from '@/components/ui/Textarea';
import { apiRequest, fetchAuthorizedBlob } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';

export function AdminSupportTicketsPage() {
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [replyBody, setReplyBody] = React.useState('');
  const [isInternal, setIsInternal] = React.useState(false);

  const { data: tickets, isLoading } = useQuery({
    queryKey: ['admin-support-tickets'],
    queryFn: async () => (await apiRequest<SupportTicketRecord[]>('/admin/support-tickets')).data,
  });

  const { data: detail } = useQuery({
    queryKey: ['admin-support-ticket', selectedId],
    queryFn: async () =>
      (
        await apiRequest<{ ticket: SupportTicketRecord; messages: SupportTicketMessage[] }>(
          `/admin/support-tickets/${selectedId}`
        )
      ).data,
    enabled: Boolean(selectedId),
  });

  const sendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !replyBody.trim()) return;
    await apiRequest(`/admin/support-tickets/${selectedId}/reply`, {
      method: 'POST',
      body: JSON.stringify({ body: replyBody, isInternalNote: isInternal }),
    });
    setReplyBody('');
    setIsInternal(false);
    await queryClient.invalidateQueries({ queryKey: ['admin-support-ticket', selectedId] });
    await queryClient.invalidateQueries({ queryKey: ['admin-support-tickets'] });
  };

  const updateMeta = async (updates: { status?: string; priority?: string }) => {
    if (!selectedId) return;
    await apiRequest(`/admin/support-tickets/${selectedId}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
    await queryClient.invalidateQueries({ queryKey: ['admin-support-ticket', selectedId] });
    await queryClient.invalidateQueries({ queryKey: ['admin-support-tickets'] });
  };

  const openAttachment = async (id: string) => {
    const { url } = await fetchAuthorizedBlob(`/admin/support-tickets/${id}/attachment`);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Support Tickets"
        description="Manage candidate inquiries, track SLAs, and record internal HR notes."
        breadcrumbs={[
          { label: 'Dashboard', to: '/admin/dashboard' },
          { label: 'Support Tickets' },
        ]}
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Ticket Queue</CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-[#E2E8F0] p-0">
            {isLoading ? (
              <div className="p-4">
                <Skeleton className="h-24 w-full" />
              </div>
            ) : !tickets || tickets.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<LifeBuoy className="h-6 w-6" />}
                  title="No support tickets"
                  description="Candidate support requests will appear here."
                />
              </div>
            ) : (
              tickets.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedId(t.id)}
                  className={`flex w-full items-center justify-between px-4 py-3 text-left text-xs hover:bg-slate-50 ${
                    selectedId === t.id ? 'bg-blue-50/70' : ''
                  }`}
                >
                  <div>
                    <p className="font-semibold text-[#0F172A]">{t.subject}</p>
                    <p className="font-mono text-[11px] text-[#64748B]">
                      {t.ticketNumber} · {t.category.replace(/_/g, ' ')}
                    </p>
                  </div>
                  <StatusBadge status={t.status} />
                </button>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Ticket Conversation</CardTitle>
          </CardHeader>
          <CardContent>
            {!detail ? (
              <EmptyState
                title="Select a ticket"
                description="Choose a support ticket from the queue to view messages and respond."
              />
            ) : (
              <div className="space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                  <div>
                    <p className="font-semibold text-[#0F172A]">
                      {detail.ticket.ticketNumber} — {detail.ticket.subject}
                    </p>
                    <p className="mt-1 text-[#64748B]">{detail.ticket.description}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Select
                      value={detail.ticket.status}
                      onChange={(e) => void updateMeta({ status: e.target.value })}
                      className="w-36"
                    >
                      {TICKET_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </Select>
                    <Select
                      value={detail.ticket.priority}
                      onChange={(e) => void updateMeta({ priority: e.target.value })}
                      className="w-28"
                    >
                      {TICKET_PRIORITIES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>

                {detail.ticket.attachmentStoragePath && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void openAttachment(detail.ticket.id)}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Attachment: {detail.ticket.attachmentFileName}
                  </Button>
                )}

                <div className="max-h-64 space-y-2 overflow-y-auto rounded border border-[#E2E8F0] p-3">
                  {detail.messages.length === 0 ? (
                    <p className="text-center text-[#64748B]">No replies yet.</p>
                  ) : (
                    detail.messages.map((m) => (
                      <div
                        key={m.id}
                        className={`rounded p-2.5 ${
                          m.isInternalNote
                            ? 'border border-amber-200 bg-amber-50'
                            : m.senderRole === 'ADMIN'
                            ? 'bg-blue-50'
                            : 'bg-slate-100'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">
                            {m.senderRole}{' '}
                            {m.isInternalNote && <Badge variant="warning">Internal Note</Badge>}
                          </span>
                          <span className="text-[10px] text-[#64748B]">
                            {formatDateTime(m.createdAt)}
                          </span>
                        </div>
                        <p className="mt-1 whitespace-pre-wrap">{m.body}</p>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={(e) => void sendReply(e)} className="space-y-2">
                  <Textarea
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    placeholder="Write a reply or internal HR note..."
                    required
                  />
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={isInternal}
                        onChange={(e) => setIsInternal(e.target.checked)}
                      />
                      <span>Internal administrative note (hidden from student)</span>
                    </label>
                    <Button type="submit" size="sm" variant="secondary">
                      <Send className="h-3.5 w-3.5" />
                      Send
                    </Button>
                  </div>
                </form>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
