import * as React from 'react';
import type { ReminderJobRecord, ReminderRuleRecord } from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, Play } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { apiRequest } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';

export function AutomatedRemindersPage() {
  const queryClient = useQueryClient();
  const [running, setRunning] = React.useState(false);
  const [feedback, setFeedback] = React.useState<string | null>(null);

  const { data: rules, isLoading } = useQuery({
    queryKey: ['admin-reminder-rules'],
    queryFn: async () => (await apiRequest<ReminderRuleRecord[]>('/admin/reminders/rules')).data,
  });

  const { data: jobs } = useQuery({
    queryKey: ['admin-reminder-jobs'],
    queryFn: async () => (await apiRequest<ReminderJobRecord[]>('/admin/reminders/jobs')).data,
  });

  const toggleRule = async (rule: ReminderRuleRecord) => {
    await apiRequest('/admin/reminders/rules', {
      method: 'PATCH',
      body: JSON.stringify({
        ...rule,
        active: !rule.active,
      }),
    });
    await queryClient.invalidateQueries({ queryKey: ['admin-reminder-rules'] });
  };

  const runNow = async () => {
    setRunning(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{
        evaluatedRules: number;
        dispatchedCount: number;
      }>('/admin/reminders/run', { method: 'POST' });
      setFeedback(
        `Evaluated ${res.data.evaluatedRules} active rules; dispatched ${res.data.dispatchedCount} reminder(s).`
      );
      await queryClient.invalidateQueries({ queryKey: ['admin-reminder-jobs'] });
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Automated Reminders"
        description="Configure automated reminder rules (Asia/Kolkata display, UTC storage). Reminders stop automatically on task completion or withdrawal."
        breadcrumbs={[
          { label: 'Dashboard', to: '/admin/dashboard' },
          { label: 'Automated Reminders' },
        ]}
        actions={
          <Button variant="secondary" size="sm" loading={running} onClick={() => void runNow()}>
            <Play className="h-3.5 w-3.5" />
            Run Reminder Cycle Now
          </Button>
        }
      />

      {feedback && (
        <div className="rounded border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-[#16A34A]">
          {feedback}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Reminder Rules</CardTitle>
        </CardHeader>
        <CardContent className="divide-y divide-[#E2E8F0] p-0">
          {isLoading ? (
            <div className="p-4">
              <Skeleton className="h-24 w-full" />
            </div>
          ) : (
            rules?.map((r) => (
              <div
                key={r.id}
                className="flex flex-col justify-between gap-3 px-5 py-3.5 text-xs sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <BellRing className="h-3.5 w-3.5 text-[#2563EB]" />
                    <span className="font-semibold text-[#0F172A]">{r.title}</span>
                  </div>
                  <p className="mt-0.5 text-[#64748B]">
                    {r.description} · Delay: {r.delayHours}h · Every {r.frequencyHours}h · Max{' '}
                    {r.maxReminders}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant={r.active ? 'primary' : 'outline'}
                  onClick={() => void toggleRule(r)}
                >
                  {r.active ? 'Active' : 'Paused'}
                </Button>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recent Reminder Jobs</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {!jobs || jobs.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#64748B]">
              No reminder jobs executed yet.
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {jobs.slice(0, 20).map((j) => (
                <div key={j.id} className="flex items-center justify-between px-5 py-3 text-xs">
                  <div>
                    <p className="font-mono font-medium text-[#0F172A]">{j.reminderType}</p>
                    <p className="text-[#64748B]">
                      Candidate: {j.candidateUid} · {formatDateTime(j.scheduledAt)}
                    </p>
                  </div>
                  <StatusBadge status={j.status} />
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
