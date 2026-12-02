import * as React from 'react';
import { POLICY_CATEGORIES, type PolicyRecord } from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, CheckCircle2, FileText, Plus } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Textarea } from '@/components/ui/Textarea';
import { apiRequest } from '@/lib/api';
import { formatDate } from '@/lib/utils';

export function PoliciesPage() {
  const queryClient = useQueryClient();
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<PolicyRecord | null>(null);
  const [title, setTitle] = React.useState('');
  const [category, setCategory] = React.useState<string>('INTERNSHIP_GUIDELINES');
  const [effectiveDate, setEffectiveDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [sourceUrl, setSourceUrl] = React.useState('https://healbharatservices.com');
  const [content, setContent] = React.useState('');
  const [clausesText, setClausesText] = React.useState('');
  const [feedback, setFeedback] = React.useState<string | null>(null);

  const { data: policies, isLoading } = useQuery({
    queryKey: ['admin-policies'],
    queryFn: async () => (await apiRequest<PolicyRecord[]>('/admin/policies')).data,
  });

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setCategory('INTERNSHIP_GUIDELINES');
    setEffectiveDate(new Date().toISOString().slice(0, 10));
    setSourceUrl('https://healbharatservices.com');
    setContent('');
    setClausesText('');
    setModalOpen(true);
  };

  const openCreateTermsDraft = () => {
    setEditing(null);
    setTitle('Heal Bharat Services LLP – Onboarding Terms & Conditions');
    setCategory('TERMS_AND_CONDITIONS');
    setEffectiveDate(new Date().toISOString().slice(0, 10));
    setSourceUrl('https://healbharatservices.com');
    setContent(
      '1. Scope & Engagement: This internship/training engagement with Heal Bharat Services LLP (ACR-1569) follows a structured performance-based evaluation model.\n\n' +
        '2. Confidentiality & IP: All proprietary code, client information, internal portals, and project deliverables created during the engagement remain the confidential property of Heal Bharat Services LLP.\n\n' +
        '3. Code of Conduct: Candidates must maintain professional discipline, active communication on official channels, and submit only authentic documents.\n\n' +
        '4. Evaluation & Certification: Stipend, incentives, certificates, and future opportunities are subject to task completion quality, attendance, and supervisor evaluation.'
    );
    setClausesText(
      'I have read and understood the Heal Bharat Services LLP Onboarding Terms & Conditions.\n' +
        'I agree to maintain strict confidentiality and professional conduct throughout my engagement.\n' +
        'I understand this program follows a performance-based evaluation model.'
    );
    setModalOpen(true);
  };

  const openEdit = (p: PolicyRecord) => {
    setEditing(p);
    setTitle(p.title);
    setCategory(p.category);
    setEffectiveDate(p.effectiveDate);
    setSourceUrl(p.sourceUrl || '');
    setContent(p.content);
    setClausesText(p.clauses.join('\n'));
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      title,
      category,
      effectiveDate,
      sourceUrl,
      content,
      clauses: clausesText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
    };
    if (editing) {
      await apiRequest(`/admin/policies/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
    } else {
      await apiRequest('/admin/policies', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }
    setModalOpen(false);
    setFeedback('Policy saved.');
    await queryClient.invalidateQueries({ queryKey: ['admin-policies'] });
  };

  const publishPolicy = async (id: string) => {
    await apiRequest(`/admin/policies/${id}/publish`, { method: 'POST' });
    setFeedback('Policy published.');
    await queryClient.invalidateQueries({ queryKey: ['admin-policies'] });
  };

  const archivePolicy = async (id: string) => {
    await apiRequest(`/admin/policies/${id}/archive`, { method: 'POST' });
    await queryClient.invalidateQueries({ queryKey: ['admin-policies'] });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Company Policies & Terms (DP02 / DP03 / DP08)"
        description="Manage versioned company guidelines, Terms & Conditions, and internship exit policies."
        breadcrumbs={[
          { label: 'Dashboard', to: '/admin/dashboard' },
          { label: 'Company Policies' },
        ]}
        actions={
          <Button variant="secondary" size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Create Policy / Terms
          </Button>
        }
      />

      {!isLoading &&
        !policies?.some((p) => p.category === 'TERMS_AND_CONDITIONS' && p.status === 'PUBLISHED') && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            <div>
              <p className="font-semibold">No Published Terms &amp; Conditions Policy (Blocks DP03)</p>
              <p className="mt-0.5">
                Students at Step DP03 cannot accept Terms &amp; Conditions or unlock DP04 until a{' '}
                <span className="font-mono">TERMS_AND_CONDITIONS</span> policy is published.
              </p>
            </div>
            <Button size="sm" variant="secondary" onClick={openCreateTermsDraft}>
              <Plus className="h-3.5 w-3.5" />
              Create Terms &amp; Conditions Draft
            </Button>
          </div>
        )}

      {feedback && (
        <div className="rounded border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-[#16A34A]">
          {feedback}
        </div>
      )}

      {isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : !policies || policies.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-7 w-7" />}
          title="No policies created yet"
          description="Create and publish company-approved guidelines, Terms & Conditions, and Exit Policies."
        />
      ) : (
        <div className="grid gap-4">
          {policies.map((p) => (
            <Card key={p.id}>
              <CardContent className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-[#0F172A]">{p.title}</h3>
                    <Badge variant="navy">v{p.currentVersion}</Badge>
                    <Badge variant="info">{p.category.replace(/_/g, ' ')}</Badge>
                    <StatusBadge status={p.status} />
                  </div>
                  <p className="mt-1 text-xs text-[#64748B]">
                    Effective: {formatDate(p.effectiveDate)} · {p.clauses.length} mandatory clauses
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <Button size="sm" variant="outline" onClick={() => openEdit(p)}>
                    Edit
                  </Button>
                  {p.status === 'DRAFT' && (
                    <Button size="sm" variant="primary" onClick={() => void publishPolicy(p.id)}>
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Publish
                    </Button>
                  )}
                  {p.status !== 'ARCHIVED' && (
                    <Button size="sm" variant="ghost" onClick={() => void archivePolicy(p.id)}>
                      <Archive className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Policy' : 'Create Policy / Terms'}
        className="max-h-[90vh] max-w-2xl overflow-y-auto"
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-medium">Title *</label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} required />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium">Category *</label>
              <Select value={category} onChange={(e) => setCategory(e.target.value)}>
                {POLICY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c.replace(/_/g, ' ')}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="mb-1 block font-medium">Effective Date *</label>
              <Input
                type="date"
                value={effectiveDate}
                onChange={(e) => setEffectiveDate(e.target.value)}
                required
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-medium">Official Source URL</label>
            <Input value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block font-medium">Approved Policy Content *</label>
            <Textarea
              className="min-h-[140px]"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">
              Mandatory Acknowledgement Clauses (one per line)
            </label>
            <Textarea
              value={clausesText}
              onChange={(e) => setClausesText(e.target.value)}
              placeholder="I have read and understood the company guidelines..."
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="secondary">
              Save Draft
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
