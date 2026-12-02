import * as React from 'react';
import type { ExitClearanceRecord } from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, LogOut } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Textarea } from '@/components/ui/Textarea';
import { useAuth } from '@/context/AuthContext';
import { apiRequest, fetchAuthorizedBlob } from '@/lib/api';
import { formatDate } from '@/lib/utils';

export function StudentExitRequestPage() {
  const { candidate } = useAuth();
  const queryClient = useQueryClient();

  const [reason, setReason] = React.useState('');
  const [requestedExitDate, setRequestedExitDate] = React.useState(
    new Date().toISOString().slice(0, 10)
  );
  const [explanation, setExplanation] = React.useState('');
  const [pendingResponsibilities, setPendingResponsibilities] = React.useState('');
  const [handoverDetails, setHandoverDetails] = React.useState('');
  const [declarationAccepted, setDeclarationAccepted] = React.useState(false);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const { data: requests, isLoading } = useQuery({
    queryKey: ['student-exit-requests'],
    queryFn: async () => (await apiRequest<ExitClearanceRecord[]>('/student/exit-request')).data,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    try {
      await apiRequest('/student/exit-request', {
        method: 'POST',
        body: JSON.stringify({
          reason,
          requestedExitDate,
          explanation,
          pendingResponsibilities,
          handoverDetails,
          declarationAccepted,
        }),
      });
      setFeedback('Formal exit/withdrawal request submitted.');
      setReason('');
      setExplanation('');
      setPendingResponsibilities('');
      setHandoverDetails('');
      setDeclarationAccepted(false);
      await queryClient.invalidateQueries({ queryKey: ['student-exit-requests'] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to submit exit request');
    }
  };

  const downloadAck = async (id: string) => {
    const { url } = await fetchAuthorizedBlob(`/student/exit-request/${id}/pdf`);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  if (isLoading) return <Skeleton className="h-96 w-full" />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Exit & Formal Withdrawal Request"
        description={`Candidate ID: ${candidate?.candidateId || '—'} · Submit a formal withdrawal or exit handover request.`}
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
        <CardHeader>
          <CardTitle>Submit Exit / Withdrawal Request</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void handleSubmit(e)} className="grid gap-4 text-xs sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium">Reason for Withdrawal *</label>
              <Input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Academic commitments"
                required
              />
            </div>
            <div>
              <label className="mb-1 block font-medium">Requested Exit Date *</label>
              <Input
                type="date"
                value={requestedExitDate}
                onChange={(e) => setRequestedExitDate(e.target.value)}
                required
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block font-medium">Pending Assigned Responsibilities</label>
              <Textarea
                value={pendingResponsibilities}
                onChange={(e) => setPendingResponsibilities(e.target.value)}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block font-medium">Handover Information</label>
              <Textarea
                value={handoverDetails}
                onChange={(e) => setHandoverDetails(e.target.value)}
                placeholder="Links to repositories, documentation, or task handover notes..."
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block font-medium">Additional Explanation</label>
              <Textarea
                value={explanation}
                onChange={(e) => setExplanation(e.target.value)}
              />
            </div>
            <label className="flex items-start gap-2 sm:col-span-2">
              <input
                type="checkbox"
                checked={declarationAccepted}
                onChange={(e) => setDeclarationAccepted(e.target.checked)}
              />
              <span>
                I confirm that I am submitting this formal exit/withdrawal request voluntarily and have provided accurate handover details.
              </span>
            </label>
            <div className="sm:col-span-2">
              <Button type="submit" variant="danger" size="sm" disabled={!declarationAccepted}>
                <LogOut className="h-3.5 w-3.5" />
                Submit Formal Exit Request
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Exit Request History</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {!requests || requests.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#64748B]">
              No exit requests submitted.
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {requests.map((r) => (
                <div key={r.id} className="flex items-center justify-between px-5 py-3.5 text-xs">
                  <div>
                    <p className="font-semibold text-[#0F172A]">{r.reason}</p>
                    <p className="text-[#64748B]">
                      Requested: {formatDate(r.requestedExitDate)} · Effective:{' '}
                      {formatDate(r.effectiveExitDate)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={r.status} />
                    {r.acknowledgementPdfPath && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void downloadAck(r.id)}
                      >
                        <Download className="h-3.5 w-3.5" />
                        Acknowledgement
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
