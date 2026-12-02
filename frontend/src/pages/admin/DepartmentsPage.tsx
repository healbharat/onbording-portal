import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  DEPARTMENT_STATUSES,
  departmentSchema,
  SUGGESTED_DEPARTMENTS,
  type DepartmentRecord,
} from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Building2, Edit2, Plus, Trash2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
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
import { apiRequest } from '@/lib/api';
import { formatDate } from '@/lib/utils';

type DeptFormValues = z.infer<typeof departmentSchema>;

export function DepartmentsPage() {
  const queryClient = useQueryClient();
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<DepartmentRecord | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const { data: departments, isLoading } = useQuery({
    queryKey: ['admin-departments'],
    queryFn: async () => (await apiRequest<DepartmentRecord[]>('/admin/departments')).data,
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<DeptFormValues>({
    resolver: zodResolver(departmentSchema),
    defaultValues: { name: '', code: '', description: '', departmentHead: '', status: 'ACTIVE' },
  });

  const openCreate = (preset?: { name: string; code: string }) => {
    setEditing(null);
    setErrorMsg(null);
    reset({
      name: preset?.name || '',
      code: preset?.code || '',
      description: '',
      departmentHead: '',
      status: 'ACTIVE',
    });
    setModalOpen(true);
  };

  const openEdit = (dept: DepartmentRecord) => {
    setEditing(dept);
    setErrorMsg(null);
    reset({
      name: dept.name,
      code: dept.code,
      description: dept.description,
      departmentHead: dept.departmentHead,
      status: dept.status,
    });
    setModalOpen(true);
  };

  const onSubmit = async (values: DeptFormValues) => {
    setErrorMsg(null);
    try {
      if (editing) {
        await apiRequest(`/admin/departments/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(values),
        });
      } else {
        await apiRequest('/admin/departments', {
          method: 'POST',
          body: JSON.stringify(values),
        });
      }
      setModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['admin-departments'] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save department');
    }
  };

  const handleArchive = async (id: string) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/admin/departments/${id}/archive`, { method: 'POST' });
      await queryClient.invalidateQueries({ queryKey: ['admin-departments'] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to archive department');
    }
  };

  const handleDelete = async (id: string) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/admin/departments/${id}`, { method: 'DELETE' });
      await queryClient.invalidateQueries({ queryKey: ['admin-departments'] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete department');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Departments"
        description="Configure organizational departments for candidate assignment and reporting."
        breadcrumbs={[
          { label: 'Dashboard', to: '/admin/dashboard' },
          { label: 'Departments' },
        ]}
        actions={
          <Button variant="secondary" size="sm" onClick={() => openCreate()}>
            <Plus className="h-4 w-4" />
            Create Department
          </Button>
        }
      />

      {errorMsg && (
        <div className="rounded border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-[#DC2626]">
          {errorMsg}
        </div>
      )}

      {/* Quick-add suggested departments */}
      <Card>
        <CardHeader>
          <CardTitle>Suggested Departments (Quick Create)</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {SUGGESTED_DEPARTMENTS.map((s) => {
            const exists = departments?.some((d) => d.code === s.code);
            return (
              <Button
                key={s.code}
                size="sm"
                variant="outline"
                disabled={exists}
                onClick={() => openCreate(s)}
              >
                <Plus className="h-3 w-3" />
                {s.name} ({s.code})
              </Button>
            );
          })}
        </CardContent>
      </Card>

      {/* Department Table */}
      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="space-y-3 p-5">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : !departments || departments.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Building2 className="h-7 w-7" />}
                title="No departments configured"
                description="Create departments manually or select from the suggested departments above."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3">Department</th>
                    <th className="px-4 py-3">Code</th>
                    <th className="px-4 py-3">Head</th>
                    <th className="px-4 py-3">Candidates</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Updated</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {departments.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#0F172A]">{d.name}</p>
                        {d.description && (
                          <p className="mt-0.5 text-[11px] text-[#64748B]">{d.description}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono font-medium text-[#0F172A]">{d.code}</td>
                      <td className="px-4 py-3 text-[#64748B]">{d.departmentHead || '—'}</td>
                      <td className="px-4 py-3 font-medium text-[#0F172A]">
                        {d.activeCandidateCount || 0}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={d.status} />
                      </td>
                      <td className="px-4 py-3 text-[#64748B]">{formatDate(d.updatedAt)}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button size="sm" variant="ghost" onClick={() => openEdit(d)}>
                            <Edit2 className="h-3.5 w-3.5" />
                          </Button>
                          {d.status !== 'ARCHIVED' && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => void handleArchive(d.id)}
                              title="Archive Department"
                            >
                              <Archive className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-[#DC2626]"
                            onClick={() => void handleDelete(d.id)}
                            title="Delete Department"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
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

      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Department' : 'Create Department'}
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {errorMsg && (
            <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-[#DC2626]">
              {errorMsg}
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs font-medium text-[#0F172A]">Department Name</label>
            <Input error={errors.name?.message} {...register('name')} />
            {errors.name && <p className="mt-1 text-xs text-[#DC2626]">{errors.name.message}</p>}
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#0F172A]">Department Code</label>
            <Input error={errors.code?.message} placeholder="ENG-SD" {...register('code')} />
            {errors.code && <p className="mt-1 text-xs text-[#DC2626]">{errors.code.message}</p>}
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#0F172A]">Department Head</label>
            <Input {...register('departmentHead')} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#0F172A]">Description</label>
            <Textarea {...register('description')} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#0F172A]">Status</label>
            <Select {...register('status')}>
              {DEPARTMENT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="secondary" loading={isSubmitting}>
              {editing ? 'Update Department' : 'Create Department'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
