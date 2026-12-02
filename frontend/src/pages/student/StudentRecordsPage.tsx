import * as React from 'react';
import type {
  CandidateAgreementRecord,
  CandidateDocumentRecord,
  FinalDeclarationRecord,
  OfferAcceptanceRecord,
  OfferLetterData,
  OnboardingApprovalRecord,
  PolicyAcceptanceRecord,
} from '@workdesk/shared';
import { useQuery } from '@tanstack/react-query';
import { Download, FolderLock, Search } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiRequest, fetchAuthorizedBlob } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';

interface StudentRecordsPayload {
  offers: OfferLetterData[];
  offerAcceptances: OfferAcceptanceRecord[];
  policyAcceptances: PolicyAcceptanceRecord[];
  documents: CandidateDocumentRecord[];
  agreements: CandidateAgreementRecord[];
  declarations: FinalDeclarationRecord[];
  approvals: OnboardingApprovalRecord[];
}

interface RecordRow {
  id: string;
  category: 'OFFER' | 'POLICY' | 'DOCUMENT' | 'AGREEMENT' | 'ONBOARDING';
  title: string;
  version: string;
  createdAt: string;
  downloadPath?: string;
}

export function StudentRecordsPage() {
  const [search, setSearch] = React.useState('');
  const [category, setCategory] = React.useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['student-records'],
    queryFn: async () => (await apiRequest<StudentRecordsPayload>('/student/records')).data,
  });

  const rows: RecordRow[] = React.useMemo(() => {
    if (!data) return [];
    const list: RecordRow[] = [];

    for (const o of data.offers.filter((x) => x.status !== 'DRAFT')) {
      list.push({
        id: `offer-${o.id}`,
        category: 'OFFER',
        title: `Offer Letter (${o.offerReferenceNumber})`,
        version: `v${o.currentVersion} · ${o.status}`,
        createdAt: o.createdAt,
        downloadPath: o.storagePath ? '/student/offer-letter/pdf' : undefined,
      });
    }
    for (const acc of data.offerAcceptances) {
      list.push({
        id: `acc-${acc.id}`,
        category: 'OFFER',
        title: `Offer Acceptance Acknowledgement (${acc.offerReferenceNumber})`,
        version: `v${acc.offerVersion}`,
        createdAt: acc.acceptedAt,
        downloadPath: acc.acknowledgementStoragePath
          ? '/student/offer-letter/acceptance-pdf'
          : undefined,
      });
    }
    for (const p of data.policyAcceptances) {
      list.push({
        id: `pol-${p.id}`,
        category: 'POLICY',
        title: `${p.policyTitle} Acknowledgement`,
        version: `v${p.policyVersion}`,
        createdAt: p.acceptedAt,
      });
    }
    for (const d of data.documents) {
      list.push({
        id: `doc-${d.id}`,
        category: 'DOCUMENT',
        title: d.title,
        version: `v${d.currentVersion} · ${d.status}`,
        createdAt: d.uploadedAt || d.createdAt,
        downloadPath: d.latestStoragePath ? `/student/documents/${d.id}/download` : undefined,
      });
    }
    for (const a of data.agreements) {
      list.push({
        id: `agr-${a.id}`,
        category: 'AGREEMENT',
        title: `${a.title} (${a.agreementReference})`,
        version: `v${a.templateVersion} · ${a.status}`,
        createdAt: a.signedAt || a.assignedAt,
        downloadPath: a.signedPdfStoragePath ? `/student/agreements/${a.id}/pdf` : undefined,
      });
    }
    for (const app of data.approvals) {
      list.push({
        id: `app-${app.id}`,
        category: 'ONBOARDING',
        title: `Onboarding Completion Acknowledgement (${app.approvalReference})`,
        version: 'FINAL',
        createdAt: app.approvedAt,
        downloadPath: app.completionPdfStoragePath ? '/student/onboarding/completion/pdf' : undefined,
      });
    }
    return list.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }, [data]);

  const filtered = rows.filter((r) => {
    const matchesSearch = !search.trim() || r.title.toLowerCase().includes(search.toLowerCase());
    const matchesCat = !category || r.category === category;
    return matchesSearch && matchesCat;
  });

  const openDownload = async (path: string) => {
    const { url } = await fetchAuthorizedBlob(path);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  if (isLoading) return <Skeleton className="h-96 w-full" />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Records"
        description="Access your offer letters, acknowledged policies, verified documents, signed agreements, and completion records."
      />

      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-[#64748B]" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search records..."
              className="pl-8"
            />
          </div>
          <Select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-48"
          >
            <option value="">All Categories</option>
            <option value="OFFER">Offers</option>
            <option value="POLICY">Policies &amp; Terms</option>
            <option value="DOCUMENT">Documents</option>
            <option value="AGREEMENT">Agreements</option>
            <option value="ONBOARDING">Onboarding</option>
          </Select>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {filtered.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<FolderLock className="h-7 w-7" />}
                title="No records found"
                description="Your onboarding records will appear here as you complete each step."
              />
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {filtered.map((r) => (
                <div key={r.id} className="flex items-center justify-between px-5 py-3.5 text-xs">
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge variant="info">{r.category}</Badge>
                      <span className="font-semibold text-[#0F172A]">{r.title}</span>
                    </div>
                    <p className="mt-1 text-[#64748B]">
                      {r.version} · {formatDateTime(r.createdAt)}
                    </p>
                  </div>
                  {r.downloadPath && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void openDownload(r.downloadPath!)}
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
