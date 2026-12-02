import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, ShieldAlert } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { CompanyFooter } from '@/components/ui/CompanyFooter';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { apiRequest } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';

interface PublicVerifyResponse {
  issuingOrganization: string;
  documentType: string;
  documentTitle: string;
  documentReference: string;
  version: number;
  issueDate: string;
  authenticityStatus: string;
}

export function VerifyDocumentPage() {
  const { token = '' } = useParams();
  const { data, isLoading, error } = useQuery({
    queryKey: ['verify-doc', token],
    queryFn: async () =>
      (await apiRequest<PublicVerifyResponse>(`/verify/document/${token}`)).data,
    enabled: Boolean(token),
  });

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC]">
      <main className="flex flex-1 items-center justify-center p-6">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>Document Authenticity Verification</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            {isLoading ? (
              <Skeleton className="h-32 w-full" />
            ) : error || !data ? (
              <div className="flex items-start gap-2.5 rounded border border-red-200 bg-red-50 p-4 text-[#DC2626]">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
                <div>
                  <p className="font-semibold">Invalid or Unknown Verification Token</p>
                  <p className="mt-1">
                    This document could not be verified against Heal Bharat Services LLP records.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center gap-2 rounded border border-emerald-200 bg-emerald-50 p-3 text-[#16A34A]">
                  <CheckCircle2 className="h-5 w-5 shrink-0" />
                  <span className="font-semibold">
                    Verified Company-Issued Record ({data.authenticityStatus})
                  </span>
                </div>
                <Row label="Issuing Organization" value={data.issuingOrganization} />
                <Row label="Document Title" value={data.documentTitle} />
                <Row label="Reference Number" value={data.documentReference} />
                <Row label="Version" value={`v${data.version}`} />
                <Row label="Issue Date" value={formatDateTime(data.issueDate)} />
                <div className="flex justify-between pt-1">
                  <span className="text-[#64748B]">Status</span>
                  <StatusBadge status={data.authenticityStatus} />
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </main>
      <CompanyFooter />
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between border-b border-slate-100 pb-2">
      <span className="text-[#64748B]">{label}</span>
      <span className="font-medium text-[#0F172A]">{value}</span>
    </div>
  );
}
