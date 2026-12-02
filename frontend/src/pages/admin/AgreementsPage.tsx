import * as React from 'react';
import {
  AGREEMENT_TYPES,
  type AgreementTemplateRecord,
  type CandidateAgreementRecord,
} from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Download, FileSignature, Plus, Send } from 'lucide-react';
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

export function AgreementsPage() {
  const queryClient = useQueryClient();
  const [modalOpen, setModalOpen] = React.useState(false);
  const [assignTpl, setAssignTpl] = React.useState<AgreementTemplateRecord | null>(null);
  const [assignUid, setAssignUid] = React.useState('');

  const [title, setTitle] = React.useState('');
  const [agreementType, setAgreementType] = React.useState<string>('NDA');
  const [referencePrefix, setReferencePrefix] = React.useState('HB-NDA');
  const [content, setContent] = React.useState('');
  const [clausesText, setClausesText] = React.useState('');
  const [feedback, setFeedback] = React.useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-agreements'],
    queryFn: async () =>
      (
        await apiRequest<{
          templates: AgreementTemplateRecord[];
          assignedAgreements: CandidateAgreementRecord[];
        }>('/admin/agreements')
      ).data,
  });

  const { data: candidates } = useQuery({
    queryKey: ['admin-candidates-brief'],
    queryFn: async () =>
      (await apiRequest<Array<{ uid: string; candidateId: string; displayName: string }>>('/admin/candidates?limit=100')).data,
  });

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/admin/agreements/templates', {
      method: 'POST',
      body: JSON.stringify({
        title,
        agreementType,
        referencePrefix,
        content,
        clauses: clausesText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
      }),
    });
    setModalOpen(false);
    setFeedback('Agreement template draft created.');
    await queryClient.invalidateQueries({ queryKey: ['admin-agreements'] });
  };

  const publishTemplate = async (id: string) => {
    await apiRequest(`/admin/agreements/templates/${id}/publish`, { method: 'POST' });
    setFeedback('Agreement template published.');
    await queryClient.invalidateQueries({ queryKey: ['admin-agreements'] });
  };

  const handleAssign = async () => {
    if (!assignTpl || !assignUid) return;
    await apiRequest(`/admin/agreements/templates/${assignTpl.id}/assign`, {
      method: 'POST',
      body: JSON.stringify({ candidateUid: assignUid }),
    });
    setAssignTpl(null);
    setAssignUid('');
    setFeedback('Agreement assigned to candidate.');
    await queryClient.invalidateQueries({ queryKey: ['admin-agreements'] });
  };

  const openSignedPdf = async (agrId: string) => {
    const { url } = await fetchAuthorizedBlob(`/admin/agreements/${agrId}/pdf`);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Agreements & NDAs (DP06 / DP07)"
        description="Manage NDA and Internship Agreement templates, assign them to candidates, and inspect signed PDFs."
        breadcrumbs={[
          { label: 'Dashboard', to: '/admin/dashboard' },
          { label: 'Agreements & Signatures' },
        ]}
        actions={
          <Button variant="secondary" size="sm" onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Create Agreement Template
          </Button>
        }
      />

      {feedback && (
        <div className="rounded border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-[#16A34A]">
          {feedback}
        </div>
      )}

      {isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : (
        <div className="space-y-6">
          {/* Templates */}
          <Card>
            <CardHeader>
              <CardTitle>Agreement Templates</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {!data?.templates || data.templates.length === 0 ? (
                <EmptyState
                  icon={<FileSignature className="h-6 w-6" />}
                  title="No agreement templates"
                  description="Create an NDA or Internship Agreement template using approved company legal text."
                />
              ) : (
                data.templates.map((t) => (
                  <div
                    key={t.id}
                    className="flex flex-col justify-between gap-3 rounded border border-[#E2E8F0] p-4 sm:flex-row sm:items-center"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[#0F172A]">{t.title}</span>
                        <Badge variant="navy">v{t.currentVersion}</Badge>
                        <Badge variant="info">{t.agreementType.replace(/_/g, ' ')}</Badge>
                        <StatusBadge status={t.status} />
                      </div>
                      <p className="mt-1 text-xs text-[#64748B]">
                        Prefix: {t.referencePrefix} · {t.clauses.length} clauses
                      </p>
                    </div>
                    <div className="flex gap-2">
                      {t.status === 'DRAFT' && (
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => void publishTemplate(t.id)}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Publish
                        </Button>
                      )}
                      {t.status === 'PUBLISHED' && (
                        <Button size="sm" variant="secondary" onClick={() => setAssignTpl(t)}>
                          <Send className="h-3.5 w-3.5" />
                          Assign to Candidate
                        </Button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* Assigned Agreements */}
          <Card>
            <CardHeader>
              <CardTitle>Assigned &amp; Signed Agreements</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {!data?.assignedAgreements || data.assignedAgreements.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#64748B]">
                  No agreements assigned to candidates yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase text-[#64748B]">
                      <tr>
                        <th className="px-4 py-3">Reference</th>
                        <th className="px-4 py-3">Title</th>
                        <th className="px-4 py-3">Candidate ID</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Signed At</th>
                        <th className="px-4 py-3 text-right">PDF</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {data.assignedAgreements.map((a) => (
                        <tr key={a.id}>
                          <td className="px-4 py-3 font-mono font-medium">{a.agreementReference}</td>
                          <td className="px-4 py-3 font-medium text-[#0F172A]">{a.title}</td>
                          <td className="px-4 py-3 font-mono">{a.candidateId}</td>
                          <td className="px-4 py-3">
                            <StatusBadge status={a.status} />
                          </td>
                          <td className="px-4 py-3 text-[#64748B]">{formatDateTime(a.signedAt)}</td>
                          <td className="px-4 py-3 text-right">
                            {a.signedPdfStoragePath ? (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => void openSignedPdf(a.id)}
                              >
                                <Download className="h-3.5 w-3.5" />
                                Signed PDF
                              </Button>
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Create Template Dialog */}
      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Create Agreement Template"
        className="max-h-[90vh] max-w-2xl overflow-y-auto"
      >
        <form onSubmit={(e) => void handleCreateTemplate(e)} className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-medium">Title *</label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} required />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium">Type *</label>
              <Select value={agreementType} onChange={(e) => setAgreementType(e.target.value)}>
                {AGREEMENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t.replace(/_/g, ' ')}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="mb-1 block font-medium">Reference Prefix</label>
              <Input
                value={referencePrefix}
                onChange={(e) => setReferencePrefix(e.target.value)}
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-medium">
              Approved Agreement Content * (Variables: {'{{candidateFullName}}'}, {'{{candidateId}}'}, {'{{designation}}'}, {'{{department}}'}, {'{{companyLegalName}}'})
            </label>
            <Textarea
              className="min-h-[150px]"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">Mandatory Clauses (one per line)</label>
            <Textarea value={clausesText} onChange={(e) => setClausesText(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="secondary">
              Save Template
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Assign Agreement Dialog */}
      <Dialog
        open={Boolean(assignTpl)}
        onClose={() => setAssignTpl(null)}
        title={`Assign ${assignTpl?.title || ''}`}
      >
        <div className="space-y-4 text-xs">
          <Select value={assignUid} onChange={(e) => setAssignUid(e.target.value)}>
            <option value="">Select Candidate</option>
            {candidates?.map((c) => (
              <option key={c.uid} value={c.uid}>
                {c.candidateId} — {c.displayName}
              </option>
            ))}
          </Select>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAssignTpl(null)}>
              Cancel
            </Button>
            <Button variant="secondary" disabled={!assignUid} onClick={() => void handleAssign()}>
              Assign Agreement
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
