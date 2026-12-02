import * as React from 'react';
import type { OfferAcceptanceRecord, OfferLetterData } from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, CheckCircle2, Download, XCircle } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Textarea } from '@/components/ui/Textarea';
import { apiRequest, fetchAuthorizedBlob } from '@/lib/api';
import { formatDate } from '@/lib/utils';

export function StudentOfferLetterPage() {
  const queryClient = useQueryClient();
  const [pdfUrl, setPdfUrl] = React.useState<string | null>(null);
  const [acknowledged, setAcknowledged] = React.useState(false);
  const [declineOpen, setDeclineOpen] = React.useState(false);
  const [declineReason, setDeclineReason] = React.useState('');
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['student-offer-letter'],
    queryFn: async () =>
      (
        await apiRequest<{
          offer: OfferLetterData | null;
          history: OfferLetterData[];
          acceptances: OfferAcceptanceRecord[];
        }>('/student/offer-letter')
      ).data,
  });

  React.useEffect(() => {
    if (!data?.offer) return;
    let active = true;
    fetchAuthorizedBlob('/student/offer-letter/pdf')
      .then(({ url }) => {
        if (active) setPdfUrl(url);
      })
      .catch(() => null);
    return () => {
      active = false;
    };
  }, [data?.offer]);

  const handleAccept = async () => {
    if (!data?.offer) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await apiRequest(`/student/offer-letter/${data.offer.id}/respond`, {
        method: 'POST',
        body: JSON.stringify({
          decision: 'ACCEPTED',
          acknowledgedContents: acknowledged,
        }),
      });
      setFeedback('Offer letter accepted! DP01 is now complete.');
      await queryClient.invalidateQueries({ queryKey: ['student-offer-letter'] });
      await queryClient.invalidateQueries({ queryKey: ['student-onboarding'] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to accept offer');
    } finally {
      setBusy(false);
    }
  };

  const handleDecline = async () => {
    if (!data?.offer) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await apiRequest(`/student/offer-letter/${data.offer.id}/respond`, {
        method: 'POST',
        body: JSON.stringify({
          decision: 'DECLINED',
          declineReason,
        }),
      });
      setDeclineOpen(false);
      setFeedback('Offer letter declined.');
      await queryClient.invalidateQueries({ queryKey: ['student-offer-letter'] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to decline offer');
    } finally {
      setBusy(false);
    }
  };

  const downloadAcceptanceAck = async () => {
    const { url } = await fetchAuthorizedBlob('/student/offer-letter/acceptance-pdf');
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  if (isLoading) return <Skeleton className="h-96 w-full" />;

  const offer = data?.offer;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Offer Letter (DP01)"
        description="Review your official internship offer letter and submit your response."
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

      {!offer ? (
        <EmptyState
          icon={<Award className="h-7 w-7" />}
          title="No offer letter issued yet"
          description="Your HR administrator will issue your offer letter shortly."
        />
      ) : (
        <div className="space-y-5">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div className="flex items-center gap-2">
                <CardTitle>{offer.offerReferenceNumber}</CardTitle>
                <Badge>v{offer.currentVersion}</Badge>
                <StatusBadge status={offer.status} />
              </div>
              {pdfUrl && (
                <a
                  href={pdfUrl}
                  download={`${offer.offerReferenceNumber}.pdf`}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2563EB] hover:underline"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Offer PDF
                </a>
              )}
            </CardHeader>
            <CardContent className="grid gap-3 text-xs sm:grid-cols-3">
              <div>
                <p className="text-[#64748B]">Designation</p>
                <p className="font-semibold text-[#0F172A]">{offer.designation}</p>
              </div>
              <div>
                <p className="text-[#64748B]">Duration</p>
                <p className="font-semibold text-[#0F172A]">
                  {formatDate(offer.internshipStartDate)} → {formatDate(offer.internshipEndDate)}
                </p>
              </div>
              <div>
                <p className="text-[#64748B]">Valid Until</p>
                <p className="font-semibold text-[#0F172A]">{formatDate(offer.expiryDate)}</p>
              </div>
            </CardContent>
          </Card>

          {pdfUrl && (
            <Card>
              <CardContent className="p-0">
                <iframe src={pdfUrl} title="Offer Letter PDF" className="h-[520px] w-full" />
              </CardContent>
            </Card>
          )}

          {['ISSUED', 'VIEWED'].includes(offer.status) && (
            <Card>
              <CardContent className="space-y-4 p-5 text-xs">
                <label className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={acknowledged}
                    onChange={(e) => setAcknowledged(e.target.checked)}
                    className="mt-0.5 h-4 w-4"
                  />
                  <span>
                    I have read and understood the terms, internship schedule, and conditions in this offer letter ({offer.offerReferenceNumber}).
                  </span>
                </label>

                <div className="flex flex-wrap gap-3">
                  <Button
                    variant="secondary"
                    disabled={!acknowledged || busy}
                    onClick={() => void handleAccept()}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Accept Offer
                  </Button>
                  <Button
                    variant="danger"
                    disabled={busy}
                    onClick={() => setDeclineOpen(true)}
                  >
                    <XCircle className="h-4 w-4" />
                    Decline Offer
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {offer.status === 'ACCEPTED' && (
            <Card className="border-emerald-200 bg-emerald-50/40">
              <CardContent className="flex items-center justify-between p-4 text-xs">
                <span className="font-semibold text-[#16A34A]">
                  You accepted this offer letter on {formatDate(offer.respondedAt)}.
                </span>
                <Button size="sm" variant="outline" onClick={() => void downloadAcceptanceAck()}>
                  <Download className="h-3.5 w-3.5" />
                  Acceptance Acknowledgement PDF
                </Button>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      <Dialog
        open={declineOpen}
        onClose={() => setDeclineOpen(false)}
        title="Decline Offer Letter"
        description="Declining an offer will stop your active onboarding workflow and notify HR."
      >
        <div className="space-y-4 text-xs">
          <div>
            <label className="mb-1 block font-medium">Reason for Declining (Optional)</label>
            <Textarea
              value={declineReason}
              onChange={(e) => setDeclineReason(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeclineOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" loading={busy} onClick={() => void handleDecline()}>
              Confirm Decline
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
