import type { NotificationRecord } from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { apiRequest } from '@/lib/api';
import { cn, formatDateTime } from '@/lib/utils';

export function StudentNotificationsPage() {
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: ['student-notifications'],
    queryFn: async () =>
      (
        await apiRequest<{ items: NotificationRecord[]; unreadCount: number }>(
          '/student/notifications'
        )
      ).data,
  });

  const markRead = async (id: string) => {
    await apiRequest(`/student/notifications/${id}/read`, { method: 'PATCH' });
    await queryClient.invalidateQueries({ queryKey: ['student-notifications'] });
  };

  const markAllRead = async () => {
    await apiRequest('/student/notifications/read-all', { method: 'POST' });
    await queryClient.invalidateQueries({ queryKey: ['student-notifications'] });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        description="Updates about your account setup, department/batch assignments, and onboarding status."
        actions={
          (data?.unreadCount || 0) > 0 && (
            <Button size="sm" variant="outline" onClick={() => void markAllRead()}>
              <CheckCheck className="h-3.5 w-3.5" />
              Mark All as Read
            </Button>
          )
        }
      />

      <Card>
        <CardContent className="p-0">
          {!data?.items || data.items.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Bell className="h-7 w-7" />}
                title="No notifications"
                description="You have no notifications at this time."
              />
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {data.items.map((n) => (
                <div
                  key={n.id}
                  className={cn(
                    'flex items-center justify-between gap-4 px-5 py-3.5 text-xs',
                    !n.read && 'bg-blue-50/40'
                  )}
                >
                  <div>
                    <p className="font-semibold text-[#0F172A]">{n.title}</p>
                    <p className="mt-0.5 text-[#64748B]">{n.message}</p>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {formatDateTime(n.createdAt)}
                    </p>
                  </div>
                  {!n.read && (
                    <Button size="sm" variant="outline" onClick={() => void markRead(n.id)}>
                      Mark Read
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
