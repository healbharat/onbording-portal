import * as React from 'react';
import type { EmailDeliveryLogRecord, EmailTemplateRecord } from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Mail, Save, Send } from 'lucide-react';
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

export function EmailManagementPage() {
  const queryClient = useQueryClient();
  const [selected, setSelected] = React.useState<EmailTemplateRecord | null>(null);
  const [subject, setSubject] = React.useState('');
  const [htmlBody, setHtmlBody] = React.useState('');
  const [active, setActive] = React.useState(true);
  const [testEmail, setTestEmail] = React.useState('');
  const [feedback, setFeedback] = React.useState<string | null>(null);

  const { data: templates, isLoading } = useQuery({
    queryKey: ['admin-email-templates'],
    queryFn: async () => (await apiRequest<EmailTemplateRecord[]>('/admin/email-templates')).data,
  });

  const { data: logs } = useQuery({
    queryKey: ['admin-email-logs'],
    queryFn: async () => (await apiRequest<EmailDeliveryLogRecord[]>('/admin/email-logs')).data,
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

  return (
    <div className="space-y-6">
      <PageHeader
        title="Email Management"
        description="Configure transactional email templates, test provider delivery, and inspect delivery logs."
        breadcrumbs={[
          { label: 'Dashboard', to: '/admin/dashboard' },
          { label: 'Email Management' },
        ]}
      />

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
                    HTML Body (Variables: {'{{candidateName}}'}, {'{{candidateId}}'}, {'{{designation}}'}, {'{{portalUrl}}'}, {'{{companyName}}'})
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

      <Card>
        <CardHeader>
          <CardTitle>Email Delivery History</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {!logs || logs.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#64748B]">No email logs recorded.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3">Recipient</th>
                    <th className="px-4 py-3">Event</th>
                    <th className="px-4 py-3">Provider</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td className="px-4 py-2.5 text-[#64748B]">{formatDateTime(l.createdAt)}</td>
                      <td className="px-4 py-2.5 font-medium">{l.recipientEmail}</td>
                      <td className="px-4 py-2.5 font-mono text-[11px]">{l.eventKey}</td>
                      <td className="px-4 py-2.5">{l.provider}</td>
                      <td className="px-4 py-2.5">
                        <StatusBadge status={l.status} />
                      </td>
                      <td className="px-4 py-2.5 text-[#64748B]">{l.failureReason || '—'}</td>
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
