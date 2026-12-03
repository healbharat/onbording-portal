import * as React from 'react';
import type {
  EmailDeliveryLogRecord,
  InterviewDashboardStats,
  InterviewEventRecord,
  InterviewFeedbackRecord,
  InterviewRecommendation,
  InterviewRecord,
} from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarClock,
  CheckCircle2,
  Copy,
  Eye,
  Mail,
  MessageSquarePlus,
  PauseCircle,
  Plus,
  RefreshCw,
  Search,
  UserPlus,
  Video,
  XCircle,
} from 'lucide-react';
import { Link } from 'react-router-dom';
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
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';

interface InterviewDetailResponse {
  interview: InterviewRecord;
  feedback: InterviewFeedbackRecord | null;
  events: InterviewEventRecord[];
  emailLogs: EmailDeliveryLogRecord[];
}

interface DecisionPreviewResponse {
  to: string;
  candidateName: string;
  eventKey: string;
  subject: string;
  text: string;
  html: string;
}

export function InterviewDashboardPage({
  mode = 'dashboard',
  basePath = '/admin/interviews',
}: {
  mode?: 'dashboard' | 'all' | 'results';
  basePath?: string;
}) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const hasPerm = React.useCallback(
    (perm: string) => isAdmin || Boolean(user?.permissions?.includes(perm)),
    [isAdmin, user?.permissions]
  );

  const queryClient = useQueryClient();
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('');
  const [resultFilter, setResultFilter] = React.useState(mode === 'results' ? 'SELECTED' : '');
  const [mineOnly, setMineOnly] = React.useState(false);
  const [feedbackMsg, setFeedbackMsg] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  // Modals
  const [detailId, setDetailId] = React.useState<string | null>(null);
  const [rescheduleTarget, setRescheduleTarget] = React.useState<InterviewRecord | null>(null);
  const [rescheduleForm, setRescheduleForm] = React.useState({
    interviewDate: '',
    interviewStartTime: '11:00',
    durationMinutes: 30,
    timeZone: 'Asia/Kolkata',
    googleMeetLink: '',
    reason: '',
  });
  const [cancelTarget, setCancelTarget] = React.useState<InterviewRecord | null>(null);
  const [cancelReason, setCancelReason] = React.useState('');

  const [fbTarget, setFbTarget] = React.useState<InterviewRecord | null>(null);
  const [fbForm, setFbForm] = React.useState({
    technicalKnowledge: 4,
    communicationSkills: 4,
    problemSolving: 4,
    projectKnowledge: 4,
    overallRating: 4,
    interviewerFeedback: '',
    internalRemarks: '',
    recommendation: 'HIRE' as InterviewRecommendation,
  });

  const [decisionModal, setDecisionModal] = React.useState<{
    interview: InterviewRecord;
    decision: 'SELECTED' | 'REJECTED' | 'ON_HOLD';
  } | null>(null);
  const [decisionOverride, setDecisionOverride] = React.useState(false);
  const [decisionOverrideReason, setDecisionOverrideReason] = React.useState('');
  const [decisionSendEmail, setDecisionSendEmail] = React.useState(true);

  const [convertTarget, setConvertTarget] = React.useState<InterviewRecord | null>(null);
  const [convertPassword, setConvertPassword] = React.useState('');
  const [convertConfirmed, setConvertConfirmed] = React.useState(false);

  const { data: stats } = useQuery({
    queryKey: ['admin-interviews-dashboard', mineOnly],
    queryFn: async () =>
      (
        await apiRequest<InterviewDashboardStats>(
          `/admin/interviews/dashboard${mineOnly ? '?mineOnly=true' : ''}`
        )
      ).data,
  });

  const { data: interviews, isLoading } = useQuery({
    queryKey: ['admin-interviews', statusFilter, resultFilter, search, mineOnly],
    queryFn: async () => {
      const qs = new URLSearchParams();
      if (statusFilter) qs.set('status', statusFilter);
      if (resultFilter) qs.set('result', resultFilter);
      if (search.trim()) qs.set('search', search.trim());
      if (mineOnly) qs.set('mineOnly', 'true');
      const q = qs.toString() ? `?${qs.toString()}` : '';
      return (await apiRequest<InterviewRecord[]>(`/admin/interviews${q}`)).data;
    },
  });

  const { data: detailData } = useQuery({
    queryKey: ['admin-interview-detail', detailId],
    queryFn: async () =>
      (await apiRequest<InterviewDetailResponse>(`/admin/interviews/${detailId}`)).data,
    enabled: Boolean(detailId),
  });

  const { data: decisionPreview, isFetching: previewLoading } = useQuery({
    queryKey: [
      'admin-interview-decision-preview',
      decisionModal?.interview.id,
      decisionModal?.decision,
    ],
    queryFn: async () =>
      (
        await apiRequest<DecisionPreviewResponse>(
          `/admin/interviews/${decisionModal!.interview.id}/decision-preview?decision=${decisionModal!.decision}`
        )
      ).data,
    enabled: Boolean(decisionModal),
  });

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admin-interviews'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-interviews-dashboard'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-interview-detail'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-interview-email-logs'] }),
    ]);
  };

  const handleCopyMeet = async (link: string) => {
    await navigator.clipboard.writeText(link);
    setFeedbackMsg('Google Meet link copied to clipboard.');
  };

  const handleResend = async (item: InterviewRecord) => {
    setBusyId(item.id);
    setErrorMsg(null);
    setFeedbackMsg(null);
    try {
      const res = await apiRequest<{ emailResult: { message: string } }>(
        `/admin/interviews/${item.id}/resend-invitation`,
        { method: 'POST' }
      );
      setFeedbackMsg(`Invitation resent to ${item.candidateEmail}: ${res.data.emailResult.message}`);
      await invalidateAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to resend invitation');
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkCompleted = async (item: InterviewRecord) => {
    setBusyId(item.id);
    setErrorMsg(null);
    setFeedbackMsg(null);
    try {
      await apiRequest(`/admin/interviews/${item.id}/complete`, {
        method: 'POST',
        body: JSON.stringify({ outcome: 'INTERVIEW_COMPLETED' }),
      });
      setFeedbackMsg(`Interview ${item.interviewId} marked as completed.`);
      await invalidateAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to mark completed');
    } finally {
      setBusyId(null);
    }
  };

  const handleRescheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleTarget) return;
    setBusyId(rescheduleTarget.id);
    setErrorMsg(null);
    try {
      await apiRequest(`/admin/interviews/${rescheduleTarget.id}/reschedule`, {
        method: 'POST',
        body: JSON.stringify(rescheduleForm),
      });
      setFeedbackMsg(`Interview ${rescheduleTarget.interviewId} rescheduled.`);
      setRescheduleTarget(null);
      await invalidateAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Reschedule failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    setBusyId(cancelTarget.id);
    setErrorMsg(null);
    try {
      await apiRequest(`/admin/interviews/${cancelTarget.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: cancelReason }),
      });
      setFeedbackMsg(`Interview ${cancelTarget.interviewId} cancelled.`);
      setCancelTarget(null);
      setCancelReason('');
      await invalidateAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Cancellation failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fbTarget) return;
    setBusyId(fbTarget.id);
    setErrorMsg(null);
    try {
      await apiRequest(`/admin/interviews/${fbTarget.id}/feedback`, {
        method: 'POST',
        body: JSON.stringify(fbForm),
      });
      setFeedbackMsg(`Admin-only feedback saved for ${fbTarget.interviewId}.`);
      setFbTarget(null);
      await invalidateAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save feedback');
    } finally {
      setBusyId(null);
    }
  };

  const handleDecisionConfirm = async () => {
    if (!decisionModal) return;
    setBusyId(decisionModal.interview.id);
    setErrorMsg(null);
    try {
      await apiRequest(`/admin/interviews/${decisionModal.interview.id}/decision`, {
        method: 'POST',
        body: JSON.stringify({
          decision: decisionModal.decision,
          sendEmail: decisionSendEmail,
          overrideBeforeCompletion: decisionOverride,
          overrideReason: decisionOverride ? decisionOverrideReason : null,
        }),
      });
      setFeedbackMsg(
        `Decision ${decisionModal.decision} recorded for ${decisionModal.interview.interviewId}. No onboarding account was created.`
      );
      setDecisionModal(null);
      setDecisionOverride(false);
      setDecisionOverrideReason('');
      await invalidateAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to record decision');
    } finally {
      setBusyId(null);
    }
  };

  const handleConvertSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!convertTarget) return;
    setBusyId(convertTarget.id);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ candidateId: string }>(
        `/admin/interviews/${convertTarget.id}/create-onboarding-account`,
        {
          method: 'POST',
          body: JSON.stringify({
            confirmCreateAccount: convertConfirmed,
            temporaryPassword: convertPassword,
            requirePasswordChange: true,
          }),
        }
      );
      setFeedbackMsg(
        `Onboarding account ${res.data.candidateId} created explicitly from ${convertTarget.interviewId}.`
      );
      setConvertTarget(null);
      setConvertPassword('');
      setConvertConfirmed(false);
      await invalidateAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create onboarding account');
    } finally {
      setBusyId(null);
    }
  };

  const pageTitle =
    mode === 'all'
      ? 'All Interviews'
      : mode === 'results'
      ? 'Interview Results'
      : 'Interview Dashboard';

  const kpis = [
    { label: 'Total Interviews', value: stats?.total ?? 0 },
    { label: 'Scheduled', value: stats?.scheduled ?? 0 },
    { label: "Today's Interviews", value: stats?.today ?? 0 },
    { label: 'Upcoming', value: stats?.upcoming ?? 0 },
    { label: 'Completed', value: stats?.completed ?? 0 },
    { label: 'Selected', value: stats?.selected ?? 0 },
    { label: 'Rejected', value: stats?.rejected ?? 0 },
    { label: 'On Hold', value: stats?.onHold ?? 0 },
    { label: 'Cancelled', value: stats?.cancelled ?? 0 },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={pageTitle}
        description="Standalone Interview Management — independent of candidate accounts and DP01–DP10 onboarding."
        breadcrumbs={[
          {
            label: basePath === '/hr/interviews' ? 'Interview Dashboard' : 'Dashboard',
            to: basePath === '/hr/interviews' ? '/hr/dashboard' : '/admin/dashboard',
          },
          { label: 'Interview Management' },
        ]}
        actions={
          hasPerm('interviews.create') ? (
            <Link to={`${basePath}/create`}>
              <Button variant="primary" size="sm">
                <Plus className="h-4 w-4" />
                Schedule Interview
              </Button>
            </Link>
          ) : undefined
        }
      />

      {feedbackMsg && (
        <div className="rounded border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">
          {feedbackMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-[#DC2626]">
          {errorMsg}
        </div>
      )}

      {mode === 'dashboard' && (
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {kpis.map((k) => (
            <Card key={k.label}>
              <CardContent className="py-3.5">
                <p className="text-[11px] font-medium text-[#64748B]">{k.label}</p>
                <p className="mt-1 text-2xl font-bold text-[#0F172A]">{k.value}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Card>
        <CardHeader className="flex flex-col gap-3 border-b border-[#E2E8F0] pb-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle>Interviews ({interviews?.length ?? 0})</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-60">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#64748B]" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search ID, name, email, position..."
                className="h-8 pl-8 text-xs"
              />
            </div>
            <Select
              aria-label="Filter interview status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-8 w-44 text-xs"
            >
              <option value="">All Statuses</option>
              <option value="SCHEDULED">Scheduled</option>
              <option value="RESCHEDULED">Rescheduled</option>
              <option value="INTERVIEW_COMPLETED">Completed</option>
              <option value="SELECTED">Selected</option>
              <option value="REJECTED">Rejected</option>
              <option value="ON_HOLD">On Hold</option>
              <option value="CANCELLED">Cancelled</option>
              <option value="NO_SHOW">No Show</option>
            </Select>
            <Select
              aria-label="Filter interview result"
              value={resultFilter}
              onChange={(e) => setResultFilter(e.target.value)}
              className="h-8 w-36 text-xs"
            >
              <option value="">All Results</option>
              <option value="PENDING">Pending</option>
              <option value="SELECTED">Selected</option>
              <option value="REJECTED">Rejected</option>
              <option value="ON_HOLD">On Hold</option>
            </Select>
            <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded border border-[#E2E8F0] bg-white px-2.5 text-xs text-[#0F172A]">
              <input
                type="checkbox"
                checked={mineOnly}
                onChange={(e) => setMineOnly(e.target.checked)}
              />
              My Interviews
            </label>
          </div>
        </CardHeader>

        <CardContent className="overflow-x-auto p-0">
          {isLoading ? (
            <div className="p-4">
              <Skeleton className="h-32 w-full" />
            </div>
          ) : !interviews || interviews.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No interviews found"
                description="Schedule an interview to generate a Google Meet link and send an invitation email."
              />
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] uppercase text-[#64748B]">
                <tr>
                  <th className="px-3 py-2.5">Interview ID</th>
                  <th className="px-3 py-2.5">Applicant</th>
                  <th className="px-3 py-2.5">Position</th>
                  <th className="px-3 py-2.5">Date &amp; Time</th>
                  <th className="px-3 py-2.5">Interviewer</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Result</th>
                  <th className="px-3 py-2.5">Email</th>
                  <th className="px-3 py-2.5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {interviews.map((item) => {
                  const isFinal = item.status === 'SELECTED' || item.status === 'REJECTED';
                  const isCancelled = item.status === 'CANCELLED';
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/60">
                      <td className="px-3 py-2.5 font-mono font-medium text-[#0F172A]">
                        {item.interviewId}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-medium text-[#0F172A]">{item.candidateName}</div>
                        <div className="text-[11px] text-[#64748B]">{item.candidateEmail}</div>
                      </td>
                      <td className="px-3 py-2.5">{item.position}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div>{item.interviewDate}</div>
                        <div className="text-[11px] text-[#64748B]">
                          {item.interviewStartTime} ({item.durationMinutes}m)
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div>{item.interviewerName}</div>
                        <div className="text-[11px] text-[#64748B]">{item.interviewerEmail}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusBadge status={item.status} />
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusBadge status={item.finalResult} />
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusBadge status={item.emailStatus} />
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap gap-1">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setDetailId(item.id)}
                            title="View Details"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </Button>
                          {item.googleMeetLink && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => void handleCopyMeet(item.googleMeetLink!)}
                              title="Copy Meet Link"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {!isFinal && !isCancelled && (
                            <>
                              {hasPerm('interviews.email_resend') && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busyId === item.id}
                                  onClick={() => void handleResend(item)}
                                  title="Resend Invitation"
                                >
                                  <Mail className="h-3.5 w-3.5" />
                                </Button>
                              )}
                              {hasPerm('interviews.reschedule') && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setRescheduleTarget(item);
                                    setRescheduleForm({
                                      interviewDate: item.interviewDate,
                                      interviewStartTime: item.interviewStartTime,
                                      durationMinutes: item.durationMinutes,
                                      timeZone: item.timeZone || 'Asia/Kolkata',
                                      googleMeetLink: item.googleMeetLink || '',
                                      reason: '',
                                    });
                                  }}
                                  title="Reschedule"
                                >
                                  <CalendarClock className="h-3.5 w-3.5" />
                                </Button>
                              )}
                              {hasPerm('interviews.cancel') && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => setCancelTarget(item)}
                                  title="Cancel Interview"
                                >
                                  <XCircle className="h-3.5 w-3.5 text-[#DC2626]" />
                                </Button>
                              )}
                            </>
                          )}
                          {hasPerm('interviews.edit') &&
                            ['SCHEDULED', 'RESCHEDULED', 'ON_HOLD'].includes(item.status) && (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busyId === item.id}
                                onClick={() => void handleMarkCompleted(item)}
                                title="Mark Completed"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                              </Button>
                            )}
                          {hasPerm('interviews.feedback') && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setFbTarget(item);
                                setFbForm({
                                  technicalKnowledge: 4,
                                  communicationSkills: 4,
                                  problemSolving: 4,
                                  projectKnowledge: 4,
                                  overallRating: 4,
                                  interviewerFeedback: '',
                                  internalRemarks: '',
                                  recommendation: 'HIRE',
                                });
                              }}
                              title="Add Feedback"
                            >
                              <MessageSquarePlus className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {hasPerm('interviews.finalize_result') && !isFinal && !isCancelled && (
                            <>
                              <Button
                                size="sm"
                                variant="primary"
                                onClick={() =>
                                  setDecisionModal({ interview: item, decision: 'SELECTED' })
                                }
                              >
                                Select
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                onClick={() =>
                                  setDecisionModal({ interview: item, decision: 'REJECTED' })
                                }
                              >
                                Reject
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  setDecisionModal({ interview: item, decision: 'ON_HOLD' })
                                }
                                title="Put On Hold"
                              >
                                <PauseCircle className="h-3.5 w-3.5" />
                              </Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      {/* Detail Modal */}
      <Dialog
        open={Boolean(detailId)}
        onClose={() => setDetailId(null)}
        title={`Interview Details — ${detailData?.interview.interviewId || ''}`}
        className="max-h-[90vh] max-w-3xl overflow-y-auto"
      >
        {detailData ? (
          <div className="space-y-4 text-xs">
            <div className="grid gap-2 rounded border border-[#E2E8F0] bg-[#F8FAFC] p-3 sm:grid-cols-2">
              <p><strong>Candidate:</strong> {detailData.interview.candidateName}</p>
              <p><strong>Email:</strong> {detailData.interview.candidateEmail}</p>
              <p><strong>Position:</strong> {detailData.interview.position}</p>
              <p><strong>Type:</strong> {detailData.interview.interviewType}</p>
              <p>
                <strong>Schedule:</strong> {detailData.interview.interviewDate}{' '}
                {detailData.interview.interviewStartTime} ({detailData.interview.timeZone})
              </p>
              <p><strong>Interviewer:</strong> {detailData.interview.interviewerName}</p>
              <p><strong>Status:</strong> {detailData.interview.status}</p>
              <p><strong>Result:</strong> {detailData.interview.finalResult}</p>
            </div>

            {detailData.interview.googleMeetLink && (
              <div className="flex items-center justify-between rounded border border-blue-200 bg-blue-50/50 p-3">
                <div className="flex items-center gap-2">
                  <Video className="h-4 w-4 text-[#2563EB]" />
                  <a
                    href={detailData.interview.googleMeetLink}
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium text-[#2563EB] hover:underline"
                  >
                    {detailData.interview.googleMeetLink}
                  </a>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void handleCopyMeet(detailData.interview.googleMeetLink!)}
                >
                  Copy
                </Button>
              </div>
            )}

            {detailData.feedback && (
              <div className="rounded border border-[#E2E8F0] p-3 space-y-1">
                <p className="font-semibold text-[#0F172A]">
                  Admin-Only Feedback ({detailData.feedback.recommendation} · Overall{' '}
                  {detailData.feedback.overallRating}/5)
                </p>
                <p>
                  Tech: {detailData.feedback.technicalKnowledge}/5 · Comm:{' '}
                  {detailData.feedback.communicationSkills}/5 · Problem Solving:{' '}
                  {detailData.feedback.problemSolving}/5 · Project:{' '}
                  {detailData.feedback.projectKnowledge}/5
                </p>
                <p className="text-[#475569]">{detailData.feedback.interviewerFeedback}</p>
                {detailData.feedback.internalRemarks && (
                  <p className="text-slate-500">
                    Internal Remarks: {detailData.feedback.internalRemarks}
                  </p>
                )}
              </div>
            )}

            {detailData.interview.status === 'SELECTED' && (
              <div className="flex items-center justify-between rounded border border-emerald-200 bg-emerald-50/60 p-3">
                <div>
                  <p className="font-semibold text-emerald-900">
                    Interview Selected (Independent of Onboarding)
                  </p>
                  <p className="text-[11px] text-emerald-800">
                    {detailData.interview.convertedCandidateUid
                      ? `Onboarding account already created (UID: ${detailData.interview.convertedCandidateUid}).`
                      : 'Selection does NOT automatically start DP01–DP10 onboarding. Use the explicit button only when HR is ready.'}
                  </p>
                </div>
                {isAdmin && !detailData.interview.convertedCandidateUid && (
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      setConvertTarget(detailData.interview);
                      setDetailId(null);
                    }}
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Create Onboarding Account
                  </Button>
                )}
              </div>
            )}

            <div>
              <p className="mb-1.5 font-semibold text-[#0F172A]">Audit Timeline</p>
              <div className="max-h-40 divide-y divide-[#E2E8F0] overflow-y-auto rounded border border-[#E2E8F0]">
                {detailData.events.map((ev) => (
                  <div key={ev.id} className="px-3 py-2">
                    <div className="flex justify-between">
                      <span className="font-medium">{ev.eventType}</span>
                      <span className="text-slate-400">{formatDateTime(ev.createdAt)}</span>
                    </div>
                    <p className="text-[#64748B]">{ev.description}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <Skeleton className="h-40 w-full" />
        )}
      </Dialog>

      {/* Reschedule Modal */}
      <Dialog
        open={Boolean(rescheduleTarget)}
        onClose={() => setRescheduleTarget(null)}
        title={`Reschedule ${rescheduleTarget?.interviewId || ''}`}
      >
        <form onSubmit={(e) => void handleRescheduleSubmit(e)} className="space-y-3 text-xs">
          <Input
            type="date"
            required
            value={rescheduleForm.interviewDate}
            onChange={(e) => setRescheduleForm((f) => ({ ...f, interviewDate: e.target.value }))}
          />
          <div className="grid grid-cols-2 gap-2">
            <Input
              type="time"
              required
              value={rescheduleForm.interviewStartTime}
              onChange={(e) =>
                setRescheduleForm((f) => ({ ...f, interviewStartTime: e.target.value }))
              }
            />
            <Select
              value={String(rescheduleForm.durationMinutes)}
              onChange={(e) =>
                setRescheduleForm((f) => ({ ...f, durationMinutes: Number(e.target.value) }))
              }
            >
              <option value="15">15 min</option>
              <option value="30">30 min</option>
              <option value="45">45 min</option>
              <option value="60">60 min</option>
            </Select>
          </div>
          <div>
            <label className="mb-1 block font-medium">Google Meet Link</label>
            <Input
              type="url"
              required
              value={rescheduleForm.googleMeetLink}
              onChange={(e) => setRescheduleForm((f) => ({ ...f, googleMeetLink: e.target.value }))}
              placeholder="https://meet.google.com/abc-defg-hij"
            />
          </div>
          <Textarea
            placeholder="Reason for rescheduling (optional)"
            value={rescheduleForm.reason}
            onChange={(e) => setRescheduleForm((f) => ({ ...f, reason: e.target.value }))}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRescheduleTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={Boolean(busyId)}>
              <RefreshCw className="h-3.5 w-3.5" />
              Confirm Reschedule
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Cancel Modal */}
      <Dialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title={`Cancel Interview — ${cancelTarget?.interviewId || ''}`}
      >
        <form onSubmit={(e) => void handleCancelSubmit(e)} className="space-y-3 text-xs">
          <Textarea
            required
            placeholder="Cancellation reason (minimum 3 characters)..."
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCancelTarget(null)}>
              Close
            </Button>
            <Button type="submit" variant="danger" disabled={Boolean(busyId)}>
              Confirm Cancel &amp; Notify
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Feedback Modal */}
      <Dialog
        open={Boolean(fbTarget)}
        onClose={() => setFbTarget(null)}
        title={`Admin Interview Feedback — ${fbTarget?.interviewId || ''}`}
      >
        <form onSubmit={(e) => void handleFeedbackSubmit(e)} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['technicalKnowledge', 'Technical Knowledge (1-5)'],
                ['communicationSkills', 'Communication (1-5)'],
                ['problemSolving', 'Problem Solving (1-5)'],
                ['projectKnowledge', 'Project Knowledge (1-5)'],
                ['overallRating', 'Overall Rating (1-5)'],
              ] as const
            ).map(([field, label]) => (
              <div key={field}>
                <label className="mb-1 block font-medium">{label}</label>
                <Input
                  type="number"
                  min={1}
                  max={5}
                  required
                  value={fbForm[field]}
                  onChange={(e) => setFbForm((f) => ({ ...f, [field]: Number(e.target.value) }))}
                />
              </div>
            ))}
            <div>
              <label className="mb-1 block font-medium">Recommendation</label>
              <Select
                value={fbForm.recommendation}
                onChange={(e) =>
                  setFbForm((f) => ({
                    ...f,
                    recommendation: e.target.value as InterviewRecommendation,
                  }))
                }
              >
                <option value="STRONG_HIRE">Strong Hire</option>
                <option value="HIRE">Hire</option>
                <option value="HOLD">Hold</option>
                <option value="NO_HIRE">No Hire</option>
              </Select>
            </div>
          </div>
          <Textarea
            required
            placeholder="Interviewer feedback (Admin-only)..."
            value={fbForm.interviewerFeedback}
            onChange={(e) => setFbForm((f) => ({ ...f, interviewerFeedback: e.target.value }))}
          />
          <Textarea
            placeholder="Internal remarks (Admin-only, optional)..."
            value={fbForm.internalRemarks}
            onChange={(e) => setFbForm((f) => ({ ...f, internalRemarks: e.target.value }))}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setFbTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={Boolean(busyId)}>
              Save Admin Feedback
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Decision Confirmation + Email Preview Modal */}
      <Dialog
        open={Boolean(decisionModal)}
        onClose={() => setDecisionModal(null)}
        title={`Confirm ${decisionModal?.decision || ''} Decision — ${
          decisionModal?.interview.interviewId || ''
        }`}
        className="max-h-[90vh] max-w-2xl overflow-y-auto"
      >
        {decisionModal && (
          <div className="space-y-3 text-xs">
            <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <p>
                <strong>Recipient:</strong> {decisionModal.interview.candidateName} (
                {decisionModal.interview.candidateEmail})
              </p>
              <p>
                <strong>Decision:</strong> <Badge>{decisionModal.decision}</Badge>
              </p>
              {decisionModal.decision === 'SELECTED' && (
                <p className="mt-1 text-[11px] text-emerald-700">
                  Selection closes the interview workflow and does NOT create a student onboarding
                  account or issue an Offer Letter.
                </p>
              )}
            </div>

            {!['INTERVIEW_COMPLETED', 'RESULT_PENDING', 'ON_HOLD'].includes(
              decisionModal.interview.status
            ) && (
              <div className="space-y-2 rounded border border-amber-200 bg-amber-50 p-3 text-amber-900">
                <label className="flex items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={decisionOverride}
                    onChange={(e) => setDecisionOverride(e.target.checked)}
                  />
                  Administrative Override (Interview is currently {decisionModal.interview.status})
                </label>
                {decisionOverride && (
                  <Input
                    required
                    placeholder="Audit reason for finalizing before completion..."
                    value={decisionOverrideReason}
                    onChange={(e) => setDecisionOverrideReason(e.target.value)}
                  />
                )}
              </div>
            )}

            <label className="flex items-center gap-2 font-medium">
              <input
                type="checkbox"
                checked={decisionSendEmail}
                onChange={(e) => setDecisionSendEmail(e.target.checked)}
              />
              Send official decision email to {decisionModal.interview.candidateEmail}
            </label>

            {decisionSendEmail && (
              <div className="rounded border border-[#E2E8F0] bg-white p-3">
                <p className="mb-1 font-semibold text-[#0F172A]">
                  Email Preview {previewLoading ? '(Loading...)' : ''}
                </p>
                {decisionPreview && (
                  <>
                    <p className="mb-2 text-[#475569]">
                      <strong>Subject:</strong> {decisionPreview.subject}
                    </p>
                    <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap rounded bg-slate-50 p-2.5 font-sans text-[11px] text-[#1E293B]">
                      {decisionPreview.text}
                    </pre>
                  </>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setDecisionModal(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant={decisionModal.decision === 'REJECTED' ? 'danger' : 'primary'}
                disabled={Boolean(busyId)}
                onClick={() => void handleDecisionConfirm()}
              >
                Confirm {decisionModal.decision}
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      {/* Explicit Separate Onboarding Account Creation Modal */}
      <Dialog
        open={Boolean(convertTarget)}
        onClose={() => setConvertTarget(null)}
        title={`Create Onboarding Account from ${convertTarget?.interviewId || ''}`}
      >
        {convertTarget && (
          <form onSubmit={(e) => void handleConvertSubmit(e)} className="space-y-3 text-xs">
            <p className="text-[#475569]">
              Explicitly provision a separate WorkDesk candidate account for{' '}
              <strong>{convertTarget.candidateName}</strong> ({convertTarget.candidateEmail}).
            </p>
            <div>
              <label className="mb-1 block font-medium">
                Temporary Password (min 10 chars, upper, lower, number, special) *
              </label>
              <Input
                type="text"
                required
                minLength={10}
                value={convertPassword}
                onChange={(e) => setConvertPassword(e.target.value)}
                placeholder="Enter secure temporary password"
              />
            </div>
            <label className="flex items-center gap-2 font-medium text-[#0F172A]">
              <input
                type="checkbox"
                checked={convertConfirmed}
                onChange={(e) => setConvertConfirmed(e.target.checked)}
              />
              I confirm creating a new WorkDesk onboarding account for this selected applicant.
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setConvertTarget(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                disabled={!convertConfirmed || Boolean(busyId)}
              >
                Create Onboarding Account
              </Button>
            </div>
          </form>
        )}
      </Dialog>
    </div>
  );
}
