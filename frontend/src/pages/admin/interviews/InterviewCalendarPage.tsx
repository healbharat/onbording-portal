import * as React from 'react';
import type { InterviewRecord } from '@workdesk/shared';
import { useQuery } from '@tanstack/react-query';
import { Calendar, ExternalLink, Video } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/api';

export function InterviewCalendarPage({
  basePath = '/admin/interviews',
}: {
  basePath?: string;
}) {
  const { user } = useAuth();
  const canCreate =
    user?.role === 'ADMIN' || user?.permissions?.includes('interviews.create');
  const { data: interviews, isLoading } = useQuery({
    queryKey: ['admin-interviews-calendar'],
    queryFn: async () => (await apiRequest<InterviewRecord[]>('/admin/interviews')).data,
  });

  const groupedByDate = React.useMemo(() => {
    const map = new Map<string, InterviewRecord[]>();
    const active = (interviews || [])
      .filter((i) => i.status !== 'CANCELLED')
      .sort((a, b) => (a.startIso > b.startIso ? 1 : -1));
    for (const item of active) {
      const list = map.get(item.interviewDate) || [];
      list.push(item);
      map.set(item.interviewDate, list);
    }
    return Array.from(map.entries());
  }, [interviews]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Interview Calendar"
        description="Chronological schedule of all upcoming and active interviews in Asia/Kolkata (IST)."
        breadcrumbs={[
          {
            label: basePath === '/hr/interviews' ? 'Interview Dashboard' : 'Dashboard',
            to: basePath === '/hr/interviews' ? '/hr/dashboard' : '/admin/dashboard',
          },
          { label: 'Interview Calendar' },
        ]}
        actions={
          canCreate ? (
            <Link to={`${basePath}/create`}>
              <Button variant="primary" size="sm">
                Schedule Interview
              </Button>
            </Link>
          ) : undefined
        }
      />

      {isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : groupedByDate.length === 0 ? (
        <EmptyState
          icon={<Calendar className="h-6 w-6" />}
          title="No scheduled interviews"
          description="Scheduled interviews will appear here grouped by date."
        />
      ) : (
        <div className="space-y-4">
          {groupedByDate.map(([date, list]) => (
            <Card key={date}>
              <CardHeader className="border-b border-[#E2E8F0] pb-2.5">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Calendar className="h-4 w-4 text-[#2563EB]" />
                  {date} ({list.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="divide-y divide-[#E2E8F0] p-0">
                {list.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col gap-2 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-[#0F172A]">
                          {item.interviewStartTime} ({item.durationMinutes}m)
                        </span>
                        <span className="font-semibold text-[#0F172A]">
                          {item.candidateName}
                        </span>
                        <StatusBadge status={item.status} />
                      </div>
                      <p className="mt-0.5 text-[#64748B]">
                        {item.interviewId} · {item.position} · Interviewer: {item.interviewerName}
                      </p>
                    </div>
                    {item.googleMeetLink && (
                      <a
                        href={item.googleMeetLink}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 font-medium text-[#2563EB] hover:underline"
                      >
                        <Video className="h-3.5 w-3.5" />
                        Join Google Meet
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
