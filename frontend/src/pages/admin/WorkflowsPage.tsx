import * as React from 'react';
import {
  DEFAULT_DP_TASKS,
  RESPONSIBLE_PARTIES,
  TASK_TYPES,
  type BatchRecord,
  type DepartmentRecord,
  type WorkflowRecord,
  type WorkflowTaskDefinition,
} from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, CheckCircle2, Copy, Eye, GitBranch, Plus, Send, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { Dialog } from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Textarea } from '@/components/ui/Textarea';
import { apiRequest } from '@/lib/api';
import { formatDate } from '@/lib/utils';

export function WorkflowsPage() {
  const queryClient = useQueryClient();
  const [editorOpen, setEditorOpen] = React.useState(false);
  const [assignModal, setAssignModal] = React.useState<WorkflowRecord | null>(null);
  const [previewWf, setPreviewWf] = React.useState<WorkflowRecord | null>(null);
  const [editingId, setEditingId] = React.useState<string | null>(null);

  const [name, setName] = React.useState('');
  const [code, setCode] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [tasks, setTasks] = React.useState<WorkflowTaskDefinition[]>([]);

  const [targetType, setTargetType] = React.useState<'CANDIDATE' | 'DEPARTMENT' | 'BATCH'>('CANDIDATE');
  const [selectedTargetId, setSelectedTargetId] = React.useState('');
  const [dueDate, setDueDate] = React.useState('');
  const [migrateExisting, setMigrateExisting] = React.useState(false);

  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const { data: workflows, isLoading } = useQuery({
    queryKey: ['admin-workflows'],
    queryFn: async () => (await apiRequest<WorkflowRecord[]>('/admin/workflows')).data,
  });

  const { data: candidates } = useQuery({
    queryKey: ['admin-candidates-brief'],
    queryFn: async () =>
      (await apiRequest<Array<{ uid: string; candidateId: string; displayName: string }>>('/admin/candidates?limit=100')).data,
  });

  const { data: departments } = useQuery({
    queryKey: ['admin-departments'],
    queryFn: async () => (await apiRequest<DepartmentRecord[]>('/admin/departments')).data,
  });

  const { data: batches } = useQuery({
    queryKey: ['admin-batches'],
    queryFn: async () => (await apiRequest<BatchRecord[]>('/admin/batches')).data,
  });

  const openCreate = () => {
    setEditingId(null);
    setName('');
    setCode('');
    setDescription('');
    setTasks(
      DEFAULT_DP_TASKS.map((t) => ({
        id: crypto.randomUUID(),
        processCode: t.processCode,
        title: t.title,
        description: t.description,
        instructions: t.instructions,
        taskType: t.taskType,
        order: t.order,
        isMandatory: t.isMandatory,
        responsibleParty: t.responsibleParty,
        dependsOn: [...t.dependsOn],
        requiresApproval: t.requiresApproval,
        dueDaysFromAssignment: 14,
      }))
    );
    setErrorMsg(null);
    setEditorOpen(true);
  };

  const openEdit = (wf: WorkflowRecord) => {
    setEditingId(wf.id);
    setName(wf.name);
    setCode(wf.code);
    setDescription(wf.description);
    setTasks(wf.tasks);
    setErrorMsg(null);
    setEditorOpen(true);
  };

  const addTask = () => {
    const nextNum = tasks.length + 1;
    setTasks((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        processCode: `DP${String(nextNum).padStart(2, '0')}`,
        title: 'Custom Onboarding Task',
        description: '',
        instructions: '',
        taskType: 'CUSTOM_TASK',
        order: nextNum,
        isMandatory: true,
        responsibleParty: 'STUDENT',
        dependsOn: prev.length > 0 ? [prev[prev.length - 1]!.processCode] : [],
        requiresApproval: false,
        dueDaysFromAssignment: 7,
      },
    ]);
  };

  const handleSaveWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const payload = {
        name,
        code,
        description,
        tasks: tasks.map((t, idx) => ({ ...t, order: idx + 1 })),
      };
      if (editingId) {
        await apiRequest(`/admin/workflows/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/admin/workflows', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setEditorOpen(false);
      setFeedback('Workflow saved.');
      await queryClient.invalidateQueries({ queryKey: ['admin-workflows'] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save workflow');
    }
  };

  const runWfAction = async (id: string, action: 'publish' | 'duplicate' | 'archive') => {
    setErrorMsg(null);
    setFeedback(null);
    try {
      await apiRequest(`/admin/workflows/${id}/${action}`, { method: 'POST' });
      setFeedback(`Workflow ${action} completed.`);
      await queryClient.invalidateQueries({ queryKey: ['admin-workflows'] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `Failed to ${action} workflow`);
    }
  };

  const handleAssign = async () => {
    if (!assignModal || !selectedTargetId) return;
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{ assignedCount: number; skipped: Array<{ reason: string }> }>(
        `/admin/workflows/${assignModal.id}/assign`,
        {
          method: 'POST',
          body: JSON.stringify({
            targetType,
            targetIds: [selectedTargetId],
            dueDate: dueDate || null,
            migrateExisting,
          }),
        }
      );
      setAssignModal(null);
      setFeedback(
        `Assigned workflow to ${res.data.assignedCount} candidate(s).` +
          (res.data.skipped.length > 0 ? ` Skipped ${res.data.skipped.length}.` : '')
      );
      await queryClient.invalidateQueries({ queryKey: ['admin-onboarding'] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Assignment failed');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Workflow Builder"
        description="Design, version, publish, and assign DP01–DP10 onboarding workflows."
        breadcrumbs={[
          { label: 'Dashboard', to: '/admin/dashboard' },
          { label: 'Workflow Builder' },
        ]}
        actions={
          <Button variant="secondary" size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Create Workflow
          </Button>
        }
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

      {isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : (
        <div className="grid gap-4">
          {workflows?.map((wf) => (
            <Card key={wf.id}>
              <CardContent className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <GitBranch className="h-4 w-4 text-[#2563EB]" />
                    <h3 className="text-sm font-semibold text-[#0F172A]">{wf.name}</h3>
                    <Badge variant="navy">v{wf.currentVersion}</Badge>
                    <StatusBadge status={wf.status} />
                    {wf.isDefault && <Badge variant="info">Default Template</Badge>}
                  </div>
                  <p className="text-xs text-[#64748B]">
                    Code: <span className="font-mono">{wf.code}</span> · {wf.tasks.length} tasks ·
                    Updated {formatDate(wf.updatedAt)}
                  </p>
                  {wf.description && <p className="text-xs text-[#64748B]">{wf.description}</p>}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="outline" onClick={() => setPreviewWf(wf)}>
                    <Eye className="h-3.5 w-3.5" />
                    Preview
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => openEdit(wf)}>
                    Edit
                  </Button>
                  {wf.status === 'DRAFT' && (
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => void runWfAction(wf.id, 'publish')}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Publish
                    </Button>
                  )}
                  {wf.status === 'PUBLISHED' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setSelectedTargetId('');
                        setAssignModal(wf);
                      }}
                    >
                      <Send className="h-3.5 w-3.5" />
                      Assign
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void runWfAction(wf.id, 'duplicate')}
                    title="Duplicate"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                  {wf.status !== 'ARCHIVED' && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void runWfAction(wf.id, 'archive')}
                      title="Archive"
                    >
                      <Archive className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Editor Dialog */}
      <Dialog
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editingId ? 'Edit Workflow' : 'Create Onboarding Workflow'}
        className="max-h-[90vh] max-w-3xl overflow-y-auto"
      >
        <form onSubmit={(e) => void handleSaveWorkflow(e)} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Workflow Name</label>
              <Input value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Code</label>
              <Input value={code} onChange={(e) => setCode(e.target.value)} required />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Description</label>
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#0F172A]">Tasks ({tasks.length})</span>
              <Button type="button" size="sm" variant="outline" onClick={addTask}>
                <Plus className="h-3.5 w-3.5" />
                Add Task
              </Button>
            </div>
            {tasks.map((t, idx) => (
              <div
                key={t.id}
                className="grid gap-2 rounded border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs sm:grid-cols-6"
              >
                <Input
                  value={t.processCode}
                  onChange={(e) => {
                    const copy = [...tasks];
                    copy[idx] = { ...t, processCode: e.target.value };
                    setTasks(copy);
                  }}
                  placeholder="DP01"
                />
                <Input
                  className="sm:col-span-2"
                  value={t.title}
                  onChange={(e) => {
                    const copy = [...tasks];
                    copy[idx] = { ...t, title: e.target.value };
                    setTasks(copy);
                  }}
                  placeholder="Task Title"
                />
                <Select
                  value={t.taskType}
                  onChange={(e) => {
                    const copy = [...tasks];
                    copy[idx] = { ...t, taskType: e.target.value as WorkflowTaskDefinition['taskType'] };
                    setTasks(copy);
                  }}
                >
                  {TASK_TYPES.map((tt) => (
                    <option key={tt} value={tt}>
                      {tt}
                    </option>
                  ))}
                </Select>
                <Select
                  value={t.responsibleParty}
                  onChange={(e) => {
                    const copy = [...tasks];
                    copy[idx] = {
                      ...t,
                      responsibleParty: e.target.value as WorkflowTaskDefinition['responsibleParty'],
                    };
                    setTasks(copy);
                  }}
                >
                  {RESPONSIBLE_PARTIES.map((rp) => (
                    <option key={rp} value={rp}>
                      {rp}
                    </option>
                  ))}
                </Select>
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1">
                    <input
                      type="checkbox"
                      checked={t.isMandatory}
                      onChange={(e) => {
                        const copy = [...tasks];
                        copy[idx] = { ...t, isMandatory: e.target.checked };
                        setTasks(copy);
                      }}
                    />
                    Req
                  </label>
                  <button
                    type="button"
                    onClick={() => setTasks(tasks.filter((_, i) => i !== idx))}
                    className="text-[#DC2626]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="sm:col-span-6">
                  <Input
                    value={t.dependsOn.join(', ')}
                    onChange={(e) => {
                      const copy = [...tasks];
                      copy[idx] = {
                        ...t,
                        dependsOn: e.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      };
                      setTasks(copy);
                    }}
                    placeholder="Dependencies (comma-separated process codes, e.g. DP01)"
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setEditorOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="secondary">
              Save Workflow
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Assign Workflow Dialog */}
      <Dialog
        open={Boolean(assignModal)}
        onClose={() => setAssignModal(null)}
        title={`Assign ${assignModal?.name || ''}`}
      >
        <div className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-medium">Target Type</label>
            <Select
              value={targetType}
              onChange={(e) => {
                setTargetType(e.target.value as typeof targetType);
                setSelectedTargetId('');
              }}
            >
              <option value="CANDIDATE">Individual Candidate</option>
              <option value="DEPARTMENT">Department (All Completed Profiles)</option>
              <option value="BATCH">Batch (All Completed Profiles)</option>
            </Select>
          </div>

          <div>
            <label className="mb-1 block font-medium">Select Target</label>
            <Select value={selectedTargetId} onChange={(e) => setSelectedTargetId(e.target.value)}>
              <option value="">Choose...</option>
              {targetType === 'CANDIDATE' &&
                candidates?.map((c) => (
                  <option key={c.uid} value={c.uid}>
                    {c.candidateId} — {c.displayName}
                  </option>
                ))}
              {targetType === 'DEPARTMENT' &&
                departments?.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.code})
                  </option>
                ))}
              {targetType === 'BATCH' &&
                batches?.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code})
                  </option>
                ))}
            </Select>
          </div>

          <div>
            <label className="mb-1 block font-medium">Target Completion Date (Optional)</label>
            <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </div>

          <label className="flex items-center gap-2 pt-1">
            <input
              type="checkbox"
              checked={migrateExisting}
              onChange={(e) => setMigrateExisting(e.target.checked)}
            />
            <span>Migrate/supersede existing active workflow if present</span>
          </label>

          <div className="flex justify-end gap-2 pt-3">
            <Button variant="outline" onClick={() => setAssignModal(null)}>
              Cancel
            </Button>
            <Button variant="secondary" disabled={!selectedTargetId} onClick={() => void handleAssign()}>
              Assign Workflow
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Preview Dialog */}
      <Dialog
        open={Boolean(previewWf)}
        onClose={() => setPreviewWf(null)}
        title={`Student Preview: ${previewWf?.name || ''}`}
        className="max-w-xl"
      >
        <div className="max-h-96 space-y-2 overflow-y-auto text-xs">
          {previewWf?.tasks.map((t) => (
            <div key={t.id} className="rounded border border-[#E2E8F0] p-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#0F172A]">
                  {t.processCode}: {t.title}
                </span>
                <Badge variant={t.responsibleParty === 'ADMIN' ? 'warning' : 'info'}>
                  {t.responsibleParty}
                </Badge>
              </div>
              <p className="mt-1 text-[#64748B]">{t.description}</p>
              {t.dependsOn.length > 0 && (
                <p className="mt-1 text-[11px] text-slate-400">
                  Requires: {t.dependsOn.join(', ')}
                </p>
              )}
            </div>
          ))}
        </div>
      </Dialog>
    </div>
  );
}
