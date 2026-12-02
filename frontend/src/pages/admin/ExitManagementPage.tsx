import * as React from 'react';
import { EXIT_STATUSES, type ExitClearanceRecord } from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Download, UserX } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Textarea } from '@/components/ui/Textarea';
import { apiRequest, fetchAuthorizedBlob } from '@/lib/api';
import { formatDate } from '@/lib/utils';

export function ExitManagementPage() {
  const queryClient = useQueryClient();
  const [selected, setSelected] = React.useState<ExitClearanceRecord | null>(null);
  const [status, setStatus] = React.useState('UNDER_REVIEW');
  const [effectiveDate, setEffectiveDate] = React.useState('');
  const [adminRemarks, setAdminRemarks] = React.useState('');
  const [checklist, setChecklist] = React.useState<ExitClearanceRecord['checklist']>([]);
  const [feedback, setFeedback] = React.useState<string | null>(null);

  const { data: records, isLoading } = useQuery({
    queryKey: ['admin-exit-records'],
    queryFn: async () => (await apiRequest<ExitClearanceRecord[]>('/admin/exit-management')).data,
  });

  const selectRecord = (rec: ExitClearanceRecord) => {
    setSelected(rec);
    setStatus(rec.status);
    setEffectiveDate(rec.effectiveExitDate || rec.requestedExitDate);
    setAdminRemarks(rec.adminRemarks || '');
    setChecklist(rec.checklist || []);
    setFeedback(null);
  };

  const saveUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    const res = await apiRequest<ExitClearanceRecord>(`/admin/exit-management/${selected.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        status,
        effectiveExitDate: effectiveDate || null,
        adminRemarks,
        checklistUpdates: checklist.map((c) => ({
          key: c.key,
          completed: c.completed,
          notes: c.notes,
        })),
      }),
    });
    setSelected(res.data);
    setFeedback('Exit & clearance record updated.');
    await queryClient.invalidateQueries({ queryKey: ['admin-exit-records'] });
  };

  const generateAck = async () => {
    if (!selected) return;
    const res = await apiRequest<ExitClearanceRecord>(
      `/admin/exit-management/${selected.id}/generate-acknowledgement`,
      { method: 'POST' }
    );
    setSelected(res.data);
    setFeedback('Exit acknowledgement PDF generated.');
    await queryClient.invalidateQueries({ queryKey: ['admin-exit-records'] });
  };

  const downloadAck = async (id: string) => {
    const { url } = await fetchAuthorizedBlob(`/admin/exit-management/${id}/pdf`);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Exit & Clearance Management"
        description="Manage formal candidate withdrawal requests, handover checklists, and exit acknowledgements."
        breadcrumbs={[
          { label: 'Dashboard', to: '/admin/dashboard' },
          { label: 'Exit Management' },
        ]}
      />

      {feedback && (
        <div className="rounded border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-[#16A34A]">
          {feedback}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Withdrawal &amp; Exit Requests</CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-[#E2E8F0] p-0">
            {isLoading ? (
              <div className="p-4">
                <Skeleton className="h-24 w-full" />
              </div>
            ) : !records || records.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<UserX className="h-6 w-6" />}
                  title="No exit requests"
                  description="Candidate withdrawal and exit requests will appear here."
                />
              </div>
            ) : (
              records.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => selectRecord(r)}
                  className={`flex w-full items-center justify-between px-4 py-3 text-left text-xs hover:bg-slate-50 ${
                    selected?.id === r.id ? 'bg-blue-50/70' : ''
                  }`}
                >
                  <div>
                    <p className="font-semibold text-[#0F172A]">{r.candidateName}</p>
                    <p className="font-mono text-[11px] text-[#64748B]">
                      {r.candidateId} · Requested: {formatDate(r.requestedExitDate)}
                    </p>
                  </div>
                  <StatusBadge status={r.status} />
                </button>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Clearance &amp; Handover Details</CardTitle>
          </CardHeader>
          <CardContent>
            {!selected ? (
              <EmptyState
                title="Select an exit request"
                description="Choose a request from the list to manage handover checklist and clearance."
              />
            ) : (
              <form onSubmit={(e) => void saveUpdate(e)} className="space-y-4 text-xs">
                <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                  <p className="font-semibold text-[#0F172A]">
                    {selected.candidateName} ({selected.candidateId})
                  </p>
                  <p className="mt-1 text-[#64748B]">Reason: {selected.reason}</p>
                  {selected.handoverDetails && (
                    <p className="mt-1 text-[#0F172A]">Handover: {selected.handoverDetails}</p>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-medium">Exit Status</label>
                    <Select value={status} onChange={(e) => setStatus(e.target.value)}>
                      {EXIT_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s.replace(/_/g, ' ')}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <label className="mb-1 block font-medium">Effective Exit Date</label>
                    <Input
                      type="date"
                      value={effectiveDate}
                      onChange={(e) => setEffectiveDate(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-2 rounded border border-[#E2E8F0] p-3">
                  <p className="font-semibold text-[#0F172A]">
                    Clearance Checklist (Manual HR Verification)
                  </p>
                  {checklist.map((item, idx) => (
                    <label key={item.key} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={item.completed}
                        onChange={(e) => {
                          const copy = [...checklist];
                          copy[idx] = { ...item, completed: e.target.checked };
                          setChecklist(copy);
                        }}
                      />
                      <span>{item.label}</span>
                    </label>
                  ))}
                </div>

                <div>
                  <label className="mb-1 block font-medium">Administrative Remarks</label>
                  <Textarea
                    value={adminRemarks}
                    onChange={(e) => setAdminRemarks(e.target.value)}
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button type="submit" size="sm" variant="secondary">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Save Clearance Update
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => void generateAck()}>
                    Generate Exit Acknowledgement PDF
                  </Button>
                  {selected.acknowledgementPdfPath && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void downloadAck(selected.id)}
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download PDF
                    </Button>
                  )}
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
