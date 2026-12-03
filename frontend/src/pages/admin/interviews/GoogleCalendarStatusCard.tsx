import * as React from 'react';
import type { GoogleCalendarConnectionStatus } from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck2, Link2Off, PlugZap } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { apiRequest } from '@/lib/api';

export function useGoogleCalendarStatus() {
  return useQuery({
    queryKey: ['admin-interview-gcal-status'],
    queryFn: async () =>
      (await apiRequest<GoogleCalendarConnectionStatus>('/admin/interviews/google-calendar/status'))
        .data,
  });
}

export function GoogleCalendarStatusCard() {
  const queryClient = useQueryClient();
  const { data: status, isLoading } = useGoogleCalendarStatus();
  const [busy, setBusy] = React.useState(false);
  const [errMsg, setErrMsg] = React.useState<string | null>(null);

  const handleConnect = async () => {
    setBusy(true);
    setErrMsg(null);
    try {
      const res = await apiRequest<{ authUrl: string }>(
        '/admin/interviews/google-calendar/auth-url'
      );
      window.location.href = res.data.authUrl;
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Unable to start Google Calendar OAuth.');
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setBusy(true);
    setErrMsg(null);
    try {
      await apiRequest('/admin/interviews/google-calendar/disconnect', { method: 'POST' });
      await queryClient.invalidateQueries({ queryKey: ['admin-interview-gcal-status'] });
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to disconnect Google Calendar.');
    } finally {
      setBusy(false);
    }
  };

  if (isLoading) return null;

  return (
    <Card
      className={
        status?.connected
          ? 'border-emerald-200 bg-emerald-50/50'
          : 'border-amber-200 bg-amber-50/70'
      }
    >
      <CardContent className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div
            className={`mt-0.5 rounded-md p-2 ${
              status?.connected
                ? 'bg-emerald-100 text-emerald-700'
                : 'bg-amber-100 text-amber-800'
            }`}
          >
            {status?.connected ? (
              <CalendarCheck2 className="h-4 w-4" />
            ) : (
              <PlugZap className="h-4 w-4" />
            )}
          </div>
          <div className="text-xs">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-[#0F172A]">
                Google Calendar &amp; Meet Integration
              </span>
              <Badge variant={status?.connected ? 'success' : 'warning'}>
                {status?.connected ? 'Connected' : 'Not Connected'}
              </Badge>
            </div>
            {status?.connected ? (
              <p className="mt-0.5 text-[#475569]">
                Authorized Organizer: <span className="font-medium">{status.organizerEmail}</span>.
                New interviews will automatically generate real Google Meet links.
              </p>
            ) : (
              <p className="mt-0.5 text-amber-900">
                {status?.oauthConfigured
                  ? 'Connect an authorized HR Google Account via OAuth 2.0 to enable automatic Google Meet link generation.'
                  : 'Server OAuth credentials (GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, GOOGLE_OAUTH_REDIRECT_URI) are required before connecting Google Calendar.'}
              </p>
            )}
            {errMsg && <p className="mt-1 font-medium text-[#DC2626]">{errMsg}</p>}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {status?.connected ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => void handleDisconnect()}
              disabled={busy}
            >
              <Link2Off className="h-3.5 w-3.5" />
              Disconnect
            </Button>
          ) : (
            <Button
              size="sm"
              variant="primary"
              onClick={() => void handleConnect()}
              disabled={busy}
            >
              <CalendarCheck2 className="h-3.5 w-3.5" />
              Connect Google Calendar
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
