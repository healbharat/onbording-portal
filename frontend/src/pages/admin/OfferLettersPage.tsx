import * as React from 'react';
import {
  INTERNSHIP_MODES,
  INTERNSHIP_TYPES,
  STIPEND_TYPES,
  type OfferLetterData,
} from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, Ban, Download, Plus, RefreshCw, Send } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Textarea } from '@/components/ui/Textarea';
import { apiRequest, fetchAuthorizedBlob } from '@/lib/api';
import { formatDate } from '@/lib/utils';

export function OfferLettersPage() {
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = React.useState(false);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const [form, setForm] = React.useState({
    candidateUid: '',
    designation: 'Software Engineering Intern',
    internshipType: 'FULL_TIME',
    internshipMode: 'REMOTE',
    reportingManager: '',
    internshipStartDate: '',
    internshipEndDate: '',
    duration: '6 Months',
    workingHours: '10:00 AM – 6:30 PM IST (Mon–Fri)',
    stipendType: 'UNPAID',
    stipendAmount: '',
    expiryDate: '',
    joiningInstructions: '',
    specialConditions: '',
    authorizedSignatoryName: '',
    authorizedSignatoryDesignation: 'Authorized Signatory',
    approveBeforeIssue: true,
  });

  const { data: offers, isLoading } = useQuery({
    queryKey: ['admin-offers'],
    queryFn: async () => (await apiRequest<OfferLetterData[]>('/admin/offer-letters')).data,
  });

  const { data: candidates } = useQuery({
    queryKey: ['admin-candidates-brief'],
    queryFn: async () =>
      (await apiRequest<Array<{ uid: string; candidateId: string; displayName: string }>>('/admin/candidates?limit=100')).data,
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    try {
      await apiRequest('/admin/offer-letters', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          stipendAmount: form.stipendAmount ? Number(form.stipendAmount) : null,
        }),
      });
      setCreateOpen(false);
      setFeedback('Offer letter draft created and PDF generated.');
      await queryClient.invalidateQueries({ queryKey: ['admin-offers'] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create offer letter');
    }
  };

  const runAction = async (id: string, action: 'issue' | 'revoke') => {
    setErrorMsg(null);
    setFeedback(null);
    try {
      await apiRequest(`/admin/offer-letters/${id}/${action}`, { method: 'POST' });
      setFeedback(`Offer letter ${action}d.`);
      await queryClient.invalidateQueries({ queryKey: ['admin-offers'] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `Failed to ${action} offer`);
    }
  };

  const openPdf = async (id: string) => {
    const { url } = await fetchAuthorizedBlob(`/admin/offer-letters/${id}/pdf`);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Offer Letters (DP01)"
        description="Create, approve, generate PDFs, issue, and track candidate offer letters."
        breadcrumbs={[
          { label: 'Dashboard', to: '/admin/dashboard' },
          { label: 'Offer Letters' },
        ]}
        actions={
          <Button variant="secondary" size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Create Offer Draft
          </Button>
        }
      />

      {feedback && (
        <div className="rounded border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-[#16A34A]">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="rounded border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-[#DC2626]">
          {errorMsg}
        </div>
      )}

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <Skeleton className="h-48 w-full" />
          ) : !offers || offers.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Award className="h-7 w-7" />}
                title="No offer letters created"
                description="Create an offer letter draft for a candidate to begin DP01."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3">Reference</th>
                    <th className="px-4 py-3">Candidate</th>
                    <th className="px-4 py-3">Designation</th>
                    <th className="px-4 py-3">Version</th>
                    <th className="px-4 py-3">Expiry</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {offers.map((o) => (
                    <tr key={o.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3 font-mono font-semibold text-[#0F172A]">
                        {o.offerReferenceNumber}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#0F172A]">{o.candidateFullName}</p>
                        <p className="font-mono text-[11px] text-[#64748B]">{o.candidateId}</p>
                      </td>
                      <td className="px-4 py-3 text-[#0F172A]">{o.designation}</td>
                      <td className="px-4 py-3">
                        <Badge>v{o.currentVersion}</Badge>
                      </td>
                      <td className="px-4 py-3 text-[#64748B]">{formatDate(o.expiryDate)}</td>
                      <td className="px-4 py-3">
                        <StatusBadge status={o.status} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button size="sm" variant="outline" onClick={() => void openPdf(o.id)}>
                            <Download className="h-3.5 w-3.5" />
                            PDF
                          </Button>
                          {o.status === 'DRAFT' && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => void runAction(o.id, 'issue')}
                            >
                              <Send className="h-3.5 w-3.5" />
                              Issue
                            </Button>
                          )}
                          {['ISSUED', 'VIEWED'].includes(o.status) && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-[#DC2626]"
                              onClick={() => void runAction(o.id, 'revoke')}
                            >
                              <Ban className="h-3.5 w-3.5" />
                              Revoke
                            </Button>
                          )}
                          {o.status === 'ACCEPTED' && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-[#16A34A]">
                              <RefreshCw className="h-3 w-3" />
                              Accepted
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Offer Letter Draft"
        className="max-h-[90vh] max-w-2xl overflow-y-auto"
      >
        <form onSubmit={(e) => void handleCreate(e)} className="grid gap-3 text-xs sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block font-medium">Candidate *</label>
            <Select
              value={form.candidateUid}
              onChange={(e) => setForm((f) => ({ ...f, candidateUid: e.target.value }))}
              required
            >
              <option value="">Select Candidate</option>
              {candidates?.map((c) => (
                <option key={c.uid} value={c.uid}>
                  {c.candidateId} — {c.displayName}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block font-medium">Designation *</label>
            <Input
              value={form.designation}
              onChange={(e) => setForm((f) => ({ ...f, designation: e.target.value }))}
              required
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">Reporting Manager</label>
            <Input
              value={form.reportingManager}
              onChange={(e) => setForm((f) => ({ ...f, reportingManager: e.target.value }))}
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">Internship Type</label>
            <Select
              value={form.internshipType}
              onChange={(e) => setForm((f) => ({ ...f, internshipType: e.target.value }))}
            >
              {INTERNSHIP_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block font-medium">Internship Mode</label>
            <Select
              value={form.internshipMode}
              onChange={(e) => setForm((f) => ({ ...f, internshipMode: e.target.value }))}
            >
              {INTERNSHIP_MODES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block font-medium">Start Date *</label>
            <Input
              type="date"
              value={form.internshipStartDate}
              onChange={(e) => setForm((f) => ({ ...f, internshipStartDate: e.target.value }))}
              required
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">End Date *</label>
            <Input
              type="date"
              value={form.internshipEndDate}
              onChange={(e) => setForm((f) => ({ ...f, internshipEndDate: e.target.value }))}
              required
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">Duration *</label>
            <Input
              value={form.duration}
              onChange={(e) => setForm((f) => ({ ...f, duration: e.target.value }))}
              required
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">Offer Expiry Date *</label>
            <Input
              type="date"
              value={form.expiryDate}
              onChange={(e) => setForm((f) => ({ ...f, expiryDate: e.target.value }))}
              required
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">Stipend Type</label>
            <Select
              value={form.stipendType}
              onChange={(e) => setForm((f) => ({ ...f, stipendType: e.target.value }))}
            >
              {STIPEND_TYPES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block font-medium">Stipend Amount (INR)</label>
            <Input
              type="number"
              value={form.stipendAmount}
              onChange={(e) => setForm((f) => ({ ...f, stipendAmount: e.target.value }))}
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">Authorized Signatory Name *</label>
            <Input
              value={form.authorizedSignatoryName}
              onChange={(e) => setForm((f) => ({ ...f, authorizedSignatoryName: e.target.value }))}
              required
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">Signatory Designation *</label>
            <Input
              value={form.authorizedSignatoryDesignation}
              onChange={(e) =>
                setForm((f) => ({ ...f, authorizedSignatoryDesignation: e.target.value }))
              }
              required
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block font-medium">Joining Instructions</label>
            <Textarea
              value={form.joiningInstructions}
              onChange={(e) => setForm((f) => ({ ...f, joiningInstructions: e.target.value }))}
            />
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="secondary">
              Generate Offer PDF Draft
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
