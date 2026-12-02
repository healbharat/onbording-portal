import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  RefreshCw,
  Rocket,
  Save,
  ShieldCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { apiRequest } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';

type TemplateKey = 'DP02' | 'DP03' | 'DP04' | 'DP06' | 'DP07' | 'DP08' | 'DP09' | 'DP10';

const ORDERED_KEYS: TemplateKey[] = ['DP02', 'DP03', 'DP04', 'DP06', 'DP07', 'DP08', 'DP09', 'DP10'];

interface SetupTemplateItem {
  key: TemplateKey;
  processCode: TemplateKey;
  title: string;
  description: string;
  kind: string;
  status: 'DRAFT' | 'APPROVED';
  version: number;
  content: string;
  clauses: string[];
  approvedAt?: string | null;
  updatedAt: string;
}

interface OnboardingSetupState {
  id: string;
  activated: boolean;
  activatedAt: string | null;
  standardWorkflowId: string | null;
  standardWorkflowVersion: number | null;
  templates: Record<TemplateKey, SetupTemplateItem>;
  updatedAt: string;
}

export function OnboardingSetupCenterPage() {
  const qc = useQueryClient();
  const [selectedKey, setSelectedKey] = React.useState<TemplateKey>('DP02');
  const [title, setTitle] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [content, setContent] = React.useState('');
  const [clausesText, setClausesText] = React.useState('');
  const [feedback, setFeedback] = React.useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const { data: setup, isLoading, error } = useQuery({
    queryKey: ['admin-onboarding-setup'],
    queryFn: async () => {
      const res = await apiRequest<OnboardingSetupState>('/admin/onboarding-setup');
      return res.data;
    },
  });

  const activeTemplate = setup?.templates?.[selectedKey];

  React.useEffect(() => {
    if (!activeTemplate) return;
    setTitle(activeTemplate.title);
    setDescription(activeTemplate.description || '');
    setContent(activeTemplate.content);
    setClausesText((activeTemplate.clauses || []).join('\n'));
  }, [activeTemplate]);

  const saveDraftMutation = useMutation({
    mutationFn: async () => {
      const clauses = clausesText
        .split('\n')
        .map((c) => c.trim())
        .filter(Boolean);
      const res = await apiRequest<OnboardingSetupState>(
        `/admin/onboarding-setup/templates/${selectedKey}/draft`,
        {
          method: 'POST',
          body: JSON.stringify({ title, description, content, clauses }),
        }
      );
      return res.data;
    },
    onSuccess: () => {
      setFeedback({
        type: 'success',
        text: `Saved draft for ${selectedKey}. Review and click "Approve Template" when ready.`,
      });
      qc.invalidateQueries({ queryKey: ['admin-onboarding-setup'] });
    },
    onError: (err) => {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save draft.',
      });
    },
  });

  const approveMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest<OnboardingSetupState>(
        `/admin/onboarding-setup/templates/${selectedKey}/approve`,
        { method: 'POST' }
      );
      return res.data;
    },
    onSuccess: () => {
      setFeedback({
        type: 'success',
        text: `Template ${selectedKey} approved as the active company standard.`,
      });
      qc.invalidateQueries({ queryKey: ['admin-onboarding-setup'] });
    },
    onError: (err) => {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to approve template.',
      });
    },
  });

  const activateMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest<OnboardingSetupState>('/admin/onboarding-setup/activate', {
        method: 'POST',
      });
      return res.data;
    },
    onSuccess: () => {
      setFeedback({
        type: 'success',
        text: 'Standard Onboarding Workflow activated! All newly issued offers will automatically assign DP01–DP10 and approved templates.',
      });
      qc.invalidateQueries({ queryKey: ['admin-onboarding-setup'] });
    },
    onError: (err) => {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to activate standard workflow.',
      });
    },
  });

  const migrateMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest<{ migratedCount: number }>(
        '/admin/onboarding-setup/migrate-unfinished',
        { method: 'POST' }
      );
      return res.data;
    },
    onSuccess: (res) => {
      setFeedback({
        type: 'success',
        text: `Safely migrated ${res.migratedCount} unfinished candidate record(s) without resetting completed tasks or signed agreements.`,
      });
      qc.invalidateQueries({ queryKey: ['admin-dashboard'] });
      qc.invalidateQueries({ queryKey: ['admin-onboarding'] });
    },
    onError: (err) => {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to migrate unfinished candidates.',
      });
    },
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-12 w-72" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (error || !setup) {
    return (
      <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-[#DC2626]">
        Failed to load Onboarding Setup Center. {error instanceof Error ? error.message : ''}
      </div>
    );
  }

  const approvedCount = ORDERED_KEYS.filter(
    (k) => setup.templates[k]?.status === 'APPROVED'
  ).length;
  const allApproved = approvedCount === ORDERED_KEYS.length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Onboarding Setup Center"
        description="Review and approve Heal Bharat company onboarding templates once. Once activated, every issued Offer Letter automatically assigns DP01–DP10 to the candidate."
        actions={
          <div className="flex flex-wrap gap-2">
            {setup.activated && (
              <Button
                variant="outline"
                size="sm"
                loading={migrateMutation.isPending}
                onClick={() => migrateMutation.mutate()}
              >
                <RefreshCw className="h-4 w-4" />
                Migrate Unfinished Candidates
              </Button>
            )}
            <Button
              variant="primary"
              size="sm"
              disabled={!allApproved}
              loading={activateMutation.isPending}
              onClick={() => activateMutation.mutate()}
            >
              <Rocket className="h-4 w-4" />
              {setup.activated
                ? 'Re-sync Standard Workflow'
                : 'Activate Standard Onboarding Workflow'}
            </Button>
          </div>
        }
      />

      {feedback && (
        <div
          className={`rounded-md border px-4 py-3 text-xs ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Guided Status Banner */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="flex items-start gap-3">
            {setup.activated ? (
              <CheckCircle2 className="mt-0.5 h-5 w-5 text-emerald-600" />
            ) : (
              <AlertTriangle className="mt-0.5 h-5 w-5 text-amber-600" />
            )}
            <div>
              <p className="text-sm font-semibold text-[#0F172A]">
                {setup.activated
                  ? 'Standard Onboarding Workflow Active'
                  : `Setup Checklist: ${approvedCount} of ${ORDERED_KEYS.length} Templates Approved`}
              </p>
              <p className="mt-0.5 text-xs text-[#64748B]">
                {setup.activated
                  ? `Activated on ${formatDateTime(setup.activatedAt)}. Issuing an Offer Letter now automatically assigns DP01–DP10, NDA, and Internship Agreement.`
                  : 'Review and explicitly approve each template below. The Activate button unlocks once all 8 templates are approved.'}
              </p>
            </div>
          </div>
          <StatusBadge status={setup.activated ? 'COMPLETED' : 'IN_PROGRESS'} />
        </CardContent>
      </Card>

      {/* Checklist + Editor Split */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <ClipboardCheck className="h-4 w-4 text-[#2563EB]" />
              Company Templates Checklist
            </CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-[#E2E8F0] p-0">
            {ORDERED_KEYS.map((key) => {
              const item = setup.templates[key];
              const isSelected = key === selectedKey;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setSelectedKey(key);
                    setFeedback(null);
                  }}
                  className={`flex w-full items-start justify-between gap-2 px-4 py-3 text-left transition-colors ${
                    isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-bold text-[#10243B]">{item.processCode}</span>
                      <span className="text-xs font-medium text-[#0F172A]">{item.title}</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#64748B]">
                      v{item.version} · {item.kind.replace(/_/g, ' ')}
                    </p>
                  </div>
                  <StatusBadge status={item.status === 'APPROVED' ? 'COMPLETED' : 'DRAFT'} />
                </button>
              );
            })}
          </CardContent>
        </Card>

        <Card className="lg:col-span-8">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-sm">
                <FileText className="h-4 w-4 text-[#2563EB]" />
                {selectedKey} Template Editor (v{activeTemplate?.version})
              </CardTitle>
              <p className="mt-0.5 text-xs text-[#64748B]">{activeTemplate?.description}</p>
            </div>
            {activeTemplate && (
              <StatusBadge status={activeTemplate.status === 'APPROVED' ? 'COMPLETED' : 'DRAFT'} />
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            {activeTemplate?.status === 'APPROVED' && (
              <div className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800">
                This template is currently approved ({formatDateTime(activeTemplate.approvedAt)}).
                Saving changes creates a new <strong>DRAFT (v{activeTemplate.version + 1})</strong>{' '}
                while preserving past candidate records.
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">Template Title</label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Summary Description
              </label>
              <Input value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Approved Template Content
              </label>
              <textarea
                rows={7}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                className="w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Mandatory Acceptance Clauses / Checklist Items (one per line)
              </label>
              <textarea
                rows={4}
                value={clausesText}
                onChange={(e) => setClausesText(e.target.value)}
                className="w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <Button
                variant="outline"
                size="sm"
                loading={saveDraftMutation.isPending}
                onClick={() => saveDraftMutation.mutate()}
              >
                <Save className="h-4 w-4" />
                Save Draft
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={activeTemplate?.status === 'APPROVED'}
                loading={approveMutation.isPending}
                onClick={() => approveMutation.mutate()}
              >
                <ShieldCheck className="h-4 w-4" />
                {activeTemplate?.status === 'APPROVED' ? 'Approved' : 'Approve Template'}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
