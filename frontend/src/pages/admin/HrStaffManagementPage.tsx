import * as React from 'react';
import {
  INTERVIEW_PERMISSION_PRESETS,
  INTERVIEW_PERMISSIONS,
  type AuditLogRecord,
  type HrStaffRecord,
  type InterviewPermission,
  type InterviewRecord,
} from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Ban,
  CheckCircle2,
  KeyRound,
  Mail,
  Plus,
  Shield,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { apiRequest } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';

interface HrStaffListItem extends HrStaffRecord {
  assignedInterviewCount?: number;
}

interface HrActivityResponse {
  staff: HrStaffRecord;
  assignedInterviews: InterviewRecord[];
  activityLogs: AuditLogRecord[];
}

export function HrStaffManagementPage() {
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = React.useState(false);
  const [permTarget, setPermTarget] = React.useState<HrStaffListItem | null>(null);
  const [permSelection, setPermSelection] = React.useState<InterviewPermission[]>([]);
  const [activityUid, setActivityUid] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [busyUid, setBusyUid] = React.useState<string | null>(null);

  const [form, setForm] = React.useState({
    fullName: '',
    email: '',
    designation: 'HR Recruiter',
    permissions: [...INTERVIEW_PERMISSION_PRESETS.HR_RECRUITER.permissions] as InterviewPermission[],
  });

  const { data: staffList, isLoading, error } = useQuery({
    queryKey: ['admin-hr-staff'],
    queryFn: async () => (await apiRequest<HrStaffListItem[]>('/admin/hr-staff')).data,
  });

  const { data: activityData } = useQuery({
    queryKey: ['admin-hr-staff-activity', activityUid],
    queryFn: async () =>
      (await apiRequest<HrActivityResponse>(`/admin/hr-staff/${activityUid}/activity`)).data,
    enabled: Boolean(activityUid),
  });

  const togglePermission = (
    list: InterviewPermission[],
    perm: InterviewPermission
  ): InterviewPermission[] =>
    list.includes(perm) ? list.filter((p) => p !== perm) : [...list, perm];

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    setBusyUid('CREATE');
    try {
      const res = await apiRequest<{
        staff: HrStaffRecord;
        emailResult: { sent: boolean; message: string };
      }>('/admin/hr-staff', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setFeedback(
        `Created HR Staff ${res.data.staff.hrEmployeeId} (${res.data.staff.email}). ${res.data.emailResult.message}`
      );
      setCreateOpen(false);
      setForm({
        fullName: '',
        email: '',
        designation: 'HR Recruiter',
        permissions: [...INTERVIEW_PERMISSION_PRESETS.HR_RECRUITER.permissions],
      });
      await queryClient.invalidateQueries({ queryKey: ['admin-hr-staff'] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create HR Staff account');
    } finally {
      setBusyUid(null);
    }
  };

  const handleSavePermissions = async () => {
    if (!permTarget) return;
    setErrorMsg(null);
    setFeedback(null);
    setBusyUid(permTarget.uid);
    try {
      await apiRequest(`/admin/hr-staff/${permTarget.uid}`, {
        method: 'PATCH',
        body: JSON.stringify({ permissions: permSelection }),
      });
      setFeedback(`Updated interview permissions for ${permTarget.hrEmployeeId}.`);
      setPermTarget(null);
      await queryClient.invalidateQueries({ queryKey: ['admin-hr-staff'] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update permissions');
    } finally {
      setBusyUid(null);
    }
  };

  const handleAction = async (
    staff: HrStaffListItem,
    action: 'activate' | 'suspend' | 'revoke' | 'resend-activation'
  ) => {
    setBusyUid(staff.uid);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await apiRequest(`/admin/hr-staff/${staff.uid}/${action}`, { method: 'POST' });
      setFeedback(`Action "${action}" completed for ${staff.hrEmployeeId}.`);
      await queryClient.invalidateQueries({ queryKey: ['admin-hr-staff'] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `Failed to ${action}`);
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="HR Staff Management"
        description="Super Admin control center to provision INTERVIEW_HR accounts, assign fine-grained interview permissions, and manage access."
        breadcrumbs={[
          { label: 'Dashboard', to: '/admin/dashboard' },
          { label: 'HR Staff Management' },
        ]}
        actions={
          <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
            <UserPlus className="h-4 w-4" />
            Create HR Staff Account
          </Button>
        }
      />

      {feedback && (
        <div className="rounded border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">
          {feedback}
        </div>
      )}
      {(errorMsg || error) && (
        <div className="rounded border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-[#DC2626]">
          {errorMsg || (error instanceof Error ? error.message : 'Access error')}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>HR Interview Staff ({staffList?.length ?? 0})</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          {isLoading ? (
            <div className="p-4">
              <Skeleton className="h-32 w-full" />
            </div>
          ) : !staffList || staffList.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<UserCheck className="h-6 w-6" />}
                title="No HR Interview Staff accounts yet"
                description="Create an INTERVIEW_HR staff account to delegate interview scheduling, feedback, or result finalization."
                action={
                  <Button size="sm" variant="primary" onClick={() => setCreateOpen(true)}>
                    <Plus className="h-3.5 w-3.5" />
                    Create HR Staff Account
                  </Button>
                }
              />
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] uppercase text-[#64748B]">
                <tr>
                  <th className="px-3 py-2.5">HR Employee ID</th>
                  <th className="px-3 py-2.5">Staff Member</th>
                  <th className="px-3 py-2.5">Designation</th>
                  <th className="px-3 py-2.5">Permissions</th>
                  <th className="px-3 py-2.5">Assigned</th>
                  <th className="px-3 py-2.5">Last Login</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {staffList.map((staff) => (
                  <tr key={staff.uid} className="hover:bg-slate-50/60">
                    <td className="px-3 py-2.5 font-mono font-semibold text-[#0F172A]">
                      {staff.hrEmployeeId}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-[#0F172A]">{staff.fullName}</div>
                      <div className="text-[11px] text-[#64748B]">{staff.email}</div>
                    </td>
                    <td className="px-3 py-2.5">{staff.designation}</td>
                    <td className="px-3 py-2.5">
                      <Badge variant="info">{staff.permissions.length} granted</Badge>
                    </td>
                    <td className="px-3 py-2.5">{staff.assignedInterviewCount ?? 0}</td>
                    <td className="px-3 py-2.5 text-[#64748B]">
                      {staff.lastLoginAt ? formatDateTime(staff.lastLoginAt) : 'Never'}
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusBadge status={staff.accountStatus} />
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setPermTarget(staff);
                            setPermSelection([...staff.permissions]);
                          }}
                          title="Assign Interview Permissions"
                        >
                          <Shield className="h-3.5 w-3.5" />
                          Permissions
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setActivityUid(staff.uid)}
                          title="View Assigned Interviews & Audit Logs"
                        >
                          <Activity className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyUid === staff.uid}
                          onClick={() => void handleAction(staff, 'resend-activation')}
                          title="Send Password Setup / Reset Email"
                        >
                          <Mail className="h-3.5 w-3.5" />
                        </Button>
                        {staff.accountStatus === 'ACTIVE' ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyUid === staff.uid}
                            onClick={() => void handleAction(staff, 'suspend')}
                            title="Suspend Account"
                          >
                            <Ban className="h-3.5 w-3.5 text-amber-600" />
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyUid === staff.uid}
                            onClick={() => void handleAction(staff, 'activate')}
                            title="Activate Account"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          </Button>
                        )}
                        {staff.accountStatus !== 'ARCHIVED' && (
                          <Button
                            size="sm"
                            variant="danger"
                            disabled={busyUid === staff.uid}
                            onClick={() => void handleAction(staff, 'revoke')}
                            title="Revoke Access"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      {/* Create HR Staff Modal */}
      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create HR Interview Staff Account"
        className="max-h-[90vh] max-w-xl overflow-y-auto"
      >
        <form onSubmit={(e) => void handleCreate(e)} className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-medium">HR Full Name *</label>
            <Input
              required
              value={form.fullName}
              onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))}
              placeholder="e.g. Ananya Deshmukh"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">Official Email Address *</label>
            <Input
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              placeholder="hr.staff@healbharatservices.com"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">Designation *</label>
            <Input
              required
              value={form.designation}
              onChange={(e) => setForm((f) => ({ ...f, designation: e.target.value }))}
              placeholder="e.g. Technical Recruiter"
            />
          </div>

          <div className="space-y-2 rounded border border-[#E2E8F0] bg-[#F8FAFC] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[#0F172A]">Interview Permissions *</span>
              <div className="flex flex-wrap gap-1">
                {Object.entries(INTERVIEW_PERMISSION_PRESETS).map(([key, preset]) => (
                  <Button
                    key={key}
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setForm((f) => ({ ...f, permissions: [...preset.permissions] }))
                    }
                  >
                    {preset.label}
                  </Button>
                ))}
              </div>
            </div>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {INTERVIEW_PERMISSIONS.map((perm) => (
                <label key={perm} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.permissions.includes(perm)}
                    onChange={() =>
                      setForm((f) => ({
                        ...f,
                        permissions: togglePermission(f.permissions, perm),
                      }))
                    }
                  />
                  <span className="font-mono text-[11px]">{perm}</span>
                </label>
              ))}
            </div>
          </div>

          <p className="text-[11px] text-[#64748B]">
            Role assigned: <strong>INTERVIEW_HR</strong>. A secure single-use password setup email
            will be sent; no plaintext password is generated or emailed.
          </p>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={busyUid === 'CREATE' || form.permissions.length === 0}
            >
              Create HR Staff Account
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Permission Assignment Modal */}
      <Dialog
        open={Boolean(permTarget)}
        onClose={() => setPermTarget(null)}
        title={`Interview Permissions — ${permTarget?.hrEmployeeId || ''}`}
      >
        {permTarget && (
          <div className="space-y-3 text-xs">
            <p className="text-[#475569]">
              Assign fine-grained Interview Management permissions for{' '}
              <strong>{permTarget.fullName}</strong>.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(INTERVIEW_PERMISSION_PRESETS).map(([key, preset]) => (
                <Button
                  key={key}
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setPermSelection([...preset.permissions])}
                >
                  {preset.label}
                </Button>
              ))}
            </div>
            <div className="grid gap-1.5 rounded border border-[#E2E8F0] p-3 sm:grid-cols-2">
              {INTERVIEW_PERMISSIONS.map((perm) => (
                <label key={perm} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={permSelection.includes(perm)}
                    onChange={() => setPermSelection((p) => togglePermission(p, perm))}
                  />
                  <span className="font-mono text-[11px]">{perm}</span>
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setPermTarget(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                disabled={permSelection.length === 0 || Boolean(busyUid)}
                onClick={() => void handleSavePermissions()}
              >
                Save Permissions
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      {/* Staff Activity & Assigned Interviews Modal */}
      <Dialog
        open={Boolean(activityUid)}
        onClose={() => setActivityUid(null)}
        title={`HR Staff Activity — ${activityData?.staff.hrEmployeeId || ''}`}
        className="max-h-[90vh] max-w-2xl overflow-y-auto"
      >
        {activityData ? (
          <div className="space-y-4 text-xs">
            <div>
              <p className="mb-1.5 font-semibold text-[#0F172A]">
                Assigned Interviews ({activityData.assignedInterviews.length})
              </p>
              {activityData.assignedInterviews.length === 0 ? (
                <p className="text-[#64748B]">No interviews assigned to this staff member yet.</p>
              ) : (
                <div className="max-h-40 divide-y divide-[#E2E8F0] overflow-y-auto rounded border border-[#E2E8F0]">
                  {activityData.assignedInterviews.map((iv) => (
                    <div key={iv.id} className="flex justify-between px-3 py-2">
                      <span>
                        <strong>{iv.interviewId}</strong> · {iv.candidateName} ({iv.position})
                      </span>
                      <StatusBadge status={iv.status} />
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <p className="mb-1.5 font-semibold text-[#0F172A]">
                Audit Logs ({activityData.activityLogs.length})
              </p>
              <div className="max-h-48 divide-y divide-[#E2E8F0] overflow-y-auto rounded border border-[#E2E8F0]">
                {activityData.activityLogs.map((log) => (
                  <div key={log.id} className="px-3 py-2">
                    <div className="flex justify-between">
                      <span className="font-mono font-medium">{log.eventType}</span>
                      <span className="text-slate-400">{formatDateTime(log.timestamp)}</span>
                    </div>
                    <p className="text-[#64748B]">{log.action}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <Skeleton className="h-40 w-full" />
        )}
      </Dialog>
    </div>
  );
}
