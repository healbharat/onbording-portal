import * as React from 'react';
import type { EmailDeliveryLogRecord, EmailTemplateRecord } from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Mail,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Textarea } from '@/components/ui/Textarea';
import { apiRequest } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';

interface EmailConfigStatus {
  configured: boolean;
  provider: string;
  host: string;
  port: number;
  secure: boolean;
  fromEmail: string;
  fromName: string;
  hasUser: boolean;
  hasPass: boolean;
}

interface PaginatedEmailLogs {
  items: EmailDeliveryLogRecord[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

interface NotificationSettingsState {
  id: string;
  enabledEvents: Record<string, boolean>;
  updatedAt: string;
}

export function EmailManagementPage() {
  const queryClient = useQueryClient();
  const [selected, setSelected] = React.useState<EmailTemplateRecord | null>(null);
  const [subject, setSubject] = React.useState('');
  const [htmlBody, setHtmlBody] = React.useState('');
  const [active, setActive] = React.useState(true);
  const [testEmail, setTestEmail] = React.useState('');
  const [feedback, setFeedback] = React.useState<string | null>(null);

  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('');
  const [eventFilter, setEventFilter] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [retryingId, setRetryingId] = React.useState<string | null>(null);
  const [processingOutbox, setProcessingOutbox] = React.useState(false);

  const { data: emailStatus } = useQuery({
    queryKey: ['admin-email-status'],
    queryFn: async () => (await apiRequest<EmailConfigStatus>('/admin/email-status')).data,
  });

  const { data: notifSettings } = useQuery({
    queryKey: ['admin-notification-settings'],
    queryFn: async () =>
      (await apiRequest<NotificationSettingsState>('/admin/notification-settings')).data,
  });

  const toggleEventSetting = async (eventKey: string, nextVal: boolean) => {
    await apiRequest('/admin/notification-settings', {
      method: 'PATCH',
      body: JSON.stringify({ enabledEvents: { [eventKey]: nextVal } }),
    });
    setFeedback(`Updated notification setting for ${eventKey}.`);
    await queryClient.invalidateQueries({ queryKey: ['admin-notification-settings'] });
  };

  const { data: templates, isLoading } = useQuery({
    queryKey: ['admin-email-templates'],
    queryFn: async () => (await apiRequest<EmailTemplateRecord[]>('/admin/email-templates')).data,
  });

  const { data: logsData } = useQuery({
    queryKey: ['admin-email-logs', search, statusFilter, eventFilter, page],
    queryFn: async () => {
      const qs = new URLSearchParams({
        page: String(page),
        limit: '15',
        ...(search ? { search } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(eventFilter ? { eventKey: eventFilter } : {}),
      });
      return (await apiRequest<PaginatedEmailLogs>(`/admin/email-logs?${qs.toString()}`)).data;
    },
  });

  const selectTemplate = (tpl: EmailTemplateRecord) => {
    setSelected(tpl);
    setSubject(tpl.subject);
    setHtmlBody(tpl.htmlBody);
    setActive(tpl.active);
    setFeedback(null);
  };

  const saveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    await apiRequest(`/admin/email-templates/${selected.eventKey}`, {
      method: 'PATCH',
      body: JSON.stringify({ subject, htmlBody, active }),
    });
    setFeedback(`Saved template ${selected.eventKey}.`);
    await queryClient.invalidateQueries({ queryKey: ['admin-email-templates'] });
  };

  const sendTest = async () => {
    if (!selected || !testEmail) return;
    const res = await apiRequest<{ configured: boolean; sent: boolean; message: string }>(
      '/admin/email-templates/test',
      {
        method: 'POST',
        body: JSON.stringify({ recipientEmail: testEmail, eventKey: selected.eventKey }),
      }
    );
    setFeedback(res.data.message);
    await queryClient.invalidateQueries({ queryKey: ['admin-email-logs'] });
  };

  const retryLog = async (logId: string) => {
    setRetryingId(logId);
    try {
      const res = await apiRequest<{ sent: boolean; message: string }>(
        `/admin/email-logs/${logId}/retry`,
        { method: 'POST' }
      );
      setFeedback(res.data.message);
      await queryClient.invalidateQueries({ queryKey: ['admin-email-logs'] });
    } finally {
      setRetryingId(null);
    }
  };

  const processOutbox = async () => {
    setProcessingOutbox(true);
    try {
      const res = await apiRequest<{ processed: number; accepted: number; failed: number }>(
        '/admin/email-outbox/process',
        { method: 'POST' }
      );
      setFeedback(
        `Outbox processed: ${res.data.processed} item(s) — ${res.data.accepted} accepted by SMTP, ${res.data.failed} failed.`
      );
      await queryClient.invalidateQueries({ queryKey: ['admin-email-logs'] });
    } finally {
      setProcessingOutbox(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Email Management"
        description="Configure transactional email templates, inspect Gmail SMTP status, and monitor delivery & retry outbox logs."
        breadcrumbs={[
          { label: 'Dashboard', to: '/admin/dashboard' },
          { label: 'Email Management' },
        ]}
        actions={
          <Button
            size="sm"
            variant="outline"
            loading={processingOutbox}
            onClick={() => void processOutbox()}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Process Outbox Queue
          </Button>
        }
      />

      {/* SMTP Configuration Status */}
      {emailStatus && (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4 text-xs">
            <div className="flex items-start gap-3">
              {emailStatus.configured ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 text-emerald-600" />
              ) : (
                <AlertTriangle className="mt-0.5 h-5 w-5 text-amber-600" />
              )}
              <div>
                <p className="font-semibold text-[#0F172A]">
                  SMTP Status:{' '}
                  {emailStatus.configured
                    ? `Configured (${emailStatus.provider} · ${emailStatus.host}:${emailStatus.port})`
                    : 'Not Configured — Emails are safely queued in the outbox'}
                </p>
                <p className="mt-0.5 text-[#64748B]">
                  Sender: <strong>{emailStatus.fromEmail}</strong> · User:{' '}
                  {emailStatus.hasUser ? 'Set' : 'Missing'} · App Password:{' '}
                  {emailStatus.hasPass ? 'Set (Hidden)' : 'Missing'} · Note: &ldquo;Provider Accepted&rdquo; means accepted by SMTP, not confirmed inbox delivery.
                </p>
              </div>
            </div>
            <StatusBadge status={emailStatus.configured ? 'ACTIVE' : 'QUEUED'} />
          </CardContent>
        </Card>
      )}

      {feedback && (
        <div className="rounded border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-[#2563EB]">
          {feedback}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Email Templates ({templates?.length || 0})</CardTitle>
          </CardHeader>
          <CardContent className="max-h-[480px] divide-y divide-[#E2E8F0] overflow-y-auto p-0">
            {isLoading ? (
              <div className="p-4">
                <Skeleton className="h-24 w-full" />
              </div>
            ) : (
              templates?.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => selectTemplate(t)}
                  className={`flex w-full items-center justify-between px-4 py-3 text-left text-xs hover:bg-slate-50 ${
                    selected?.id === t.id ? 'bg-blue-50/70' : ''
                  }`}
                >
                  <div>
                    <p className="font-semibold text-[#0F172A]">{t.name}</p>
                    <p className="font-mono text-[11px] text-[#64748B]">{t.eventKey}</p>
                  </div>
                  <Badge variant={t.active ? 'success' : 'default'}>
                    {t.active ? 'Active' : 'Inactive'}
                  </Badge>
                </button>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Template Editor &amp; Test Dispatch</CardTitle>
          </CardHeader>
          <CardContent>
            {!selected ? (
              <div className="py-10 text-center text-xs text-[#64748B]">
                <Mail className="mx-auto mb-2 h-6 w-6" />
                Select an email template on the left to edit or test.
              </div>
            ) : (
              <form onSubmit={(e) => void saveTemplate(e)} className="space-y-4 text-xs">
                <div>
                  <label className="mb-1 block font-medium">Subject</label>
                  <Input value={subject} onChange={(e) => setSubject(e.target.value)} required />
                </div>
                <div>
                  <label className="mb-1 block font-medium">
                    HTML Body (Variables: {'{{candidateName}}'}, {'{{candidateId}}'},{' '}
                    {'{{designation}}'}, {'{{portalUrl}}'}, {'{{companyName}}'})
                  </label>
                  <Textarea
                    className="min-h-[140px] font-mono"
                    value={htmlBody}
                    onChange={(e) => setHtmlBody(e.target.value)}
                    required
                  />
                </div>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={(e) => setActive(e.target.checked)}
                  />
                  <span>Template Active</span>
                </label>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] pt-3">
                  <Button type="submit" size="sm" variant="secondary">
                    <Save className="h-3.5 w-3.5" />
                    Save Template
                  </Button>

                  <div className="flex items-center gap-2">
                    <Input
                      type="email"
                      placeholder="test@example.com"
                      value={testEmail}
                      onChange={(e) => setTestEmail(e.target.value)}
                      className="w-48"
                    />
                    <Button type="button" size="sm" variant="outline" onClick={() => void sendTest()}>
                      <Send className="h-3.5 w-3.5" />
                      Send Test
                    </Button>
                  </div>
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Admin Notification Event Settings */}
      {notifSettings && (
        <Card>
          <CardHeader>
            <CardTitle>Admin Notification Event Settings</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 text-xs">
            {Object.entries(notifSettings.enabledEvents).map(([eventKey, enabled]) => (
              <label
                key={eventKey}
                className="flex items-center justify-between rounded border border-[#E2E8F0] px-3 py-2"
              >
                <span className="font-mono text-[11px] text-[#0F172A]">{eventKey}</span>
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => void toggleEventSetting(eventKey, e.target.checked)}
                />
              </label>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Email Delivery History with Search, Filters, Pagination, and Safe Retry */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle>Email Delivery History ({logsData?.total || 0})</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#64748B]" />
              <Input
                placeholder="Search recipient, ID, subject..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="w-56 pl-8 text-xs"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="">All Statuses</option>
              <option value="QUEUED">QUEUED</option>
              <option value="PROVIDER_ACCEPTED">PROVIDER_ACCEPTED</option>
              <option value="DELIVERED">DELIVERED</option>
              <option value="FAILED">FAILED</option>
            </select>
            <select
              value={eventFilter}
              onChange={(e) => {
                setEventFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="">All Events</option>
              {templates?.map((t) => (
                <option key={t.eventKey} value={t.eventKey}>
                  {t.eventKey}
                </option>
              ))}
            </select>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {!logsData || logsData.items.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#64748B]">No email logs recorded.</div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase text-[#64748B]">
                    <tr>
                      <th className="px-4 py-3">Timestamp</th>
                      <th className="px-4 py-3">Recipient &amp; Candidate</th>
                      <th className="px-4 py-3">Event</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Retries</th>
                      <th className="px-4 py-3">Details</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {logsData.items.map((l) => (
                      <tr key={l.id}>
                        <td className="px-4 py-2.5 text-[#64748B]">
                          {formatDateTime(l.createdAt)}
                        </td>
                        <td className="px-4 py-2.5">
                          <p className="font-medium text-[#0F172A]">{l.recipientEmail}</p>
                          {(l.candidateName || l.candidateId) && (
                            <p className="text-[11px] text-[#64748B]">
                              {l.candidateName || ''} {l.candidateId ? `(${l.candidateId})` : ''}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px]">{l.eventKey}</td>
                        <td className="px-4 py-2.5">
                          <StatusBadge status={l.status} />
                        </td>
                        <td className="px-4 py-2.5 text-[#64748B]">{l.retryCount}</td>
                        <td className="max-w-xs truncate px-4 py-2.5 text-[#64748B]">
                          {l.failureReason || l.providerReference || '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {(l.status === 'QUEUED' || l.status === 'FAILED') && (
                            <Button
                              size="sm"
                              variant="outline"
                              loading={retryingId === l.id}
                              onClick={() => void retryLog(l.id)}
                            >
                              <RotateCcw className="h-3 w-3" />
                              Retry
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between border-t border-[#E2E8F0] px-4 py-3 text-xs text-[#64748B]">
                <span>
                  Page {logsData.page} of {logsData.totalPages} ({logsData.total} total)
                </span>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={logsData.page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={logsData.page >= logsData.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
