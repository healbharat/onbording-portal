import * as React from 'react';
import type { ExportJobRecord } from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Download, Folder, FolderLock, Search } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { apiRequest, fetchAuthorizedBlob } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';

interface VaultRow {
  uid: string;
  candidateId: string;
  displayName: string;
  email: string;
  departmentName: string;
  batchName: string;
  onboardingStatus: string;
  createdAt: string;
}

export function AdminRecordsVaultPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = React.useState('');
  const [selectedUids, setSelectedUids] = React.useState<string[]>([]);
  const [activeUid, setActiveUid] = React.useState<string | null>(null);
  const [exporting, setExporting] = React.useState(false);
  const [feedback, setFeedback] = React.useState<string | null>(null);

  const { data: candidates, isLoading } = useQuery({
    queryKey: ['admin-vault-candidates', search],
    queryFn: async () => {
      const q = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
      return (await apiRequest<VaultRow[]>(`/admin/records${q}`)).data;
    },
  });

  const { data: exportsList } = useQuery({
    queryKey: ['admin-vault-exports'],
    queryFn: async () => (await apiRequest<ExportJobRecord[]>('/admin/records/exports')).data,
  });

  const { data: candidateFolder } = useQuery({
    queryKey: ['admin-vault-folder', activeUid],
    queryFn: async () =>
      (await apiRequest<Record<string, unknown>>(`/admin/records/${activeUid}`)).data,
    enabled: Boolean(activeUid),
  });

  const triggerExport = async (uids: string[]) => {
    if (uids.length === 0) return;
    setExporting(true);
    setFeedback(null);
    try {
      await apiRequest('/admin/records/export', {
        method: 'POST',
        body: JSON.stringify({ candidateUids: uids }),
      });
      setFeedback(`ZIP export created for ${uids.length} candidate(s).`);
      await queryClient.invalidateQueries({ queryKey: ['admin-vault-exports'] });
    } finally {
      setExporting(false);
    }
  };

  const downloadZip = async (jobId: string) => {
    const { url } = await fetchAuthorizedBlob(`/admin/records/exports/${jobId}/download`);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Digital Records Vault"
        description="Organized 8-folder candidate digital archive with authorized ZIP exports and integrity verification."
        breadcrumbs={[
          { label: 'Dashboard', to: '/admin/dashboard' },
          { label: 'Digital Records Vault' },
        ]}
        actions={
          <Button
            variant="secondary"
            size="sm"
            disabled={selectedUids.length === 0 || exporting}
            loading={exporting}
            onClick={() => void triggerExport(selectedUids)}
          >
            <Archive className="h-4 w-4" />
            Export Selected ZIP ({selectedUids.length})
          </Button>
        }
      />

      {feedback && (
        <div className="rounded border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-[#16A34A]">
          {feedback}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Candidate Directory */}
        <Card className="lg:col-span-5">
          <CardHeader className="space-y-2">
            <CardTitle>Candidate Archives</CardTitle>
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-[#64748B]" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by ID, name, or email..."
                className="pl-8"
              />
            </div>
          </CardHeader>
          <CardContent className="max-h-[520px] divide-y divide-[#E2E8F0] overflow-y-auto p-0">
            {isLoading ? (
              <div className="p-4">
                <Skeleton className="h-24 w-full" />
              </div>
            ) : !candidates || candidates.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<FolderLock className="h-6 w-6" />}
                  title="No candidate records"
                  description="Candidate folders appear here once accounts are provisioned."
                />
              </div>
            ) : (
              candidates.map((c) => (
                <div
                  key={c.uid}
                  className={`flex items-center justify-between px-4 py-3 text-xs hover:bg-slate-50 ${
                    activeUid === c.uid ? 'bg-blue-50/70' : ''
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={selectedUids.includes(c.uid)}
                      onChange={() =>
                        setSelectedUids((prev) =>
                          prev.includes(c.uid)
                            ? prev.filter((id) => id !== c.uid)
                            : [...prev, c.uid]
                        )
                      }
                    />
                    <button
                      type="button"
                      onClick={() => setActiveUid(c.uid)}
                      className="text-left"
                    >
                      <p className="font-semibold text-[#0F172A]">{c.displayName}</p>
                      <p className="font-mono text-[11px] text-[#64748B]">{c.candidateId}</p>
                    </button>
                  </div>
                  <StatusBadge status={c.onboardingStatus} />
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* 8-Folder Candidate Inspector */}
        <Card className="lg:col-span-7">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Candidate 8-Folder Structure</CardTitle>
            {activeUid && (
              <Button
                size="sm"
                variant="outline"
                disabled={exporting}
                onClick={() => void triggerExport([activeUid])}
              >
                <Download className="h-3.5 w-3.5" />
                Export Candidate ZIP
              </Button>
            )}
          </CardHeader>
          <CardContent>
            {!activeUid || !candidateFolder ? (
              <EmptyState
                title="Select a candidate"
                description="Choose a candidate on the left to inspect their 8 digital record folders."
              />
            ) : (
              <div className="grid gap-3 text-xs sm:grid-cols-2">
                {[
                  { label: '01 – Candidate Profile', key: 'folder01Profile' },
                  { label: '02 – Offer Letters', key: 'folder02Offers' },
                  { label: '03 – Uploaded Documents', key: 'folder03Documents' },
                  { label: '04 – Verification Records', key: 'folder04Verifications' },
                  { label: '05 – Company Policies', key: 'folder05Policies' },
                  { label: '06 – Signed Agreements', key: 'folder06Agreements' },
                  { label: '07 – Final Onboarding', key: 'folder07FinalOnboarding' },
                  { label: '08 – Exit & Clearance', key: 'folder08ExitClearance' },
                ].map((f) => {
                  const val = candidateFolder[f.key];
                  const count = Array.isArray(val)
                    ? val.length
                    : val && typeof val === 'object'
                    ? Object.keys(val).length
                    : 0;
                  return (
                    <div
                      key={f.key}
                      className="flex items-center justify-between rounded border border-[#E2E8F0] bg-[#F8FAFC] p-3"
                    >
                      <div className="flex items-center gap-2">
                        <Folder className="h-4 w-4 text-[#2563EB]" />
                        <span className="font-medium text-[#0F172A]">{f.label}</span>
                      </div>
                      <Badge>{count} item(s)</Badge>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Export Activity History */}
      <Card>
        <CardHeader>
          <CardTitle>Export Activity &amp; Archive Downloads (24h Expiry)</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {!exportsList || exportsList.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#64748B]">No exports generated yet.</div>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {exportsList.map((job) => (
                <div
                  key={job.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#0F172A]">
                      {job.exportType} ({job.candidateUids.length} candidate(s))
                    </p>
                    <p className="font-mono text-[11px] text-[#64748B]">
                      Created {formatDateTime(job.createdAt)} · Expires{' '}
                      {formatDateTime(job.expiresAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={job.status} />
                    {job.status === 'COMPLETED' && (
                      <Button size="sm" variant="outline" onClick={() => void downloadZip(job.id)}>
                        <Download className="h-3.5 w-3.5" />
                        Download ZIP
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
