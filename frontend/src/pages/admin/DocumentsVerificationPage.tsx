import * as React from 'react';
import {
  formatCandidateDisplayName,
  type CandidateDocumentRecord,
  type CandidateRecord,
  type DocumentRequirementRecord,
  type DocumentVerificationRecord,
  type DocumentVersionRecord,
} from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Download, FileCheck, Plus, RefreshCw, Search, X, XCircle } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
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
import { apiRequest, fetchAuthorizedBlob } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';

interface QueueRow extends CandidateDocumentRecord {
  candidateName: string;
  departmentName: string;
  batchName: string;
}

interface DocDetailData {
  document: CandidateDocumentRecord;
  candidate: CandidateRecord | null;
  versions: DocumentVersionRecord[];
  verifications: DocumentVerificationRecord[];
}

export function DocumentsVerificationPage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = React.useState('');
  const [candidateFilter, setCandidateFilter] = React.useState('');
  const [docTypeFilter, setDocTypeFilter] = React.useState('');
  const [batchFilter, setBatchFilter] = React.useState('');
  const [searchQuery, setSearchQuery] = React.useState('');
  const [selectedDocId, setSelectedDocId] = React.useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [previewType, setPreviewType] = React.useState<string>('');
  const [remarks, setRemarks] = React.useState('');
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [reqModalOpen, setReqModalOpen] = React.useState(false);

  const [newReq, setNewReq] = React.useState({
    documentType: '',
    title: '',
    description: '',
    instructions: '',
    isMandatory: true,
  });

  const { data: queue, isLoading } = useQuery({
    queryKey: ['admin-doc-queue'],
    queryFn: async () => (await apiRequest<QueueRow[]>('/admin/documents/queue')).data,
  });

  const statusCounts = React.useMemo(() => {
    const items = queue || [];
    return {
      ALL: items.length,
      PENDING: items.filter((d) => d.status === 'UPLOADED' || d.status === 'UNDER_REVIEW').length,
      UPLOADED: items.filter((d) => d.status === 'UPLOADED').length,
      UNDER_REVIEW: items.filter((d) => d.status === 'UNDER_REVIEW').length,
      VERIFIED: items.filter((d) => d.status === 'VERIFIED').length,
      REUPLOAD_REQUIRED: items.filter((d) => d.status === 'REUPLOAD_REQUIRED').length,
      REJECTED: items.filter((d) => d.status === 'REJECTED').length,
    };
  }, [queue]);

  const candidateOptions = React.useMemo(() => {
    const map = new Map<string, { uid: string; candidateId: string; name: string; count: number }>();
    for (const item of queue || []) {
      const existing = map.get(item.candidateUid);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(item.candidateUid, {
          uid: item.candidateUid,
          candidateId: item.candidateId,
          name: item.candidateName,
          count: 1,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.candidateId.localeCompare(b.candidateId));
  }, [queue]);

  const docTypeOptions = React.useMemo(() => {
    const set = new Set<string>();
    for (const item of queue || []) {
      if (item.title) set.add(item.title);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [queue]);

  const batchOptions = React.useMemo(() => {
    const set = new Set<string>();
    for (const item of queue || []) {
      if (item.batchName) set.add(item.batchName);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [queue]);

  const filteredQueue = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (queue || []).filter((item) => {
      if (statusFilter === 'PENDING') {
        if (item.status !== 'UPLOADED' && item.status !== 'UNDER_REVIEW') return false;
      } else if (statusFilter && item.status !== statusFilter) {
        return false;
      }
      if (candidateFilter && item.candidateUid !== candidateFilter) return false;
      if (docTypeFilter && item.title !== docTypeFilter) return false;
      if (batchFilter && item.batchName !== batchFilter) return false;
      if (q) {
        const hay = `${item.title} ${item.candidateName} ${item.candidateId} ${item.departmentName} ${item.batchName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [queue, statusFilter, candidateFilter, docTypeFilter, batchFilter, searchQuery]);

  const hasActiveFilters = Boolean(
    statusFilter || candidateFilter || docTypeFilter || batchFilter || searchQuery.trim()
  );

  const clearFilters = () => {
    setStatusFilter('');
    setCandidateFilter('');
    setDocTypeFilter('');
    setBatchFilter('');
    setSearchQuery('');
  };

  const { data: requirements } = useQuery({
    queryKey: ['admin-doc-requirements'],
    queryFn: async () =>
      (await apiRequest<DocumentRequirementRecord[]>('/admin/document-requirements')).data,
  });

  const { data: detail } = useQuery({
    queryKey: ['admin-doc-detail', selectedDocId],
    queryFn: async () =>
      (await apiRequest<DocDetailData>(`/admin/documents/${selectedDocId}`)).data,
    enabled: Boolean(selectedDocId),
  });

  React.useEffect(() => {
    let active = true;
    setPreviewUrl(null);
    if (!selectedDocId) return;
    fetchAuthorizedBlob(`/admin/documents/${selectedDocId}/download`)
      .then(({ url, contentType }) => {
        if (active) {
          setPreviewUrl(url);
          setPreviewType(contentType);
        }
      })
      .catch(() => {
        if (active) setPreviewUrl(null);
      });
    return () => {
      active = false;
    };
  }, [selectedDocId]);

  const handleVerify = async (
    decision: 'VERIFIED' | 'REJECTED' | 'REUPLOAD_REQUIRED' | 'WAIVED'
  ) => {
    if (!selectedDocId) return;
    setErrorMsg(null);
    setFeedback(null);
    try {
      await apiRequest(`/admin/documents/${selectedDocId}/verify`, {
        method: 'POST',
        body: JSON.stringify({ decision, remarks }),
      });
      setFeedback(`Document marked as ${decision}.`);
      setRemarks('');
      await queryClient.invalidateQueries({ queryKey: ['admin-doc-queue'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-doc-detail', selectedDocId] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Verification failed');
    }
  };

  const handleAddRequirement = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/admin/document-requirements', {
      method: 'POST',
      body: JSON.stringify(newReq),
    });
    setReqModalOpen(false);
    setNewReq({ documentType: '', title: '', description: '', instructions: '', isMandatory: true });
    await queryClient.invalidateQueries({ queryKey: ['admin-doc-requirements'] });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Document Verification (DP05)"
        description="Review candidate uploads in a split-screen workspace and manage document requirements."
        breadcrumbs={[
          { label: 'Dashboard', to: '/admin/dashboard' },
          { label: 'Document Verification' },
        ]}
        actions={
          <Button variant="outline" size="sm" onClick={() => setReqModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Configure Requirements ({requirements?.length || 0})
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

      {/* Split-Screen Verification Workspace */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Queue Column */}
        <Card className="lg:col-span-5">
          <CardHeader className="space-y-3 border-b border-[#E2E8F0] pb-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CardTitle>Verification Queue</CardTitle>
                <Badge variant="default">
                  {filteredQueue.length} of {queue?.length || 0}
                </Badge>
              </div>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline"
                >
                  <X className="h-3.5 w-3.5" />
                  Clear Filters
                </button>
              )}
            </div>

            {/* Search Input */}
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#64748B]" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by candidate name, ID, or document..."
                className="h-8 pl-8 pr-8 text-xs"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-2 text-slate-400 hover:text-slate-600"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* Quick Status Pills */}
            <div className="flex flex-wrap gap-1.5">
              {[
                { key: '', label: 'All', count: statusCounts.ALL },
                { key: 'PENDING', label: 'Pending Review', count: statusCounts.PENDING },
                { key: 'VERIFIED', label: 'Verified', count: statusCounts.VERIFIED },
                { key: 'REUPLOAD_REQUIRED', label: 'Re-upload', count: statusCounts.REUPLOAD_REQUIRED },
                { key: 'REJECTED', label: 'Rejected', count: statusCounts.REJECTED },
              ].map((pill) => {
                const active = statusFilter === pill.key;
                return (
                  <button
                    key={pill.key || 'ALL'}
                    type="button"
                    onClick={() => setStatusFilter(pill.key)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      active
                        ? 'border-[#2563EB] bg-[#2563EB] text-white'
                        : 'border-[#E2E8F0] bg-white text-[#475569] hover:bg-slate-50'
                    }`}
                  >
                    {pill.label} ({pill.count})
                  </button>
                );
              })}
            </div>

            {/* Structured Dropdown Filters */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="h-8 text-xs"
              >
                <option value="">All Statuses ({statusCounts.ALL})</option>
                <option value="PENDING">Pending Review ({statusCounts.PENDING})</option>
                <option value="UPLOADED">Uploaded ({statusCounts.UPLOADED})</option>
                <option value="UNDER_REVIEW">Under Review ({statusCounts.UNDER_REVIEW})</option>
                <option value="VERIFIED">Verified ({statusCounts.VERIFIED})</option>
                <option value="REUPLOAD_REQUIRED">
                  Re-upload Required ({statusCounts.REUPLOAD_REQUIRED})
                </option>
                <option value="REJECTED">Rejected ({statusCounts.REJECTED})</option>
              </Select>

              <Select
                aria-label="Filter by candidate"
                value={candidateFilter}
                onChange={(e) => setCandidateFilter(e.target.value)}
                className="h-8 text-xs"
              >
                <option value="">All Candidates ({candidateOptions.length})</option>
                {candidateOptions.map((c) => (
                  <option key={c.uid} value={c.uid}>
                    {c.candidateId} — {c.name} ({c.count})
                  </option>
                ))}
              </Select>

              <Select
                aria-label="Filter by document type"
                value={docTypeFilter}
                onChange={(e) => setDocTypeFilter(e.target.value)}
                className={`h-8 text-xs ${batchOptions.length === 0 ? 'sm:col-span-2' : ''}`}
              >
                <option value="">All Document Types ({docTypeOptions.length})</option>
                {docTypeOptions.map((title) => (
                  <option key={title} value={title}>
                    {title}
                  </option>
                ))}
              </Select>

              {batchOptions.length > 0 && (
                <Select
                  aria-label="Filter by batch"
                  value={batchFilter}
                  onChange={(e) => setBatchFilter(e.target.value)}
                  className="h-8 text-xs"
                >
                  <option value="">All Batches ({batchOptions.length})</option>
                  {batchOptions.map((batch) => (
                    <option key={batch} value={batch}>
                      {batch}
                    </option>
                  ))}
                </Select>
              )}
            </div>
          </CardHeader>
          <CardContent className="max-h-[620px] divide-y divide-[#E2E8F0] overflow-y-auto p-0">
            {isLoading ? (
              <div className="p-4">
                <Skeleton className="h-24 w-full" />
              </div>
            ) : !queue || queue.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<FileCheck className="h-6 w-6" />}
                  title="Verification queue is empty"
                  description="Candidate documents will appear here once uploaded."
                />
              </div>
            ) : filteredQueue.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<Search className="h-6 w-6" />}
                  title="No matching documents"
                  description="No uploaded documents match your active search or filter criteria."
                  action={
                    <Button size="sm" variant="outline" onClick={clearFilters}>
                      Clear Filters
                    </Button>
                  }
                />
              </div>
            ) : (
              filteredQueue.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedDocId(item.id)}
                  className={`w-full px-4 py-3 text-left text-xs transition-colors hover:bg-slate-50 ${
                    selectedDocId === item.id ? 'bg-blue-50/70' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#0F172A]">{item.title}</span>
                    <StatusBadge status={item.status} />
                  </div>
                  <p className="mt-1 text-[#64748B]">
                    {item.candidateName} ({item.candidateId})
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    v{item.currentVersion} · Uploaded {formatDateTime(item.uploadedAt)}
                    {item.batchName ? ` · ${item.batchName}` : ''}
                  </p>
                </button>
              ))
            )}
          </CardContent>
        </Card>

        {/* Split-Screen Review Panel */}
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Document Review &amp; Preview</CardTitle>
          </CardHeader>
          <CardContent>
            {!selectedDocId || !detail ? (
              <EmptyState
                title="Select a document to review"
                description="Choose any document from the verification queue on the left to inspect its preview, version history, and approve or reject."
              />
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs">
                  <div>
                    <p className="font-semibold text-[#0F172A]">{detail.document.title}</p>
                    <p className="text-[#64748B]">
                      {detail.candidate ? formatCandidateDisplayName(detail.candidate) : ''} ·{' '}
                      {detail.document.candidateId} · v{detail.document.currentVersion}
                      {detail.document.latestFileSizeBytes
                        ? ` · ${Math.max(1, Math.round(detail.document.latestFileSizeBytes / 1024))} KB`
                        : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={
                        detail.document.scanStatus === 'CLEAN'
                          ? 'success'
                          : detail.document.scanStatus === 'IMAGE_SANITIZED'
                          ? 'info'
                          : 'warning'
                      }
                    >
                      {detail.document.scanStatus === 'IMAGE_SANITIZED'
                        ? 'Image Sanitized (Re-encoded JPEG)'
                        : `AV Scan: ${detail.document.scanStatus}`}
                    </Badge>
                    {previewUrl && (
                      <a
                        href={previewUrl}
                        download={detail.document.latestFileName || 'document'}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download
                      </a>
                    )}
                  </div>
                </div>

                {/* Secure File Preview */}
                <div className="overflow-hidden rounded border border-[#E2E8F0] bg-slate-100">
                  {previewUrl ? (
                    previewType.includes('pdf') ? (
                      <iframe
                        src={previewUrl}
                        title="Document PDF Preview"
                        className="h-80 w-full bg-white"
                      />
                    ) : (
                      <img
                        src={previewUrl}
                        alt={detail.document.title}
                        className="mx-auto max-h-80 object-contain"
                      />
                    )
                  ) : (
                    <div className="flex h-48 items-center justify-center text-xs text-[#64748B]">
                      Loading secure preview...
                    </div>
                  )}
                </div>

                {/* Decision Form */}
                <div className="space-y-3 border-t border-[#E2E8F0] pt-3 text-xs">
                  <label className="block font-medium text-[#0F172A]">
                    Review Remarks (Required for Reject / Re-upload / Waive)
                  </label>
                  <Textarea
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Enter verification notes or exact correction required..."
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => void handleVerify('VERIFIED')}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Approve / Verify
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleVerify('REUPLOAD_REQUIRED')}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Request Re-upload
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => void handleVerify('REJECTED')}
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Reject
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void handleVerify('WAIVED')}
                    >
                      Waive Requirement
                    </Button>
                  </div>
                </div>

                {/* Review History */}
                {detail.verifications.length > 0 && (
                  <div className="border-t border-[#E2E8F0] pt-3 text-xs">
                    <p className="mb-2 font-semibold text-[#0F172A]">Verification History</p>
                    <div className="space-y-1.5">
                      {detail.verifications.map((v) => (
                        <div key={v.id} className="rounded bg-[#F8FAFC] px-3 py-2">
                          <span className="font-semibold">{v.decision}</span> ·{' '}
                          <span className="text-[#64748B]">{formatDateTime(v.verifiedAt)}</span>
                          {v.remarks && <p className="mt-0.5 text-[#0F172A]">{v.remarks}</p>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Add Document Requirement Dialog */}
      <Dialog
        open={reqModalOpen}
        onClose={() => setReqModalOpen(false)}
        title="Add Document Requirement"
      >
        <form onSubmit={(e) => void handleAddRequirement(e)} className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-medium">Document Type Code *</label>
            <Input
              placeholder="e.g. BONAFIDE_CERTIFICATE"
              value={newReq.documentType}
              onChange={(e) => setNewReq((r) => ({ ...r, documentType: e.target.value }))}
              required
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">Title *</label>
            <Input
              placeholder="College Bonafide Certificate"
              value={newReq.title}
              onChange={(e) => setNewReq((r) => ({ ...r, title: e.target.value }))}
              required
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">Instructions</label>
            <Textarea
              value={newReq.instructions}
              onChange={(e) => setNewReq((r) => ({ ...r, instructions: e.target.value }))}
            />
          </div>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={newReq.isMandatory}
              onChange={(e) => setNewReq((r) => ({ ...r, isMandatory: e.target.checked }))}
            />
            <span>Mandatory requirement</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setReqModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="secondary">
              Save Requirement
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
