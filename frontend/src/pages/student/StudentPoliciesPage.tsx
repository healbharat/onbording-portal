import * as React from 'react';
import type { CandidateTaskItem, PolicyAcceptanceRecord, PolicyRecord } from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ExternalLink, FileText, Lock } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiRequest } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/utils';

export function StudentPoliciesPage() {
  const queryClient = useQueryClient();
  const [selectedClauses, setSelectedClauses] = React.useState<Record<string, string[]>>({});
  const [confirmedMap, setConfirmedMap] = React.useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [dp04Unlocked, setDp04Unlocked] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['student-policies'],
    queryFn: async () =>
      (
        await apiRequest<{
          policies: PolicyRecord[];
          acceptances: PolicyAcceptanceRecord[];
        }>('/student/policies')
      ).data,
  });

  const { data: onboardingData } = useQuery({
    queryKey: ['student-onboarding'],
    queryFn: async () =>
      (await apiRequest<{ tasks: CandidateTaskItem[] }>('/student/onboarding')).data,
  });

  const taskByCode = React.useMemo(() => {
    const map = new Map<string, CandidateTaskItem>();
    for (const t of onboardingData?.tasks || []) {
      map.set(t.processCode, t);
    }
    return map;
  }, [onboardingData]);

  const policyProcessCode = (category: PolicyRecord['category']): string | null => {
    if (category === 'INTERNSHIP_GUIDELINES') return 'DP02';
    if (category === 'TERMS_AND_CONDITIONS') return 'DP03';
    if (category === 'EXIT_POLICY') return 'DP08';
    return null;
  };

  const handleAcknowledge = async (policy: PolicyRecord) => {
    setErrorMsg(null);
    setFeedback(null);
    setDp04Unlocked(false);
    try {
      await apiRequest(`/student/policies/${policy.id}/acknowledge`, {
        method: 'POST',
        body: JSON.stringify({
          acceptedClauses: selectedClauses[policy.id] || [],
          confirmed: confirmedMap[policy.id] || false,
        }),
      });
      if (policy.category === 'TERMS_AND_CONDITIONS') {
        setFeedback(`Accepted "${policy.title}" (v${policy.currentVersion}). Mandatory Document Upload (DP04) is now unlocked.`);
        setDp04Unlocked(true);
      } else {
        setFeedback(`Acknowledged "${policy.title}" (v${policy.currentVersion}).`);
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['student-policies'] }),
        queryClient.invalidateQueries({ queryKey: ['student-onboarding'] }),
        queryClient.invalidateQueries({ queryKey: ['student-documents'] }),
      ]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Acknowledgement failed');
    }
  };

  if (isLoading) return <Skeleton className="h-96 w-full" />;

  const policies = data?.policies || [];
  const acceptances = data?.acceptances || [];
  const hasTermsPolicy = policies.some((p) => p.category === 'TERMS_AND_CONDITIONS');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Company Policies & Terms (DP02 / DP03 / DP08)"
        description="Review and acknowledge Heal Bharat Services LLP guidelines, Terms & Conditions, and Exit Policies."
      />

      {!hasTermsPolicy && (
        <div className="rounded border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <p className="font-semibold">Terms &amp; Conditions Policy Pending Publication (DP03)</p>
          <p className="mt-0.5">
            Your HR administrator has not yet published the Onboarding Terms &amp; Conditions policy. Please contact HR to publish it so you can review, accept, and unlock Mandatory Document Upload (DP04).
          </p>
        </div>
      )}

      {feedback && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-[#16A34A]">
          <span>{feedback}</span>
          {dp04Unlocked && (
            <Link
              to="/student/documents"
              className="rounded bg-[#16A34A] px-3 py-1 font-medium text-white hover:bg-emerald-700"
            >
              Proceed to Document Upload (DP04) →
            </Link>
          )}
        </div>
      )}
      {errorMsg && (
        <div className="rounded border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-[#DC2626]">
          {errorMsg}
        </div>
      )}

      {policies.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-7 w-7" />}
          title="No published policies"
          description="Published company policies and Terms & Conditions will appear here."
        />
      ) : (
        <div className="space-y-5">
          {policies.map((p) => {
            const accepted = acceptances.find(
              (a) => a.policyId === p.id && a.policyVersion === p.currentVersion
            );
            const procCode = policyProcessCode(p.category);
            const task = procCode ? taskByCode.get(procCode) : undefined;
            const isLocked = task?.status === 'LOCKED';
            const checkedClauses = selectedClauses[p.id] || [];
            const allClausesChecked =
              p.clauses.length === 0 || p.clauses.every((c) => checkedClauses.includes(c));

            return (
              <Card key={p.id}>
                <CardHeader className="flex flex-row items-center justify-between">
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle>{p.title}</CardTitle>
                    <Badge variant="navy">v{p.currentVersion}</Badge>
                    <Badge variant="info">{p.category.replace(/_/g, ' ')}</Badge>
                    {accepted && <Badge variant="success">Acknowledged</Badge>}
                    {!accepted && isLocked && <Badge variant="default">Locked ({procCode})</Badge>}
                  </div>
                  <span className="text-xs text-[#64748B]">
                    Effective: {formatDate(p.effectiveDate)}
                  </span>
                </CardHeader>
                <CardContent className="space-y-4 text-xs">
                  <div className="max-h-56 overflow-y-auto whitespace-pre-wrap rounded border border-[#E2E8F0] bg-[#F8FAFC] p-4 leading-relaxed text-[#0F172A]">
                    {p.content}
                  </div>

                  {p.sourceUrl && (
                    <a
                      href={p.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#2563EB] hover:underline"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Official Company Source
                    </a>
                  )}

                  {accepted ? (
                    <div className="flex items-center gap-2 rounded border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[#16A34A]">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>
                        Acknowledged v{accepted.policyVersion} on{' '}
                        {formatDateTime(accepted.acceptedAt)}
                      </span>
                    </div>
                  ) : isLocked ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-[#475569]">
                      <div className="flex items-center gap-2">
                        <Lock className="h-4 w-4 shrink-0 text-[#64748B]" />
                        <span>
                          <strong>{procCode} is currently locked.</strong> Complete prerequisite
                          onboarding stages ({task?.dependsOn?.join(', ') || 'previous steps'})
                          before acknowledging this policy.
                        </span>
                      </div>
                      <Link
                        to="/student/onboarding"
                        className="font-medium text-[#2563EB] hover:underline"
                      >
                        Go to My Onboarding →
                      </Link>
                    </div>
                  ) : (
                    <div className="space-y-3 border-t border-[#E2E8F0] pt-3">
                      {p.clauses.map((clause) => (
                        <label key={clause} className="flex items-start gap-2">
                          <input
                            type="checkbox"
                            checked={checkedClauses.includes(clause)}
                            onChange={(e) => {
                              setSelectedClauses((prev) => ({
                                ...prev,
                                [p.id]: e.target.checked
                                  ? [...(prev[p.id] || []), clause]
                                  : (prev[p.id] || []).filter((x) => x !== clause),
                              }));
                            }}
                          />
                          <span>{clause}</span>
                        </label>
                      ))}

                      <label className="flex items-start gap-2 font-medium text-[#0F172A]">
                        <input
                          type="checkbox"
                          checked={confirmedMap[p.id] || false}
                          onChange={(e) =>
                            setConfirmedMap((prev) => ({ ...prev, [p.id]: e.target.checked }))
                          }
                        />
                        <span>
                          I have read, understood, and agree to abide by {p.title} (v
                          {p.currentVersion}).
                        </span>
                      </label>

                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={!allClausesChecked || !confirmedMap[p.id]}
                        onClick={() => void handleAcknowledge(p)}
                      >
                        Acknowledge &amp; Continue
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
