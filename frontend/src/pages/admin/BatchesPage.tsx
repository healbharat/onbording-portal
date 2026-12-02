import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  BATCH_STATUSES,
  batchSchema,
  type BatchRecord,
  type DepartmentRecord,
} from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Edit2, Layers, Plus, UserPlus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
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

type BatchFormValues = z.infer<typeof batchSchema>;

interface BatchRow extends BatchRecord {
  profileCompletedCount?: number;
}

export function BatchesPage() {
  const queryClient = useQueryClient();
  const [modalOpen, setModalOpen] = React.useState(false);
  const [assignModalBatch, setAssignModalBatch] = React.useState<BatchRow | null>(null);
  const [assignUids, setAssignUids] = React.useState('');
  const [editing, setEditing] = React.useState<BatchRow | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const { data: batches, isLoading } = useQuery({
    queryKey: ['admin-batches'],
    queryFn: async () => (await apiRequest<BatchRow[]>('/admin/batches')).data,
  });

  const { data: departments } = useQuery({
    queryKey: ['admin-departments'],
    queryFn: async () => (await apiRequest<DepartmentRecord[]>('/admin/departments')).data,
  });

  const { data: candidates } = useQuery({
    queryKey: ['admin-candidates-all-brief'],
    queryFn: async () =>
      (await apiRequest<Array<{ uid: string; candidateId: string; displayName: string; email: string }>>(
        '/admin/candidates?limit=100'
      )).data,
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<BatchFormValues>({
    resolver: zodResolver(batchSchema),
    defaultValues: {
      name: '',
      code: '',
      departmentId: '',
      startDate: '',
      endDate: '',
      maxCandidates: null,
      coordinator: '',
      description: '',
      status: 'ACTIVE',
    },
  });

  const openCreate = () => {
    setEditing(null);
    setErrorMsg(null);
    reset({
      name: '',
      code: '',
      departmentId: departments?.[0]?.id || '',
      startDate: '',
      endDate: '',
      maxCandidates: null,
      coordinator: '',
      description: '',
      status: 'ACTIVE',
    });
    setModalOpen(true);
  };

  const openEdit = (b: BatchRow) => {
    setEditing(b);
    setErrorMsg(null);
    reset({
      name: b.name,
      code: b.code,
      departmentId: b.departmentId,
      startDate: b.startDate,
      endDate: b.endDate,
      maxCandidates: b.maxCandidates,
      coordinator: b.coordinator,
      description: b.description,
      status: b.status,
    });
    setModalOpen(true);
  };

  const onSubmit = async (values: BatchFormValues) => {
    setErrorMsg(null);
    try {
      if (editing) {
        await apiRequest(`/admin/batches/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(values),
        });
      } else {
        await apiRequest('/admin/batches', {
          method: 'POST',
          body: JSON.stringify(values),
        });
      }
      setModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['admin-batches'] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save batch');
    }
  };

  const handleArchive = async (id: string) => {
    await apiRequest(`/admin/batches/${id}/archive`, { method: 'POST' });
    await queryClient.invalidateQueries({ queryKey: ['admin-batches'] });
  };

  const handleAssignCandidate = async () => {
    if (!assignModalBatch || !assignUids) return;
    await apiRequest(`/admin/batches/${assignModalBatch.id}/assign-candidates`, {
      method: 'POST',
      body: JSON.stringify({ candidateUids: [assignUids] }),
    });
    setAssignModalBatch(null);
    setAssignUids('');
    await queryClient.invalidateQueries({ queryKey: ['admin-batches'] });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Batch Management"
        description="Organize internship cohorts, track profile completion statistics, and prepare batches for Phase 2 workflows."
        breadcrumbs={[
          { label: 'Dashboard', to: '/admin/dashboard' },
          { label: 'Batch Management' },
        ]}
        actions={
          <Button variant="secondary" size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Create Batch
          </Button>
        }
      />

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="space-y-3 p-5">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : !batches || batches.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Layers className="h-7 w-7" />}
                title="No batches created yet"
                description="Create a batch to group candidates by department and cohort dates."
                action={
                  <Button size="sm" variant="secondary" onClick={openCreate}>
                    Create Batch
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3">Batch</th>
                    <th className="px-4 py-3">Code</th>
                    <th className="px-4 py-3">Department</th>
                    <th className="px-4 py-3">Schedule</th>
                    <th className="px-4 py-3">Candidates</th>
                    <th className="px-4 py-3">Profiles Completed</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {batches.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#0F172A]">{b.name}</p>
                        {b.coordinator && (
                          <p className="mt-0.5 text-[11px] text-[#64748B]">
                            Coordinator: {b.coordinator}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono font-medium text-[#0F172A]">{b.code}</td>
                      <td className="px-4 py-3 text-[#0F172A]">{b.departmentName || '—'}</td>
                      <td className="px-4 py-3 text-[#64748B]">
                        {formatDate(b.startDate)} → {formatDate(b.endDate)}
                      </td>
                      <td className="px-4 py-3 font-medium text-[#0F172A]">
                        {b.candidateCount || 0}
                        {b.maxCandidates ? ` / ${b.maxCandidates}` : ''}
                      </td>
                      <td className="px-4 py-3 text-[#0F172A]">
                        {b.profileCompletedCount || 0} / {b.candidateCount || 0}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={b.status} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setAssignModalBatch(b)}
                            title="Assign Candidate"
                          >
                            <UserPlus className="h-3.5 w-3.5" />
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => openEdit(b)}>
                            <Edit2 className="h-3.5 w-3.5" />
                          </Button>
                          {b.status !== 'ARCHIVED' && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => void handleArchive(b.id)}
                              title="Archive Batch"
                            >
                              <Archive className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Create / Edit Batch Dialog */}
      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Batch' : 'Create Batch'}
        className="max-w-lg"
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5">
          {errorMsg && (
            <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-[#DC2626]">
              {errorMsg}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">Batch Name</label>
              <Input error={errors.name?.message} {...register('name')} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">Batch Code</label>
              <Input error={errors.code?.message} placeholder="BATCH-2026-01" {...register('code')} />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#0F172A]">Department</label>
            <Select error={errors.departmentId?.message} {...register('departmentId')}>
              <option value="">Select Department</option>
              {departments?.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">Start Date</label>
              <Input type="date" error={errors.startDate?.message} {...register('startDate')} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">End Date</label>
              <Input type="date" error={errors.endDate?.message} {...register('endDate')} />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Max Candidates (Optional)
              </label>
              <Input type="number" {...register('maxCandidates')} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">Coordinator</label>
              <Input {...register('coordinator')} />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#0F172A]">Status</label>
            <Select {...register('status')}>
              {BATCH_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#0F172A]">Description</label>
            <Textarea {...register('description')} />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="secondary" loading={isSubmitting}>
              {editing ? 'Update Batch' : 'Create Batch'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Assign Candidate Dialog */}
      <Dialog
        open={Boolean(assignModalBatch)}
        onClose={() => setAssignModalBatch(null)}
        title={`Assign Candidate to ${assignModalBatch?.name || ''}`}
      >
        <div className="space-y-4">
          <Select value={assignUids} onChange={(e) => setAssignUids(e.target.value)}>
            <option value="">Select Candidate</option>
            {candidates?.map((c) => (
              <option key={c.uid} value={c.uid}>
                {c.candidateId} — {c.displayName} ({c.email})
              </option>
            ))}
          </Select>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAssignModalBatch(null)}>
              Cancel
            </Button>
            <Button
              variant="secondary"
              disabled={!assignUids}
              onClick={() => void handleAssignCandidate()}
            >
              Assign to Batch
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
