import * as React from 'react';
import type { CandidateAgreementRecord, SignatureEvidenceRecord } from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Download, Eraser, FileSignature, PenTool } from 'lucide-react';
import { StepLockGuard } from '@/components/student/StepLockGuard';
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

export function StudentAgreementsPage() {
  return (
    <StepLockGuard step="DP06">
      <StudentAgreementsContent />
    </StepLockGuard>
  );
}

function StudentAgreementsContent() {
  const queryClient = useQueryClient();
  const [activeAgr, setActiveAgr] = React.useState<CandidateAgreementRecord | null>(null);
  const [method, setMethod] = React.useState<'TYPED_NAME' | 'DRAWN_CANVAS'>('TYPED_NAME');
  const [typedName, setTypedName] = React.useState('');
  const [acceptedClauses, setAcceptedClauses] = React.useState<string[]>([]);
  const [confirmed, setConfirmed] = React.useState(false);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = React.useRef(false);

  const { data, isLoading } = useQuery({
    queryKey: ['student-agreements'],
    queryFn: async () =>
      (
        await apiRequest<{
          agreements: CandidateAgreementRecord[];
          signatures: SignatureEvidenceRecord[];
        }>('/student/agreements')
      ).data,
  });

  const startDraw = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    ctx.beginPath();
    ctx.moveTo(e.clientX - rect.left, e.clientY - rect.top);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#10243B';
    isDrawingRef.current = true;
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const rect = canvasRef.current.getBoundingClientRect();
    ctx.lineTo(e.clientX - rect.left, e.clientY - rect.top);
    ctx.stroke();
  };

  const endDraw = () => {
    isDrawingRef.current = false;
  };

  const clearCanvas = () => {
    if (!canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
  };

  const handleSign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAgr) return;
    setErrorMsg(null);
    setFeedback(null);

    const signatureValue =
      method === 'DRAWN_CANVAS'
        ? canvasRef.current?.toDataURL('image/png') || ''
        : typedName.trim();

    if (!signatureValue || signatureValue.length < 2) {
      setErrorMsg('Please provide your electronic signature before submitting.');
      return;
    }

    setBusy(true);
    try {
      await apiRequest(`/student/agreements/${activeAgr.id}/sign`, {
        method: 'POST',
        body: JSON.stringify({
          signatureMethod: method,
          signatureValue,
          acceptedClauses,
          signingDeclaration:
            'I electronically acknowledge and sign this agreement of my own free will.',
          confirmed,
        }),
      });
      setFeedback(`Successfully signed ${activeAgr.title} (${activeAgr.agreementReference}).`);
      setActiveAgr(null);
      setTypedName('');
      setAcceptedClauses([]);
      setConfirmed(false);
      await queryClient.invalidateQueries({ queryKey: ['student-agreements'] });
      await queryClient.invalidateQueries({ queryKey: ['student-onboarding'] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Signing failed');
    } finally {
      setBusy(false);
    }
  };

  const downloadSignedPdf = async (agrId: string) => {
    const { url } = await fetchAuthorizedBlob(`/student/agreements/${agrId}/pdf`);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  if (isLoading) return <Skeleton className="h-96 w-full" />;

  const agreements = data?.agreements || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Agreements & NDAs (DP06 / DP07)"
        description="Review assigned agreements, acknowledge mandatory clauses, and sign electronically."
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

      {agreements.length === 0 ? (
        <EmptyState
          icon={<FileSignature className="h-7 w-7" />}
          title="No agreements assigned"
          description="Your NDA and Internship Agreement will appear here once assigned by HR."
        />
      ) : (
        <div className="grid gap-4">
          {agreements.map((agr) => (
            <Card key={agr.id}>
              <CardContent className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[#0F172A]">{agr.title}</span>
                    <Badge variant="navy">v{agr.templateVersion}</Badge>
                    <StatusBadge status={agr.status} />
                  </div>
                  <p className="mt-1 font-mono text-xs text-[#64748B]">
                    Ref: {agr.agreementReference}
                  </p>
                  {agr.signedAt && (
                    <p className="mt-0.5 text-[11px] text-[#16A34A]">
                      Signed on {formatDateTime(agr.signedAt)}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {agr.status === 'PENDING' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setActiveAgr(agr);
                        setAcceptedClauses([]);
                        setConfirmed(false);
                        setErrorMsg(null);
                      }}
                    >
                      <PenTool className="h-3.5 w-3.5" />
                      Review &amp; Sign
                    </Button>
                  )}
                  {agr.status === 'SIGNED' && agr.signedPdfStoragePath && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void downloadSignedPdf(agr.id)}
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download Signed PDF
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Signing Workspace */}
      {activeAgr && (
        <Card>
          <CardHeader>
            <CardTitle>
              Sign Agreement: {activeAgr.title} ({activeAgr.agreementReference})
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handleSign(e)} className="space-y-4 text-xs">
              <div className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded border border-[#E2E8F0] bg-[#F8FAFC] p-4 leading-relaxed text-[#0F172A]">
                {activeAgr.renderedContent}
              </div>

              {activeAgr.clauses.length > 0 && (
                <div className="space-y-2 rounded border border-[#E2E8F0] p-3">
                  <p className="font-semibold text-[#0F172A]">Mandatory Clause Acknowledgements</p>
                  {activeAgr.clauses.map((c) => (
                    <label key={c} className="flex items-start gap-2">
                      <input
                        type="checkbox"
                        checked={acceptedClauses.includes(c)}
                        onChange={(e) =>
                          setAcceptedClauses((prev) =>
                            e.target.checked ? [...prev, c] : prev.filter((x) => x !== c)
                          )
                        }
                      />
                      <span>{c}</span>
                    </label>
                  ))}
                </div>
              )}

              <div className="space-y-3 rounded border border-[#E2E8F0] p-4">
                <div className="flex items-center gap-4">
                  <span className="font-semibold text-[#0F172A]">Signature Method:</span>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="radio"
                      checked={method === 'TYPED_NAME'}
                      onChange={() => setMethod('TYPED_NAME')}
                    />
                    Typed Legal Name
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="radio"
                      checked={method === 'DRAWN_CANVAS'}
                      onChange={() => setMethod('DRAWN_CANVAS')}
                    />
                    Draw Signature
                  </label>
                </div>

                {method === 'TYPED_NAME' ? (
                  <div>
                    <label className="mb-1 block font-medium">Type Full Legal Name *</label>
                    <Input
                      value={typedName}
                      onChange={(e) => setTypedName(e.target.value)}
                      placeholder="Enter your full legal name"
                      required
                    />
                    {typedName && (
                      <p className="mt-2 font-serif text-lg italic text-[#10243B]">
                        Preview: {typedName}
                      </p>
                    )}
                  </div>
                ) : (
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <span className="font-medium">Draw your signature below:</span>
                      <Button type="button" size="sm" variant="ghost" onClick={clearCanvas}>
                        <Eraser className="h-3.5 w-3.5" />
                        Clear
                      </Button>
                    </div>
                    <canvas
                      ref={canvasRef}
                      width={420}
                      height={120}
                      onMouseDown={startDraw}
                      onMouseMove={draw}
                      onMouseUp={endDraw}
                      onMouseLeave={endDraw}
                      className="cursor-crosshair rounded border border-[#CBD5E1] bg-white"
                    />
                  </div>
                )}

                <label className="flex items-start gap-2 pt-2 font-medium text-[#0F172A]">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                  />
                  <span>
                    I confirm my electronic acknowledgement and signing intent. (This is an electronic acknowledgement record, not a licensed government eSign certificate.)
                  </span>
                </label>
              </div>

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setActiveAgr(null)}>
                  Cancel
                </Button>
                <Button type="submit" variant="secondary" loading={busy} disabled={!confirmed}>
                  <CheckCircle2 className="h-4 w-4" />
                  Submit Signed Agreement
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
