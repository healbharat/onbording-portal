import * as React from 'react';
import type {
  CandidateAgreementRecord,
  CandidateDocumentRecord,
  CandidateTaskItem,
  FinalDeclarationRecord,
  OfferLetterData,
  OnboardingApprovalRecord,
  PolicyAcceptanceRecord,
  WorkflowAssignmentRecord,
} from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Download, PauseCircle, RotateCcw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ProgressBar, Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Textarea } from '@/components/ui/Textarea';
import { apiRequest, fetchAuthorizedBlob } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/utils';

interface CandidateOnboardingDetail {
  assignment: WorkflowAssignmentRecord | null;
  tasks: CandidateTaskItem[];
  offers: OfferLetterData[];
  documents: CandidateDocumentRecord[];
  agreements: CandidateAgreementRecord[];
  policyAcceptances: PolicyAcceptanceRecord[];
  declarations: FinalDeclarationRecord[];
  approvals: OnboardingApprovalRecord[];
}

export function CandidateOnboardingTabs({
  uid,
  tab,
}: {
  uid: string;
  tab: 'onboarding' | 'documents' | 'agreements' | 'offers';
}) {
  const queryClient = useQueryClient();
  const [remarks, setRemarks] = React.useState('');
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-candidate-onboarding', uid],
    queryFn: async () =>
      (await apiRequest<CandidateOnboardingDetail>(`/admin/onboarding/${uid}`)).data,
  });

  if (isLoading) return <Skeleton className="h-48 w-full" />;
  if (!data) return null;

  const runHrAction = async (endpoint: string, successText: string) => {
    setBusy(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      await apiRequest(`/admin/onboarding/${uid}/${endpoint}`, {
        method: 'POST',
        body: JSON.stringify({ remarks }),
      });
      setActionSuccess(successText);
      setRemarks('');
      await queryClient.invalidateQueries({ queryKey: ['admin-candidate-onboarding', uid] });
      await queryClient.invalidateQueries({ queryKey: ['admin-candidate-detail', uid] });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  const waiveTask = async (taskId: string) => {
    const reason = window.prompt('Enter mandatory reason for waiving this task:');
    if (!reason || reason.trim().length < 5) return;
    await apiRequest(`/admin/onboarding/${uid}/tasks/${taskId}/waive`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
    await queryClient.invalidateQueries({ queryKey: ['admin-candidate-onboarding', uid] });
  };

  const openProtectedPdf = async (path: string) => {
    const { url } = await fetchAuthorizedBlob(path);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  if (tab === 'onboarding') {
    const allPreDp10Done =
      data.tasks.length > 0 &&
      data.tasks
        .filter((t) => t.isMandatory && t.processCode !== 'DP10')
        .every((t) => t.status === 'COMPLETED' || t.status === 'WAIVED');

    const alreadyApproved = data.approvals.length > 0;

    return (
      <div className="space-y-5">
        {actionSuccess && (
          <div className="rounded border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-[#16A34A]">
            {actionSuccess}
          </div>
        )}
        {actionError && (
          <div className="rounded border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-[#DC2626]">
            {actionError}
          </div>
        )}

        {!data.assignment ? (
          <EmptyState
            title="No onboarding workflow assigned"
            description="Assign the DP01–DP10 workflow from the Workflow Builder to start onboarding."
            action={
              <Link to="/admin/workflows">
                <Button size="sm" variant="secondary">
                  Go to Workflow Builder
                </Button>
              </Link>
            }
          />
        ) : (
          <>
            <Card>
              <CardContent className="space-y-3 p-5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold text-[#0F172A]">
                      {data.assignment.workflowName} (v{data.assignment.workflowVersion})
                    </span>
                    <p className="text-[#64748B]">
                      Assigned: {formatDate(data.assignment.assignedAt)} · Due:{' '}
                      {formatDate(data.assignment.dueDate)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={data.assignment.status} />
                    <span className="font-semibold text-[#2563EB]">
                      {data.assignment.progressPercentage}%
                    </span>
                  </div>
                </div>
                <ProgressBar value={data.assignment.progressPercentage} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>DP01–DP10 Task Timeline</CardTitle>
              </CardHeader>
              <CardContent className="divide-y divide-[#E2E8F0] p-0">
                {data.tasks.map((t) => (
                  <div
                    key={t.id}
                    className="flex flex-col justify-between gap-2 px-5 py-3 text-xs sm:flex-row sm:items-center"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-[#10243B]">
                          {t.processCode}
                        </span>
                        <span className="font-medium text-[#0F172A]">{t.title}</span>
                        <Badge>{t.responsibleParty}</Badge>
                      </div>
                      {t.adminRemarks && (
                        <p className="mt-0.5 text-[#D97706]">Remarks: {t.adminRemarks}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={t.status} />
                      {t.status !== 'COMPLETED' && t.status !== 'WAIVED' && t.processCode !== 'DP10' && (
                        <Button size="sm" variant="ghost" onClick={() => void waiveTask(t.id)}>
                          Waive
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            {/* DP10 Final HR Approval Workspace */}
            <Card>
              <CardHeader>
                <CardTitle>DP10 — Final HR Approval &amp; Joining Confirmation</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {alreadyApproved ? (
                  <div className="rounded border border-emerald-200 bg-emerald-50 p-3.5 text-[#16A34A]">
                    <p className="font-semibold">
                      Onboarding Approved ({data.approvals[0]!.approvalReference})
                    </p>
                    <p className="mt-1">
                      Approved on {formatDateTime(data.approvals[0]!.approvedAt)} by{' '}
                      {data.approvals[0]!.approvedByUid}
                    </p>
                  </div>
                ) : (
                  <>
                    <Textarea
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      placeholder="Final HR remarks or correction instructions..."
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={!allPreDp10Done || busy}
                        onClick={() => void runHrAction('approve', 'Onboarding approved and completed!')}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Approve Onboarding (DP10)
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          void runHrAction('request-correction', 'Correction requested from candidate.')
                        }
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Request Correction
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => void runHrAction('hold', 'Onboarding placed on hold.')}
                      >
                        <PauseCircle className="h-3.5 w-3.5" />
                        Place On Hold
                      </Button>
                    </div>
                    {!allPreDp10Done && (
                      <p className="text-[11px] text-[#64748B]">
                        Approve Onboarding is disabled until all mandatory DP01–DP09 tasks are completed or waived.
                      </p>
                    )}
                  </>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>
    );
  }

  if (tab === 'documents') {
    return (
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Candidate Documents</CardTitle>
          <Link to="/admin/documents" className="text-xs font-medium text-[#2563EB] hover:underline">
            Open Verification Workspace
          </Link>
        </CardHeader>
        <CardContent className="p-0">
          {data.documents.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#64748B]">
              No documents uploaded yet.
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {data.documents.map((d) => (
                <div key={d.id} className="flex items-center justify-between px-5 py-3 text-xs">
                  <div>
                    <p className="font-semibold text-[#0F172A]">
                      {d.title} (v{d.currentVersion})
                    </p>
                    <p className="text-[#64748B]">
                      {d.latestFileName} · Uploaded {formatDateTime(d.uploadedAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={d.status} />
                    {d.latestStoragePath && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void openProtectedPdf(`/admin/documents/${d.id}/download`)}
                      >
                        <Download className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    );
  }

  if (tab === 'agreements') {
    return (
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Assigned &amp; Signed Agreements</CardTitle>
          <Link to="/admin/agreements" className="text-xs font-medium text-[#2563EB] hover:underline">
            Manage Agreements
          </Link>
        </CardHeader>
        <CardContent className="p-0">
          {data.agreements.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#64748B]">
              No agreements assigned yet.
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {data.agreements.map((a) => (
                <div key={a.id} className="flex items-center justify-between px-5 py-3 text-xs">
                  <div>
                    <p className="font-semibold text-[#0F172A]">{a.title}</p>
                    <p className="font-mono text-[11px] text-[#64748B]">
                      {a.agreementReference} · v{a.templateVersion}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={a.status} />
                    {a.signedPdfStoragePath && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void openProtectedPdf(`/admin/agreements/${a.id}/pdf`)}
                      >
                        <Download className="h-3.5 w-3.5" />
                        Signed PDF
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    );
  }

  // offers tab
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Offer Letters</CardTitle>
        <Link to="/admin/offer-letters" className="text-xs font-medium text-[#2563EB] hover:underline">
          Manage Offers
        </Link>
      </CardHeader>
      <CardContent className="p-0">
        {data.offers.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#64748B]">
            No offer letters created for this candidate yet.
          </div>
        ) : (
          <div className="divide-y divide-[#E2E8F0]">
            {data.offers.map((o) => (
              <div key={o.id} className="flex items-center justify-between px-5 py-3 text-xs">
                <div>
                  <p className="font-semibold text-[#0F172A]">
                    {o.offerReferenceNumber} (v{o.currentVersion}) — {o.designation}
                  </p>
                  <p className="text-[#64748B]">
                    Issued: {formatDate(o.issueDate)} · Expires: {formatDate(o.expiryDate)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={o.status} />
                  {o.storagePath && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void openProtectedPdf(`/admin/offer-letters/${o.id}/pdf`)}
                    >
                      <Download className="h-3.5 w-3.5" />
                      PDF
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
