import * as React from 'react';
import {
  INTERNSHIP_MODES,
  INTERNSHIP_TYPES,
  STIPEND_TYPES,
  type OfferLetterData,
} from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, Ban, Download, Eye, PenSquare, Plus, RefreshCw, Search, Send } from 'lucide-react';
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
  const [previewOffer, setPreviewOffer] = React.useState<OfferLetterData | null>(null);
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = React.useState(false);
  const [creating, setCreating] = React.useState(false);
  const [actionBusyId, setActionBusyId] = React.useState<string | null>(null);
  const [deduplicating, setDeduplicating] = React.useState(false);
  const [statusFilter, setStatusFilter] = React.useState<string>('ALL');
  const [candidateSearch, setCandidateSearch] = React.useState('');
  const [reviseOffer, setReviseOffer] = React.useState<OfferLetterData | null>(null);
  const [revisionReason, setRevisionReason] = React.useState('');
  const [reviseDesignation, setReviseDesignation] = React.useState('');
  const [reviseStipend, setReviseStipend] = React.useState('');
  const [reviseExpiry, setReviseExpiry] = React.useState('');
  const [revising, setRevising] = React.useState(false);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [retryAction, setRetryAction] = React.useState<(() => void) | null>(null);

  const toFriendlyError = (err: unknown, fallback: string): string => {
    const raw = err instanceof Error ? err.message : fallback;
    if (/supabase storage|internalerror|statuscode["':\s]*500|storage_upload_failed/i.test(raw)) {
      return 'Unable to save or load the PDF from document storage right now. Please try again in a moment.';
    }
    return raw || fallback;
  };

  const [form, setForm] = React.useState({
    candidateUid: '',
    designation: 'Software Engineering Intern',
    internshipType: 'FULL_TIME',
    internshipMode: 'REMOTE',
    reportingManager: '',
    internshipStartDate: '',
    internshipEndDate: '',
    duration: '3 Months',
    workingHours: '10:00 AM – 6:30 PM IST (Mon–Fri)',
    stipendType: 'UNPAID',
    stipendAmount: '',
    expiryDate: '',
    joiningInstructions: '',
    specialConditions: '',
    authorizedSignatoryName: 'Neeta Sonawane',
    authorizedSignatoryDesignation: 'Director, Heal Bharat Services LLP',
    approveBeforeIssue: true,
  });

  const { data: offers, isLoading } = useQuery({
    queryKey: ['admin-offers'],
    queryFn: async () => (await apiRequest<OfferLetterData[]>('/admin/offer-letters')).data,
  });

  const { data: eligibleData } = useQuery({
    queryKey: ['admin-eligible-candidates'],
    queryFn: async () =>
      (
        await apiRequest<{
          count: number;
          candidates: Array<{
            uid: string;
            candidateId: string;
            displayName: string;
            email?: string;
            departmentName?: string;
            batchName?: string;
          }>;
        }>('/admin/offer-letters/eligible-candidates')
      ).data,
  });

  const filteredEligibleCandidates = React.useMemo(() => {
    const list = eligibleData?.candidates || [];
    const q = candidateSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.candidateId.toLowerCase().includes(q) ||
        c.displayName.toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q)
    );
  }, [eligibleData, candidateSearch]);

  const { data: selectedCandidateDetail } = useQuery({
    queryKey: ['admin-candidate-for-offer', form.candidateUid],
    enabled: Boolean(form.candidateUid),
    queryFn: async () =>
      (
        await apiRequest<{
          candidate: {
            uid: string;
            candidateId: string;
            personalInformation?: { fullLegalName?: string; firstName?: string; lastName?: string; registeredEmail?: string };
            administrativeInformation?: {
              departmentName?: string;
              batchName?: string;
              reportingManager?: string;
              internshipMode?: string;
              internshipDuration?: string;
              joiningDate?: string;
              expectedEndDate?: string;
            };
          };
        }>(`/admin/candidates/${form.candidateUid}`)
      ).data.candidate,
  });

  React.useEffect(() => {
    if (!selectedCandidateDetail) return;
    const adminInfo = selectedCandidateDetail.administrativeInformation;
    if (!adminInfo) return;
    setForm((prev) => ({
      ...prev,
      reportingManager: adminInfo.reportingManager || prev.reportingManager,
      internshipMode:
        adminInfo.internshipMode && INTERNSHIP_MODES.includes(adminInfo.internshipMode as (typeof INTERNSHIP_MODES)[number])
          ? adminInfo.internshipMode
          : prev.internshipMode,
      duration: adminInfo.internshipDuration || prev.duration,
      internshipStartDate: adminInfo.joiningDate ? adminInfo.joiningDate.slice(0, 10) : prev.internshipStartDate,
      internshipEndDate: adminInfo.expectedEndDate ? adminInfo.expectedEndDate.slice(0, 10) : prev.internshipEndDate,
    }));
  }, [selectedCandidateDetail]);

  const openPreviewModal = async (offer: OfferLetterData) => {
    setPreviewOffer(offer);
    setPreviewUrl(null);
    setPreviewLoading(true);
    setRetryAction(null);
    try {
      const { url } = await fetchAuthorizedBlob(`/admin/offer-letters/${offer.id}/pdf?t=${Date.now()}`);
      setPreviewUrl(url);
    } catch (err) {
      setErrorMsg(toFriendlyError(err, 'Failed to load 6-page PDF preview'));
      setRetryAction(() => () => void openPreviewModal(offer));
      setPreviewOffer(null);
    } finally {
      setPreviewLoading(false);
    }
  };

  const submitCreateDraft = async () => {
    if (creating) return;
    setCreating(true);
    setErrorMsg(null);
    setRetryAction(null);
    setFeedback(null);
    try {
      const created = await apiRequest<OfferLetterData>('/admin/offer-letters', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          stipendAmount: form.stipendAmount ? Number(form.stipendAmount) : null,
        }),
      });
      setCreateOpen(false);
      setForm((f) => ({ ...f, candidateUid: '' }));
      setCandidateSearch('');
      setFeedback('6-page Canva Offer Letter draft created. Review the preview before issuing.');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-offers'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-eligible-candidates'] }),
      ]);
      if (created.data) {
        await openPreviewModal(created.data);
      }
    } catch (err) {
      setErrorMsg(toFriendlyError(err, 'Failed to create offer letter'));
      setRetryAction(() => () => void submitCreateDraft());
    } finally {
      setCreating(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitCreateDraft();
  };

  const runAction = async (id: string, action: 'issue' | 'revoke') => {
    if (actionBusyId) return;
    setActionBusyId(id);
    setErrorMsg(null);
    setRetryAction(null);
    setFeedback(null);
    try {
      await apiRequest(`/admin/offer-letters/${id}/${action}`, { method: 'POST' });
      setFeedback(`Offer letter ${action}d.`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-offers'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-eligible-candidates'] }),
      ]);
    } catch (err) {
      setErrorMsg(toFriendlyError(err, `Failed to ${action} offer`));
      setRetryAction(() => () => void runAction(id, action));
    } finally {
      setActionBusyId(null);
    }
  };

  const handleRegeneratePdf = async (offer: OfferLetterData) => {
    if (actionBusyId) return;
    setActionBusyId(offer.id);
    setErrorMsg(null);
    setRetryAction(null);
    setFeedback(null);
    try {
      const res = await apiRequest<OfferLetterData>(
        `/admin/offer-letters/${offer.id}/regenerate-pdf`,
        { method: 'POST' }
      );
      setFeedback(
        `Regenerated 6-page PDF for ${offer.offerReferenceNumber} using latest template (${res.data?.pdfTemplateVersion || 'v3-adaptive-a4'}).`
      );
      await queryClient.invalidateQueries({ queryKey: ['admin-offers'] });
      if (res.data) {
        await openPreviewModal(res.data);
      }
    } catch (err) {
      setErrorMsg(toFriendlyError(err, 'Failed to regenerate PDF'));
      setRetryAction(() => () => void handleRegeneratePdf(offer));
    } finally {
      setActionBusyId(null);
    }
  };

  const hasDuplicateOffers = React.useMemo(() => {
    if (!offers) return false;
    const counts = new Map<string, number>();
    for (const o of offers) {
      if (!['DRAFT', 'ISSUED', 'VIEWED', 'ACCEPTED'].includes(o.status)) continue;
      counts.set(o.candidateUid, (counts.get(o.candidateUid) || 0) + 1);
    }
    return Array.from(counts.values()).some((c) => c > 1);
  }, [offers]);

  const handleDeduplicate = async () => {
    if (deduplicating) return;
    setDeduplicating(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{ deletedDrafts: number; revokedDuplicates: number }>(
        '/admin/offer-letters/deduplicate',
        { method: 'POST' }
      );
      setFeedback(
        `Cleaned up duplicate offers: ${res.data.deletedDrafts} duplicate draft(s) removed, ${res.data.revokedDuplicates} duplicate issued offer(s) revoked.`
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-offers'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-eligible-candidates'] }),
      ]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to clean up duplicates');
    } finally {
      setDeduplicating(false);
    }
  };

  const handleReviseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviseOffer || revising) return;
    setRevising(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await apiRequest(`/admin/offer-letters/${reviseOffer.id}/revise`, {
        method: 'POST',
        body: JSON.stringify({
          revisionReason,
          designation: reviseDesignation || reviseOffer.designation,
          stipendAmount: reviseStipend ? Number(reviseStipend) : null,
          expiryDate: reviseExpiry || reviseOffer.expiryDate,
        }),
      });
      setFeedback(`Revised offer letter ${reviseOffer.offerReferenceNumber} issued cleanly.`);
      setReviseOffer(null);
      setRevisionReason('');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-offers'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-eligible-candidates'] }),
      ]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to revise offer letter');
    } finally {
      setRevising(false);
    }
  };

  const filteredOffers = React.useMemo(() => {
    if (!offers) return [];
    if (statusFilter === 'ALL') return offers;
    return offers.filter((o) => o.status === statusFilter);
  }, [offers, statusFilter]);

  const openPdf = async (id: string) => {
    const { url } = await fetchAuthorizedBlob(`/admin/offer-letters/${id}/pdf?t=${Date.now()}`);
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
          <div className="flex flex-wrap gap-2">
            {hasDuplicateOffers && (
              <Button
                variant="outline"
                size="sm"
                loading={deduplicating}
                onClick={() => void handleDeduplicate()}
              >
                Clean Up Duplicates
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Create Offer Draft
            </Button>
          </div>
        }
      />

      {feedback && (
        <div className="rounded border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-[#16A34A]">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-[#DC2626]">
          <span>{errorMsg}</span>
          {retryAction && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => retryAction()}
              className="border-red-300 text-[#DC2626] hover:bg-red-100"
            >
              Retry
            </Button>
          )}
        </div>
      )}

      {/* Status Filters */}
      <div className="flex flex-wrap gap-1.5">
        {(['ALL', 'DRAFT', 'ISSUED', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'REVOKED'] as const).map(
          (st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                statusFilter === st
                  ? 'border-[#10243B] bg-[#10243B] text-white'
                  : 'border-[#E2E8F0] bg-white text-[#475569] hover:bg-slate-50'
              }`}
            >
              {st === 'ALL' ? 'All' : st.charAt(0) + st.slice(1).toLowerCase()}
              {offers ? (
                <span className="ml-1.5 opacity-75">
                  ({st === 'ALL' ? offers.length : offers.filter((o) => o.status === st).length})
                </span>
              ) : null}
            </button>
          )
        )}
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <Skeleton className="h-48 w-full" />
          ) : filteredOffers.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Award className="h-7 w-7" />}
                title={
                  statusFilter === 'ALL'
                    ? 'No offer letters created'
                    : `No ${statusFilter.toLowerCase()} offer letters`
                }
                description="Create an offer letter draft for an eligible candidate to begin DP01."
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
                  {filteredOffers.map((o) => (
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
                          <Button size="sm" variant="outline" onClick={() => void openPreviewModal(o)}>
                            <Eye className="h-3.5 w-3.5" />
                            Preview 6 Pages
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => void openPdf(o.id)}>
                            <Download className="h-3.5 w-3.5" />
                            PDF
                          </Button>
                          {o.status === 'DRAFT' && (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                loading={actionBusyId === o.id}
                                disabled={Boolean(actionBusyId)}
                                onClick={() => void handleRegeneratePdf(o)}
                                title="Regenerate PDF with latest layout template"
                              >
                                <RefreshCw className="h-3.5 w-3.5" />
                                Regenerate PDF
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                loading={actionBusyId === o.id}
                                disabled={Boolean(actionBusyId)}
                                onClick={() => void runAction(o.id, 'issue')}
                              >
                                <Send className="h-3.5 w-3.5" />
                                Issue
                              </Button>
                            </>
                          )}
                          {['ISSUED', 'VIEWED'].includes(o.status) && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-[#DC2626]"
                              loading={actionBusyId === o.id}
                              disabled={Boolean(actionBusyId)}
                              onClick={() => void runAction(o.id, 'revoke')}
                            >
                              <Ban className="h-3.5 w-3.5" />
                              Revoke
                            </Button>
                          )}
                          {['ISSUED', 'VIEWED', 'ACCEPTED'].includes(o.status) && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setReviseOffer(o);
                                setReviseDesignation(o.designation);
                                setReviseStipend(o.stipendAmount ? String(o.stipendAmount) : '');
                                setReviseExpiry(o.expiryDate);
                                setRevisionReason('');
                              }}
                            >
                              <PenSquare className="h-3.5 w-3.5" />
                              Revise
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
          <div className="sm:col-span-2 space-y-2">
            <div className="flex items-center justify-between">
              <label className="block font-medium text-[#0F172A]">
                Eligible Candidates — {eligibleData?.count ?? 0} *
              </label>
              <div className="relative w-56">
                <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-[#64748B]" />
                <Input
                  placeholder="Search ID, name, or email..."
                  value={candidateSearch}
                  onChange={(e) => setCandidateSearch(e.target.value)}
                  className="h-7 pl-8 text-xs"
                />
              </div>
            </div>

            {(eligibleData?.count ?? 0) === 0 ? (
              <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                No eligible candidates available. Students must complete their profiles before an Offer Letter can be created. Candidates with existing active offers are excluded.
              </div>
            ) : (
              <Select
                value={form.candidateUid}
                onChange={(e) => setForm((f) => ({ ...f, candidateUid: e.target.value }))}
                required
              >
                <option value="">Select Eligible Candidate</option>
                {filteredEligibleCandidates.map((c) => (
                  <option key={c.uid} value={c.uid}>
                    {c.candidateId} — {c.displayName}
                  </option>
                ))}
              </Select>
            )}
          </div>
          {selectedCandidateDetail && (
            <div className="sm:col-span-2 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs">
              <p className="mb-1.5 font-semibold text-[#0F172A]">
                Auto-Filled Candidate Details (Read-Only from Firestore Profile)
              </p>
              <div className="grid gap-1 sm:grid-cols-2 text-[#475569]">
                <p>
                  <span className="font-medium text-[#0F172A]">Name:</span>{' '}
                  {selectedCandidateDetail.personalInformation?.fullLegalName ||
                    `${selectedCandidateDetail.personalInformation?.firstName || ''} ${selectedCandidateDetail.personalInformation?.lastName || ''}`.trim() ||
                    '—'}
                </p>
                <p>
                  <span className="font-medium text-[#0F172A]">Candidate ID:</span>{' '}
                  <span className="font-mono">{selectedCandidateDetail.candidateId}</span>
                </p>
                <p>
                  <span className="font-medium text-[#0F172A]">Department:</span>{' '}
                  {selectedCandidateDetail.administrativeInformation?.departmentName || 'General'}
                </p>
                <p>
                  <span className="font-medium text-[#0F172A]">Batch:</span>{' '}
                  {selectedCandidateDetail.administrativeInformation?.batchName || '—'}
                </p>
              </div>
            </div>
          )}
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
            <label className="mb-1 block font-medium">Approved Additional Terms</label>
            <Textarea
              placeholder="Optional approved terms (original legal terms remain unchanged)"
              value={form.specialConditions}
              onChange={(e) => setForm((f) => ({ ...f, specialConditions: e.target.value }))}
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
            <Button type="button" variant="outline" disabled={creating} onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="secondary"
              loading={creating}
              disabled={creating || (eligibleData?.count ?? 0) === 0}
            >
              Generate &amp; Preview 6-Page Offer PDF
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(previewOffer)}
        onClose={() => setPreviewOffer(null)}
        title={
          previewOffer
            ? `6-Page Offer Letter Preview — ${previewOffer.offerReferenceNumber} (${previewOffer.candidateFullName})`
            : 'Offer Letter Preview'
        }
        className="max-h-[92vh] max-w-4xl overflow-y-auto"
      >
        <div className="space-y-4">
          {previewLoading ? (
            <Skeleton className="h-[600px] w-full" />
          ) : previewUrl ? (
            <iframe
              src={previewUrl}
              title="6-Page Offer Letter Preview"
              className="h-[600px] w-full rounded border border-[#E2E8F0]"
            />
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {previewUrl && (
              <a
                href={previewUrl}
                download={`${previewOffer?.offerReferenceNumber || 'offer'}.pdf`}
                className="inline-flex items-center gap-1.5 rounded border border-[#E2E8F0] px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                Download 6-Page PDF
              </a>
            )}
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => setPreviewOffer(null)}>
                Close
              </Button>
              {previewOffer?.status === 'DRAFT' && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={async () => {
                    const id = previewOffer.id;
                    setPreviewOffer(null);
                    await runAction(id, 'issue');
                  }}
                >
                  <Send className="h-3.5 w-3.5" />
                  Issue Offer to Candidate
                </Button>
              )}
            </div>
          </div>
        </div>
      </Dialog>

      {/* Revise / Reissue Offer Modal */}
      <Dialog
        open={Boolean(reviseOffer)}
        onClose={() => setReviseOffer(null)}
        title={
          reviseOffer
            ? `Revise / Reissue Offer — ${reviseOffer.offerReferenceNumber} (${reviseOffer.candidateFullName})`
            : 'Revise Offer Letter'
        }
        className="max-w-lg"
      >
        <form onSubmit={(e) => void handleReviseSubmit(e)} className="space-y-3 text-xs">
          <p className="text-[#64748B]">
            Revising creates version v{(reviseOffer?.currentVersion || 1) + 1} while preserving the previous version snapshot and audit history.
          </p>
          <div>
            <label className="mb-1 block font-medium">Revision Reason *</label>
            <Textarea
              placeholder="Explain why this offer is being revised (minimum 5 characters)..."
              value={revisionReason}
              onChange={(e) => setRevisionReason(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">Designation</label>
            <Input
              value={reviseDesignation}
              onChange={(e) => setReviseDesignation(e.target.value)}
              required
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium">Stipend Amount (INR)</label>
              <Input
                type="number"
                value={reviseStipend}
                onChange={(e) => setReviseStipend(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block font-medium">Expiry Date</label>
              <Input
                type="date"
                value={reviseExpiry}
                onChange={(e) => setReviseExpiry(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setReviseOffer(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="secondary"
              loading={revising}
              disabled={revising || revisionReason.trim().length < 5}
            >
              Issue Revised Offer
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
