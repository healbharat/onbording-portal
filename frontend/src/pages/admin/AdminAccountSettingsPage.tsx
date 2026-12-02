import * as React from 'react';
import type { NotificationRecord } from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, ShieldOff } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/api';
import { cn, formatDateTime } from '@/lib/utils';

export function AdminAccountSettingsPage() {
  const { user, logout } = useAuth();
  const [msg, setMsg] = React.useState<string | null>(null);

  const handleRevokeAll = async () => {
    await apiRequest('/auth/revoke-sessions', { method: 'POST' });
    setMsg('All active sessions revoked. You will be signed out.');
    setTimeout(() => void logout(), 1200);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Administrator Account Settings"
        description="Manage your administrator session and security preferences."
        breadcrumbs={[
          { label: 'Dashboard', to: '/admin/dashboard' },
          { label: 'Account Settings' },
        ]}
      />

      {msg && (
        <div className="rounded border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-[#16A34A]">
          {msg}
        </div>
      )}

      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle>Session &amp; Identity</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          <div className="flex justify-between border-b border-slate-100 pb-2">
            <span className="text-[#64748B]">Email</span>
            <span className="font-medium text-[#0F172A]">{user?.email}</span>
          </div>
          <div className="flex justify-between border-b border-slate-100 pb-2">
            <span className="text-[#64748B]">Role</span>
            <span className="font-medium text-[#0F172A]">{user?.role}</span>
          </div>
          <div className="flex justify-between border-b border-slate-100 pb-2">
            <span className="text-[#64748B]">Last Login</span>
            <span className="font-medium text-[#0F172A]">{formatDateTime(user?.lastLoginAt)}</span>
          </div>

          <div className="flex flex-wrap gap-2 pt-3">
            <Button variant="outline" size="sm" onClick={() => void handleRevokeAll()}>
              <ShieldOff className="h-3.5 w-3.5" />
              Sign Out of All Sessions
            </Button>
            <Button variant="danger" size="sm" onClick={() => void logout()}>
              Sign Out
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export function AdminNotificationsPage() {
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: ['admin-notifications'],
    queryFn: async () =>
      (
        await apiRequest<{ items: NotificationRecord[]; unreadCount: number }>(
          '/admin/notifications'
        )
      ).data,
  });

  const markRead = async (id: string) => {
    await apiRequest(`/admin/notifications/${id}/read`, { method: 'PATCH' });
    await queryClient.invalidateQueries({ queryKey: ['admin-notifications'] });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        description="System alerts and administrative notifications."
        breadcrumbs={[
          { label: 'Dashboard', to: '/admin/dashboard' },
          { label: 'Notifications' },
        ]}
      />

      <Card>
        <CardContent className="p-0">
          {!data?.items || data.items.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Bell className="h-7 w-7" />}
                title="No notifications"
                description="You are all caught up."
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
