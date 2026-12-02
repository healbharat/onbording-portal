import * as React from 'react';
import {
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  type SupportTicketMessage,
  type SupportTicketRecord,
} from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LifeBuoy, Plus, Send } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Textarea } from '@/components/ui/Textarea';
import { apiRequest } from '@/lib/api';
import { auth } from '@/lib/firebase';
import { formatDateTime } from '@/lib/utils';

export function StudentSupportPage() {
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = React.useState(false);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [replyBody, setReplyBody] = React.useState('');

  const [subject, setSubject] = React.useState('');
  const [category, setCategory] = React.useState<string>('GENERAL_HR_QUERY');
  const [priority, setPriority] = React.useState<string>('MEDIUM');
  const [description, setDescription] = React.useState('');
  const [attachment, setAttachment] = React.useState<File | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const { data: tickets, isLoading } = useQuery({
    queryKey: ['student-support-tickets'],
    queryFn: async () => (await apiRequest<SupportTicketRecord[]>('/student/support')).data,
  });

  const { data: detail } = useQuery({
    queryKey: ['student-support-ticket', selectedId],
    queryFn: async () =>
      (
        await apiRequest<{ ticket: SupportTicketRecord; messages: SupportTicketMessage[] }>(
          `/student/support/${selectedId}`
        )
      ).data,
    enabled: Boolean(selectedId),
  });

  const createTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      const fd = new FormData();
      fd.append('subject', subject);
      fd.append('category', category);
      fd.append('priority', priority);
      fd.append('description', description);
      if (attachment) fd.append('attachment', attachment);

      const baseUrl = import.meta.env.VITE_API_BASE_URL || '/api/v1';
      const resp = await fetch(`${baseUrl}/student/support`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: fd,
      });
      const json = await resp.json();
      if (!resp.ok || !json.success) throw new Error(json.error?.message || 'Failed to create ticket');

      setCreateOpen(false);
      setSubject('');
      setDescription('');
      setAttachment(null);
      await queryClient.invalidateQueries({ queryKey: ['student-support-tickets'] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create ticket');
    }
  };

  const sendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !replyBody.trim()) return;
    await apiRequest(`/student/support/${selectedId}/reply`, {
      method: 'POST',
      body: JSON.stringify({ body: replyBody }),
    });
    setReplyBody('');
    await queryClient.invalidateQueries({ queryKey: ['student-support-ticket', selectedId] });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Help & Support"
        description="Raise support tickets for onboarding, documents, technical issues, or HR queries."
        actions={
          <Button variant="secondary" size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            New Support Ticket
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>My Tickets</CardTitle>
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
                  title="No tickets raised"
                  description="Click New Support Ticket to contact HR or technical support."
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
                    <p className="font-mono text-[11px] text-[#64748B]">{t.ticketNumber}</p>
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
                description="Select one of your tickets to view replies and post updates."
              />
            ) : (
              <div className="space-y-4 text-xs">
                <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#0F172A]">
                      {detail.ticket.ticketNumber} — {detail.ticket.subject}
                    </span>
                    <StatusBadge status={detail.ticket.status} />
                  </div>
                  <p className="mt-1 text-[#64748B]">{detail.ticket.description}</p>
                </div>

                <div className="max-h-64 space-y-2 overflow-y-auto rounded border border-[#E2E8F0] p-3">
                  {detail.messages.length === 0 ? (
                    <p className="text-center text-[#64748B]">No replies yet.</p>
                  ) : (
                    detail.messages.map((m) => (
                      <div
                        key={m.id}
                        className={`rounded p-2.5 ${
                          m.senderRole === 'ADMIN' ? 'bg-blue-50' : 'bg-slate-100'
                        }`}
                      >
                        <div className="flex justify-between font-semibold">
                          <span>{m.senderRole}</span>
                          <span className="text-[10px] font-normal text-[#64748B]">
                            {formatDateTime(m.createdAt)}
                          </span>
                        </div>
                        <p className="mt-1 whitespace-pre-wrap">{m.body}</p>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={(e) => void sendReply(e)} className="flex gap-2">
                  <Input
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    placeholder="Write a reply..."
                    required
                  />
                  <Button type="submit" size="sm" variant="secondary">
                    <Send className="h-3.5 w-3.5" />
                    Reply
                  </Button>
                </form>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={createOpen} onClose={() => setCreateOpen(false)} title="New Support Ticket">
        <form onSubmit={(e) => void createTicket(e)} className="space-y-3 text-xs">
          {errorMsg && (
            <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-[#DC2626]">
              {errorMsg}
            </div>
          )}
          <div>
            <label className="mb-1 block font-medium">Subject *</label>
            <Input value={subject} onChange={(e) => setSubject(e.target.value)} required />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium">Category *</label>
              <Select value={category} onChange={(e) => setCategory(e.target.value)}>
                {TICKET_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c.replace(/_/g, ' ')}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="mb-1 block font-medium">Priority</label>
              <Select value={priority} onChange={(e) => setPriority(e.target.value)}>
                {TICKET_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div>
            <label className="mb-1 block font-medium">Description *</label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">Attachment (Optional PDF/JPG/PNG)</label>
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png"
              onChange={(e) => setAttachment(e.target.files?.[0] || null)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="secondary">
              Submit Ticket
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
