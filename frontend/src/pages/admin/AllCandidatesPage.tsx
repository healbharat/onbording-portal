import * as React from 'react';
import type { BatchRecord, DepartmentRecord } from '@workdesk/shared';
import { sanitizeCsvCell } from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Download,
  Eye,
  FilterX,
  RefreshCw,
  Search,
  SlidersHorizontal,
  UserPlus,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { ProgressBar, Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { apiRequest } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/utils';

interface CandidateRow {
  uid: string;
  candidateId: string;
  displayName: string;
  profilePhotoUrl: string;
  email: string;
  mobileNumber: string;
  departmentId: string | null;
  departmentName: string;
  batchId: string | null;
  batchName: string;
  accountStatus: string;
  emailVerified: boolean;
  firstLoginCompleted: boolean;
  mustChangePassword: boolean;
  profileCompletionPercentage: number;
  profileStatus: string;
  onboardingStatus: string;
  createdAt: string;
  lastLoginAt: string | null;
}

const ALL_COLUMNS = [
  { key: 'candidateId', label: 'Candidate ID' },
  { key: 'candidate', label: 'Candidate' },
  { key: 'email', label: 'Registered Email' },
  { key: 'mobileNumber', label: 'Mobile' },
  { key: 'department', label: 'Department' },
  { key: 'batch', label: 'Batch' },
  { key: 'accountStatus', label: 'Account Status' },
  { key: 'emailVerified', label: 'Email Verified' },
  { key: 'firstLogin', label: 'First Login' },
  { key: 'passwordChange', label: 'Password Change' },
  { key: 'profileCompletion', label: 'Profile %' },
  { key: 'onboardingStatus', label: 'Onboarding' },
  { key: 'createdAt', label: 'Created Date' },
  { key: 'lastLoginAt', label: 'Last Login' },
] as const;

export function AllCandidatesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const [search, setSearch] = React.useState(searchParams.get('search') || '');
  const [accountStatus, setAccountStatus] = React.useState(searchParams.get('accountStatus') || '');
  const [emailVerified, setEmailVerified] = React.useState(searchParams.get('emailVerified') || '');
  const [profileStatus, setProfileStatus] = React.useState(searchParams.get('profileStatus') || '');
  const [firstLoginCompleted, setFirstLoginCompleted] = React.useState(
    searchParams.get('firstLoginCompleted') || ''
  );
  const [departmentId, setDepartmentId] = React.useState(searchParams.get('departmentId') || '');
  const [batchId, setBatchId] = React.useState(searchParams.get('batchId') || '');
  const [onboardingStatus, setOnboardingStatus] = React.useState(
    searchParams.get('onboardingStatus') || ''
  );
  const [dateFrom, setDateFrom] = React.useState('');
  const [dateTo, setDateTo] = React.useState('');
  const [sortBy, setSortBy] = React.useState<'createdAt' | 'candidateId' | 'profileCompletionPercentage'>('createdAt');
  const [sortOrder, setSortOrder] = React.useState<'asc' | 'desc'>('desc');
  const [page, setPage] = React.useState(1);

  const [selectedUids, setSelectedUids] = React.useState<string[]>([]);
  const [columnsOpen, setColumnsOpen] = React.useState(false);
  const [visibleCols, setVisibleCols] = React.useState<Set<string>>(
    () => new Set(ALL_COLUMNS.map((c) => c.key))
  );

  const [confirmAction, setConfirmAction] = React.useState<{
    type: 'activate' | 'deactivate' | 'revoke';
    uid: string;
    label: string;
  } | null>(null);
  const [actionLoading, setActionLoading] = React.useState(false);
  const [feedback, setFeedback] = React.useState<string | null>(null);

  const queryStr = React.useMemo(() => {
    const p = new URLSearchParams();
    p.set('page', String(page));
    p.set('limit', '20');
    p.set('sortBy', sortBy);
    p.set('sortOrder', sortOrder);
    if (search.trim()) p.set('search', search.trim());
    if (accountStatus) p.set('accountStatus', accountStatus);
    if (emailVerified) p.set('emailVerified', emailVerified);
    if (profileStatus) p.set('profileStatus', profileStatus);
    if (firstLoginCompleted) p.set('firstLoginCompleted', firstLoginCompleted);
    if (departmentId) p.set('departmentId', departmentId);
    if (batchId) p.set('batchId', batchId);
    if (onboardingStatus) p.set('onboardingStatus', onboardingStatus);
    if (dateFrom) p.set('dateFrom', dateFrom);
    if (dateTo) p.set('dateTo', `${dateTo}T23:59:59.999Z`);
    return p.toString();
  }, [
    page,
    sortBy,
    sortOrder,
    search,
    accountStatus,
    emailVerified,
    profileStatus,
    firstLoginCompleted,
    departmentId,
    batchId,
    onboardingStatus,
    dateFrom,
    dateTo,
  ]);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['admin-candidates', queryStr],
    queryFn: async () => {
      const res = await apiRequest<CandidateRow[]>(`/admin/candidates?${queryStr}`);
      return res;
    },
  });

  const { data: departments } = useQuery({
    queryKey: ['admin-departments'],
    queryFn: async () => (await apiRequest<DepartmentRecord[]>('/admin/departments')).data,
  });

  const { data: batches } = useQuery({
    queryKey: ['admin-batches'],
    queryFn: async () => (await apiRequest<BatchRecord[]>('/admin/batches')).data,
  });

  const rows = data?.data || [];
  const meta = data?.meta || { page: 1, total: 0, totalPages: 1 };

  const clearFilters = () => {
    setSearch('');
    setAccountStatus('');
    setEmailVerified('');
    setProfileStatus('');
    setFirstLoginCompleted('');
    setDepartmentId('');
    setBatchId('');
    setOnboardingStatus('');
    setDateFrom('');
    setDateTo('');
    setPage(1);
    setSearchParams({});
  };

  const toggleCol = (key: string) => {
    setVisibleCols((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedUids.length === rows.length) setSelectedUids([]);
    else setSelectedUids(rows.map((r) => r.uid));
  };

  const toggleRow = (uid: string) => {
    setSelectedUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const exportCsv = () => {
    const target = selectedUids.length > 0 ? rows.filter((r) => selectedUids.includes(r.uid)) : rows;
    const headers = [
      'Candidate ID',
      'Name',
      'Email',
      'Mobile',
      'Department',
      'Batch',
      'Account Status',
      'Email Verified',
      'Profile Completion %',
      'Profile Status',
      'Onboarding Status',
      'Created At',
    ];
    const csvRows = [
      headers.join(','),
      ...target.map((r) =>
        [
          sanitizeCsvCell(r.candidateId),
          sanitizeCsvCell(r.displayName),
          sanitizeCsvCell(r.email),
          sanitizeCsvCell(r.mobileNumber),
          sanitizeCsvCell(r.departmentName),
          sanitizeCsvCell(r.batchName),
          sanitizeCsvCell(r.accountStatus),
          sanitizeCsvCell(r.emailVerified),
          sanitizeCsvCell(r.profileCompletionPercentage),
          sanitizeCsvCell(r.profileStatus),
          sanitizeCsvCell(r.onboardingStatus),
          sanitizeCsvCell(r.createdAt),
        ].join(',')
      ),
    ];
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `candidates-export-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const executeConfirmedAction = async () => {
    if (!confirmAction) return;
    setActionLoading(true);
    setFeedback(null);
    try {
      const endpoint =
        confirmAction.type === 'activate'
          ? `/admin/candidates/${confirmAction.uid}/activate`
          : confirmAction.type === 'deactivate'
          ? `/admin/candidates/${confirmAction.uid}/deactivate`
          : `/admin/candidates/${confirmAction.uid}/revoke-sessions`;
      await apiRequest(endpoint, { method: 'POST' });
      setFeedback(`Action completed for ${confirmAction.label}.`);
      setConfirmAction(null);
      await queryClient.invalidateQueries({ queryKey: ['admin-candidates'] });
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="All Candidates"
        description="Search, filter, and manage all provisioned candidate accounts."
        breadcrumbs={[
          { label: 'Dashboard', to: '/admin/dashboard' },
          { label: 'All Candidates' },
        ]}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void refetch()} disabled={isFetching}>
              <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={rows.length === 0}>
              <Download className="h-3.5 w-3.5" />
              Export CSV {selectedUids.length > 0 ? `(${selectedUids.length})` : ''}
            </Button>
            <Link to="/admin/candidates/create">
              <Button variant="secondary" size="sm">
                <UserPlus className="h-3.5 w-3.5" />
                Create Candidate
              </Button>
            </Link>
          </>
        }
      />

      {feedback && (
        <div className="rounded border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-[#16A34A]">
          {feedback}
        </div>
      )}

      {/* Filters Card */}
      <Card>
        <CardContent className="space-y-3 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-[#64748B]" />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search by Candidate ID, Name, Email, or Mobile..."
                className="pl-8"
              />
            </div>

            <Select
              value={accountStatus}
              onChange={(e) => {
                setAccountStatus(e.target.value);
                setPage(1);
              }}
              className="w-40"
            >
              <option value="">All Account Status</option>
              <option value="ACTIVE">Active</option>
              <option value="DISABLED">Disabled</option>
              <option value="ARCHIVED">Archived</option>
            </Select>

            <Select
              value={profileStatus}
              onChange={(e) => {
                setProfileStatus(e.target.value);
                setPage(1);
              }}
              className="w-40"
            >
              <option value="">All Profile Status</option>
              <option value="NOT_STARTED">Not Started</option>
              <option value="DRAFT">Draft</option>
              <option value="COMPLETED">Completed</option>
            </Select>

            <Select
              value={departmentId}
              onChange={(e) => {
                setDepartmentId(e.target.value);
                setPage(1);
              }}
              className="w-44"
            >
              <option value="">All Departments</option>
              {departments?.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>

            <Select
              value={batchId}
              onChange={(e) => {
                setBatchId(e.target.value);
                setPage(1);
              }}
              className="w-44"
            >
              <option value="">All Batches</option>
              {batches?.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] pt-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <Select
                value={emailVerified}
                onChange={(e) => {
                  setEmailVerified(e.target.value);
                  setPage(1);
                }}
                className="w-40"
              >
                <option value="">Email Verification</option>
                <option value="true">Verified</option>
                <option value="false">Pending</option>
              </Select>

              <Select
                value={firstLoginCompleted}
                onChange={(e) => {
                  setFirstLoginCompleted(e.target.value);
                  setPage(1);
                }}
                className="w-40"
              >
                <option value="">First Login Status</option>
                <option value="true">Logged In</option>
                <option value="false">Yet to Login</option>
              </Select>

              <Select
                value={onboardingStatus}
                onChange={(e) => {
                  setOnboardingStatus(e.target.value);
                  setPage(1);
                }}
                className="w-44"
              >
                <option value="">Onboarding Status</option>
                <option value="LOCKED">Locked</option>
                <option value="AWAITING_ASSIGNMENT">Awaiting Assignment</option>
                <option value="IN_PROGRESS">In Progress</option>
                <option value="COMPLETED">Completed</option>
              </Select>

              <Input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="w-36"
                title="Registered From"
              />
              <Input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="w-36"
                title="Registered To"
              />
            </div>

            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                <FilterX className="h-3.5 w-3.5" />
                Clear
              </Button>
              <div className="relative">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setColumnsOpen((o) => !o)}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Columns
                </Button>
                {columnsOpen && (
                  <div className="absolute right-0 z-20 mt-1 w-52 rounded-md border border-[#E2E8F0] bg-white p-2 shadow-lg">
                    {ALL_COLUMNS.map((c) => (
                      <label
                        key={c.key}
                        className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs hover:bg-slate-50"
                      >
                        <input
                          type="checkbox"
                          checked={visibleCols.has(c.key)}
                          onChange={() => toggleCol(c.key)}
                        />
                        <span>{c.label}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Table */}
      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="space-y-3 p-5">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : rows.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No matching candidates found"
                description="Try adjusting your search or filter criteria, or create a new candidate account."
                action={
                  <Link to="/admin/candidates/create">
                    <Button size="sm" variant="secondary">
                      Create Candidate
                    </Button>
                  </Link>
                }
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  <tr>
                    <th className="px-3 py-3">
                      <input
                        type="checkbox"
                        checked={selectedUids.length === rows.length && rows.length > 0}
                        onChange={toggleSelectAll}
                        aria-label="Select all rows"
                      />
                    </th>
                    {visibleCols.has('candidateId') && (
                      <th className="cursor-pointer px-3 py-3" onClick={() => {
                        setSortBy('candidateId');
                        setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
                      }}>
                        Candidate ID
                      </th>
                    )}
                    {visibleCols.has('candidate') && <th className="px-3 py-3">Candidate</th>}
                    {visibleCols.has('email') && <th className="px-3 py-3">Registered Email</th>}
                    {visibleCols.has('mobileNumber') && <th className="px-3 py-3">Mobile</th>}
                    {visibleCols.has('department') && <th className="px-3 py-3">Department</th>}
                    {visibleCols.has('batch') && <th className="px-3 py-3">Batch</th>}
                    {visibleCols.has('accountStatus') && <th className="px-3 py-3">Account</th>}
                    {visibleCols.has('emailVerified') && <th className="px-3 py-3">Email Verif.</th>}
                    {visibleCols.has('firstLogin') && <th className="px-3 py-3">First Login</th>}
                    {visibleCols.has('passwordChange') && <th className="px-3 py-3">Password</th>}
                    {visibleCols.has('profileCompletion') && <th className="px-3 py-3">Profile %</th>}
                    {visibleCols.has('onboardingStatus') && <th className="px-3 py-3">Onboarding</th>}
                    {visibleCols.has('createdAt') && <th className="px-3 py-3">Created</th>}
                    {visibleCols.has('lastLoginAt') && <th className="px-3 py-3">Last Login</th>}
                    <th className="px-3 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] bg-white">
                  {rows.map((r) => (
                    <tr key={r.uid} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2.5">
                        <input
                          type="checkbox"
                          checked={selectedUids.includes(r.uid)}
                          onChange={() => toggleRow(r.uid)}
                          aria-label={`Select ${r.candidateId}`}
                        />
                      </td>
                      {visibleCols.has('candidateId') && (
                        <td className="whitespace-nowrap px-3 py-2.5 font-mono font-semibold text-[#0F172A]">
                          <Link to={`/admin/candidates/${r.uid}`} className="hover:text-[#2563EB] hover:underline">
                            {r.candidateId}
                          </Link>
                        </td>
                      )}
                      {visibleCols.has('candidate') && (
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            {r.profilePhotoUrl ? (
                              <img
                                src={r.profilePhotoUrl}
                                alt={r.displayName}
                                className="h-7 w-7 rounded-full object-cover"
                              />
                            ) : (
                              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[10px] font-semibold text-[#10243B]">
                                {r.displayName === 'Profile Not Completed'
                                  ? 'NP'
                                  : r.displayName.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            <span
                              className={
                                r.displayName === 'Profile Not Completed'
                                  ? 'italic text-[#64748B]'
                                  : 'font-medium text-[#0F172A]'
                              }
                            >
                              {r.displayName}
                            </span>
                          </div>
                        </td>
                      )}
                      {visibleCols.has('email') && <td className="px-3 py-2.5 text-[#0F172A]">{r.email}</td>}
                      {visibleCols.has('mobileNumber') && (
                        <td className="px-3 py-2.5 text-[#64748B]">{r.mobileNumber || '—'}</td>
                      )}
                      {visibleCols.has('department') && (
                        <td className="px-3 py-2.5 text-[#0F172A]">{r.departmentName || '—'}</td>
                      )}
                      {visibleCols.has('batch') && (
                        <td className="px-3 py-2.5 text-[#0F172A]">{r.batchName || '—'}</td>
                      )}
                      {visibleCols.has('accountStatus') && (
                        <td className="px-3 py-2.5">
                          <StatusBadge status={r.accountStatus} />
                        </td>
                      )}
                      {visibleCols.has('emailVerified') && (
                        <td className="px-3 py-2.5">
                          <Badge variant={r.emailVerified ? 'success' : 'warning'}>
                            {r.emailVerified ? 'Verified' : 'Pending'}
                          </Badge>
                        </td>
                      )}
                      {visibleCols.has('firstLogin') && (
                        <td className="px-3 py-2.5">
                          <Badge variant={r.firstLoginCompleted ? 'success' : 'default'}>
                            {r.firstLoginCompleted ? 'Completed' : 'Pending'}
                          </Badge>
                        </td>
                      )}
                      {visibleCols.has('passwordChange') && (
                        <td className="px-3 py-2.5">
                          <Badge variant={r.mustChangePassword ? 'warning' : 'success'}>
                            {r.mustChangePassword ? 'Pending' : 'Updated'}
                          </Badge>
                        </td>
                      )}
                      {visibleCols.has('profileCompletion') && (
                        <td className="w-28 px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <ProgressBar value={r.profileCompletionPercentage} className="h-1.5" />
                            <span className="text-[11px] font-medium text-[#0F172A]">
                              {r.profileCompletionPercentage}%
                            </span>
                          </div>
                        </td>
                      )}
                      {visibleCols.has('onboardingStatus') && (
                        <td className="px-3 py-2.5">
                          <StatusBadge status={r.onboardingStatus} />
                        </td>
                      )}
                      {visibleCols.has('createdAt') && (
                        <td className="whitespace-nowrap px-3 py-2.5 text-[#64748B]">
                          {formatDate(r.createdAt)}
                        </td>
                      )}
                      {visibleCols.has('lastLoginAt') && (
                        <td className="whitespace-nowrap px-3 py-2.5 text-[#64748B]">
                          {formatDateTime(r.lastLoginAt)}
                        </td>
                      )}
                      <td className="whitespace-nowrap px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Link to={`/admin/candidates/${r.uid}`}>
                            <Button size="sm" variant="outline">
                              <Eye className="h-3.5 w-3.5" />
                              View
                            </Button>
                          </Link>
                          {r.accountStatus === 'ACTIVE' ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-[#DC2626]"
                              onClick={() =>
                                setConfirmAction({
                                  type: 'deactivate',
                                  uid: r.uid,
                                  label: r.candidateId,
                                })
                              }
                            >
                              Disable
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-[#16A34A]"
                              onClick={() =>
                                setConfirmAction({
                                  type: 'activate',
                                  uid: r.uid,
                                  label: r.candidateId,
                                })
                              }
                            >
                              Enable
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

          {/* Pagination */}
          {meta.totalPages && meta.totalPages > 1 ? (
            <div className="flex items-center justify-between border-t border-[#E2E8F0] px-4 py-3 text-xs text-[#64748B]">
              <span>
                Page {meta.page} of {meta.totalPages} ({meta.total} total)
              </span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page >= (meta.totalPages || 1)}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Confirmation Dialog */}
      <Dialog
        open={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        title="Confirm Administrative Action"
        description={`Are you sure you want to ${confirmAction?.type} account ${confirmAction?.label}?`}
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={() => setConfirmAction(null)}>
            Cancel
          </Button>
          <Button
            variant={confirmAction?.type === 'deactivate' ? 'danger' : 'primary'}
            loading={actionLoading}
            onClick={() => void executeConfirmedAction()}
          >
            Confirm
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
