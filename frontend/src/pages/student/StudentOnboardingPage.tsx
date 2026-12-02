import * as React from 'react';
import {
  formatCandidateDisplayName,
  type CandidateRecord,
  type CandidateTaskItem,
  type OnboardingApprovalRecord,
  type WorkflowAssignmentRecord,
} from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Download,
  Lock,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { ProgressBar, Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Textarea } from '@/components/ui/Textarea';
import { apiRequest, fetchAuthorizedBlob } from '@/lib/api';
import { cn, formatDate, formatDateTime } from '@/lib/utils';

interface StudentOnboardingData {
  candidate: CandidateRecord;
  assignment: WorkflowAssignmentRecord | null;
  tasks: CandidateTaskItem[];
  approval: OnboardingApprovalRecord | null;
}

const TASK_ROUTE_MAP: Record<string, string> = {
  DP01: '/student/offer-letter',
  DP02: '/student/policies',
  DP03: '/student/policies',
  DP04: '/student/documents',
  DP06: '/student/agreements',
  DP07: '/student/agreements',
  DP08: '/student/policies',
};

export function StudentOnboardingPage() {
  const { taskId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [declOpen, setDeclOpen] = React.useState(false);
  const [withdrawOpen, setWithdrawOpen] = React.useState(false);
  const [signatureName, setSignatureName] = React.useState('');
  const [confirmedItems, setConfirmedItems] = React.useState<string[]>([]);
  const [declConfirmed, setDeclConfirmed] = React.useState(false);

  const [withdrawReason, setWithdrawReason] = React.useState('');
  const [withdrawDate, setWithdrawDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [withdrawNotes, setWithdrawNotes] = React.useState('');
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['student-onboarding'],
    queryFn: async () => (await apiRequest<StudentOnboardingData>('/student/onboarding')).data,
  });

  if (isLoading) return <Skeleton className="h-96 w-full" />;
  if (!data) return null;

  const { candidate, assignment, tasks, approval } = data;
  const displayName = formatCandidateDisplayName(candidate);
  const adm = candidate.administrativeInformation || {};

  const DECLARATION_ITEMS = [
    'All personal, educational, and professional information submitted is accurate.',
    'All uploaded documents are authentic to the best of my knowledge.',
    'All assigned company policies and Terms & Conditions have been reviewed and accepted.',
    'All required agreements (NDA and Internship Agreement) have been signed.',
    'I understand the applicable internship and exit policy conditions.',
  ];

  const handleOpenTask = async (task: CandidateTaskItem) => {
    if (task.status === 'LOCKED') return;
    if (task.status === 'NOT_STARTED' && task.responsibleParty === 'STUDENT') {
      await apiRequest(`/student/onboarding/tasks/${task.id}/start`, { method: 'POST' }).catch(
        () => null
      );
    }
    if (task.processCode === 'DP09') {
      setSignatureName(displayName);
      setDeclOpen(true);
      return;
    }
    const dedicated = TASK_ROUTE_MAP[task.processCode];
    if (dedicated) {
      navigate(dedicated);
    } else {
      navigate(`/student/onboarding/tasks/${task.id}`);
    }
  };

  const handleSubmitDeclaration = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await apiRequest('/student/onboarding/declaration', {
        method: 'POST',
        body: JSON.stringify({
          confirmedItems,
          signatureMethod: 'TYPED_NAME',
          signatureValue: signatureName,
          confirmed: declConfirmed,
        }),
      });
      setDeclOpen(false);
      setFeedback('Final Candidate Declaration (DP09) submitted! Awaiting final HR approval.');
      await queryClient.invalidateQueries({ queryKey: ['student-onboarding'] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to submit declaration');
    }
  };

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await apiRequest('/student/withdrawal', {
        method: 'POST',
        body: JSON.stringify({
          reason: withdrawReason,
          requestedDate: withdrawDate,
          explanation: withdrawNotes,
        }),
      });
      setWithdrawOpen(false);
      setFeedback('Your formal withdrawal request has been submitted.');
      await queryClient.invalidateQueries({ queryKey: ['student-onboarding'] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to submit withdrawal request');
    }
  };

  const downloadCompletionPdf = async () => {
    const { url } = await fetchAuthorizedBlob('/student/onboarding/completion/pdf');
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  // Dedicated Task Detail View if /student/onboarding/tasks/:taskId
  if (taskId) {
    const selectedTask = tasks.find((t) => t.id === taskId);
    if (!selectedTask) {
      return (
        <EmptyState
          title="Task not found"
          description="This onboarding task was not found or is not assigned to you."
          action={
            <Link to="/student/onboarding">
              <Button size="sm" variant="outline">
                Back to Onboarding
              </Button>
            </Link>
          }
        />
      );
    }
    return (
      <div className="space-y-5">
        <PageHeader
          title={`${selectedTask.processCode}: ${selectedTask.title}`}
          description={selectedTask.description}
          breadcrumbs={[
            { label: 'Onboarding', to: '/student/onboarding' },
            { label: selectedTask.processCode },
          ]}
        />
        <Card>
          <CardContent className="space-y-4 p-5 text-xs">
            <div className="flex items-center gap-2">
              <StatusBadge status={selectedTask.status} />
              <Badge>{selectedTask.responsibleParty}</Badge>
            </div>
            <p className="text-[#0F172A]">{selectedTask.instructions}</p>
            {selectedTask.responsibleParty === 'STUDENT' &&
              selectedTask.status !== 'COMPLETED' &&
              selectedTask.status !== 'LOCKED' && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={async () => {
                    await apiRequest(`/student/onboarding/tasks/${selectedTask.id}/submit`, {
                      method: 'POST',
                      body: JSON.stringify({}),
                    });
                    await queryClient.invalidateQueries({ queryKey: ['student-onboarding'] });
                    navigate('/student/onboarding');
                  }}
                >
                  Complete Task
                </Button>
              )}
          </CardContent>
        </Card>
      </div>
    );
  }

  // Completed Onboarding Celebration Screen
  if (candidate.onboardingStatus === 'COMPLETED' && approval) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Onboarding Complete"
          description={`Candidate ID: ${candidate.candidateId}`}
        />

        <Card className="border-emerald-200 bg-emerald-50/40">
          <CardContent className="space-y-4 p-6">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#16A34A] text-white">
                <Award className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-[#0F172A]">
                  Congratulations! Your Onboarding Is Complete.
                </h2>
                <p className="text-xs text-[#64748B]">
                  Approval Reference: <span className="font-mono font-semibold">{approval.approvalReference}</span> · Approved on {formatDateTime(approval.approvedAt)}
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-semibold">
                <span>Onboarding Progress</span>
                <span className="text-[#16A34A]">100%</span>
              </div>
              <ProgressBar value={100} />
            </div>

            <div className="grid gap-3 rounded-md border border-[#E2E8F0] bg-white p-4 text-xs sm:grid-cols-3">
              <div>
                <p className="text-[#64748B]">Candidate</p>
                <p className="font-semibold text-[#0F172A]">{displayName}</p>
              </div>
              <div>
                <p className="text-[#64748B]">Designation / Dept</p>
                <p className="font-semibold text-[#0F172A]">
                  {adm.designation || 'Intern'} · {adm.departmentName || '—'}
                </p>
              </div>
              <div>
                <p className="text-[#64748B]">Joining Date / Manager</p>
                <p className="font-semibold text-[#0F172A]">
                  {formatDate(adm.internshipStartDate)} · {adm.reportingManager || '—'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button variant="primary" size="sm" onClick={() => void downloadCompletionPdf()}>
                <Download className="h-3.5 w-3.5" />
                Download Completion Acknowledgement PDF
              </Button>
              <Link to="/student/records">
                <Button variant="outline" size="sm">
                  View All Records (Offer, Agreements, Documents)
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const activeTask = tasks.find((t) =>
    ['NOT_STARTED', 'IN_PROGRESS', 'ACTION_REQUIRED'].includes(t.status)
  );
  const completedCount = tasks.filter(
    (t) => t.status === 'COMPLETED' || t.status === 'WAIVED'
  ).length;
  const lockedCount = tasks.filter((t) => t.status === 'LOCKED').length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Onboarding"
        description={`${displayName} (${candidate.candidateId}) · ${adm.designation || 'Candidate'} · ${adm.departmentName || 'Department Pending'}`}
        actions={
          candidate.onboardingStatus !== 'WITHDRAWN' &&
          candidate.onboardingStatus !== 'DECLINED' && (
            <Button variant="ghost" size="sm" onClick={() => setWithdrawOpen(true)}>
              Formal Withdrawal
            </Button>
          )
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

      {!assignment ? (
        <EmptyState
          icon={<Clock className="h-7 w-7" />}
          title="Awaiting Workflow Assignment"
          description="Your profile has been successfully completed. Our HR team will assign your onboarding tasks shortly. You will receive a notification when your onboarding process begins."
        />
      ) : (
        <>
          {/* Progress Header */}
          <Card>
            <CardContent className="space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[#0F172A]">
                    {assignment.workflowName} (v{assignment.workflowVersion})
                  </p>
                  <p className="text-xs text-[#64748B]">
                    {completedCount} of {tasks.length} tasks completed · {lockedCount} locked ·
                    Deadline: {formatDate(assignment.dueDate)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <StatusBadge status={candidate.onboardingStatus} />
                  {activeTask && activeTask.responsibleParty === 'STUDENT' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void handleOpenTask(activeTask)}
                    >
                      Continue Onboarding ({activeTask.processCode})
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <ProgressBar value={assignment.progressPercentage} />
                <span className="text-xs font-semibold text-[#2563EB]">
                  {assignment.progressPercentage}%
                </span>
              </div>
            </CardContent>
          </Card>

          {/* Vertical DP01–DP10 Task Sequence */}
          <Card>
            <CardHeader>
              <CardTitle>Onboarding Process Sequence (DP01–DP10)</CardTitle>
            </CardHeader>
            <CardContent className="divide-y divide-[#E2E8F0] p-0">
              {tasks.map((t) => {
                const isLocked = t.status === 'LOCKED';
                const isDone = t.status === 'COMPLETED' || t.status === 'WAIVED';
                const isActionable =
                  !isLocked &&
                  !isDone &&
                  t.responsibleParty === 'STUDENT';

                return (
                  <div
                    key={t.id}
                    className={cn(
                      'flex flex-col justify-between gap-3 px-5 py-4 text-xs sm:flex-row sm:items-center',
                      isActionable && 'bg-blue-50/30',
                      isLocked && 'opacity-70'
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className={cn(
                          'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold',
                          isDone
                            ? 'bg-[#16A34A] text-white'
                            : isLocked
                            ? 'bg-slate-200 text-slate-500'
                            : 'bg-[#2563EB] text-white'
                        )}
                      >
                        {isDone ? (
                          <CheckCircle2 className="h-4 w-4" />
                        ) : isLocked ? (
                          <Lock className="h-3.5 w-3.5" />
                        ) : (
                          t.processCode.replace('DP', '')
                        )}
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-semibold text-[#10243B]">
                            {t.processCode}
                          </span>
                          <span className="font-semibold text-[#0F172A]">{t.title}</span>
                          <Badge>{t.responsibleParty}</Badge>
                        </div>
                        <p className="mt-0.5 text-[#64748B]">{t.description}</p>
                        {isLocked && t.dependsOn.length > 0 && (
                          <p className="mt-1 text-[11px] text-slate-400">
                            Locked — Requires completion of: {t.dependsOn.join(', ')}
                          </p>
                        )}
                        {t.adminRemarks && (
                          <p className="mt-1 flex items-center gap-1 text-[11px] text-[#D97706]">
                            <AlertTriangle className="h-3 w-3" />
                            HR Remarks: {t.adminRemarks}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-center">
                      <StatusBadge status={t.status} />
                      {isActionable && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => void handleOpenTask(t)}
                        >
                          Open
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </>
      )}

      {/* DP09 Final Candidate Declaration Modal */}
      <Dialog
        open={declOpen}
        onClose={() => setDeclOpen(false)}
        title="DP09 — Final Candidate Declaration"
        className="max-w-xl"
      >
        <form onSubmit={(e) => void handleSubmitDeclaration(e)} className="space-y-4 text-xs">
          <p className="text-[#64748B]">
            Confirm each statement below and enter your full legal name to submit your final onboarding declaration for HR approval (DP10).
          </p>
          <div className="space-y-2 rounded border border-[#E2E8F0] bg-[#F8FAFC] p-3">
            {DECLARATION_ITEMS.map((item) => (
              <label key={item} className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={confirmedItems.includes(item)}
                  onChange={(e) => {
                    setConfirmedItems((prev) =>
                      e.target.checked ? [...prev, item] : prev.filter((x) => x !== item)
                    );
                  }}
                />
                <span>{item}</span>
              </label>
            ))}
          </div>

          <div>
            <label className="mb-1 block font-medium">Typed Full Legal Name *</label>
            <Input
              value={signatureName}
              onChange={(e) => setSignatureName(e.target.value)}
              required
            />
          </div>

          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={declConfirmed}
              onChange={(e) => setDeclConfirmed(e.target.checked)}
            />
            <span>I confirm my electronic declaration and submit for final HR review.</span>
          </label>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setDeclOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="secondary"
              disabled={!declConfirmed || confirmedItems.length < DECLARATION_ITEMS.length}
            >
              Submit Final Declaration
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Formal Withdrawal Dialog */}
      <Dialog
        open={withdrawOpen}
        onClose={() => setWithdrawOpen(false)}
        title="Submit Formal Withdrawal Request"
      >
        <form onSubmit={(e) => void handleWithdraw(e)} className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-medium">Reason for Withdrawal *</label>
            <Input
              value={withdrawReason}
              onChange={(e) => setWithdrawReason(e.target.value)}
              placeholder="e.g. Academic schedule conflict"
              required
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">Requested Effective Date *</label>
            <Input
              type="date"
              value={withdrawDate}
              onChange={(e) => setWithdrawDate(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">Additional Explanation (Optional)</label>
            <Textarea
              value={withdrawNotes}
              onChange={(e) => setWithdrawNotes(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setWithdrawOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger">
              Submit Withdrawal
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
