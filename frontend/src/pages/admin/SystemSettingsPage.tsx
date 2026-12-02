import * as React from 'react';
import { EMAIL_PROVIDERS, type SystemSettingsFullRecord } from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Save } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiRequest } from '@/lib/api';

export function SystemSettingsPage() {
  const queryClient = useQueryClient();
  const [form, setForm] = React.useState<SystemSettingsFullRecord | null>(null);
  const [savedMsg, setSavedMsg] = React.useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-system-settings'],
    queryFn: async () => (await apiRequest<SystemSettingsFullRecord>('/admin/system-settings')).data,
  });

  React.useEffect(() => {
    if (data) setForm(data);
  }, [data]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    await apiRequest('/admin/system-settings', {
      method: 'PATCH',
      body: JSON.stringify(form),
    });
    setSavedMsg('System & data retention settings updated.');
    await queryClient.invalidateQueries({ queryKey: ['admin-system-settings'] });
  };

  if (isLoading || !form) return <Skeleton className="h-96 w-full" />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="System Settings"
        description="Configure timezone, onboarding defaults, security policies, email settings, and data retention periods."
        breadcrumbs={[
          { label: 'Dashboard', to: '/admin/dashboard' },
          { label: 'System Settings' },
        ]}
      />

      {savedMsg && (
        <div className="rounded border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-[#16A34A]">
          {savedMsg}
        </div>
      )}

      <form onSubmit={(e) => void handleSave(e)} className="space-y-6 text-xs">
        <Card>
          <CardHeader>
            <CardTitle>General &amp; Onboarding Defaults</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-medium">Default Timezone</label>
              <Input
                value={form.defaultTimezone}
                onChange={(e) => setForm({ ...form, defaultTimezone: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block font-medium">Onboarding Deadline (Days)</label>
              <Input
                type="number"
                value={form.defaultOnboardingDeadlineDays}
                onChange={(e) =>
                  setForm({ ...form, defaultOnboardingDeadlineDays: Number(e.target.value) })
                }
              />
            </div>
            <div>
              <label className="mb-1 block font-medium">Max Upload Size (MB)</label>
              <Input
                type="number"
                value={form.maxUploadSizeMb}
                onChange={(e) => setForm({ ...form, maxUploadSizeMb: Number(e.target.value) })}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Security &amp; Email Provider Metadata</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium">Temp Credential Expiry (Hours)</label>
              <Input
                type="number"
                value={form.tempPasswordExpiryHours}
                onChange={(e) =>
                  setForm({ ...form, tempPasswordExpiryHours: Number(e.target.value) })
                }
              />
            </div>
            <div>
              <label className="mb-1 block font-medium">Active Email Provider</label>
              <Select
                value={form.activeEmailProvider}
                onChange={(e) =>
                  setForm({
                    ...form,
                    activeEmailProvider: e.target.value as SystemSettingsFullRecord['activeEmailProvider'],
                  })
                }
              >
                {EMAIL_PROVIDERS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </Select>
            </div>
            <label className="flex items-center gap-2 sm:col-span-2">
              <input
                type="checkbox"
                checked={form.requireMfaForAdminsInProd}
                onChange={(e) =>
                  setForm({ ...form, requireMfaForAdminsInProd: e.target.checked })
                }
              />
              <span>Enforce Administrator MFA in Production</span>
            </label>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Data Retention Policies (Days)</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-medium">Candidate Records (Days)</label>
              <Input
                type="number"
                value={form.candidateRecordRetentionDays}
                onChange={(e) =>
                  setForm({ ...form, candidateRecordRetentionDays: Number(e.target.value) })
                }
              />
            </div>
            <div>
              <label className="mb-1 block font-medium">Rejected Documents (Days)</label>
              <Input
                type="number"
                value={form.rejectedDocumentRetentionDays}
                onChange={(e) =>
                  setForm({ ...form, rejectedDocumentRetentionDays: Number(e.target.value) })
                }
              />
            </div>
            <div>
              <label className="mb-1 block font-medium">Audit Logs (Days)</label>
              <Input
                type="number"
                value={form.auditLogRetentionDays}
                onChange={(e) =>
                  setForm({ ...form, auditLogRetentionDays: Number(e.target.value) })
                }
              />
            </div>
          </CardContent>
        </Card>

        <Button type="submit" variant="secondary">
          <Save className="h-4 w-4" />
          Save System Settings
        </Button>
      </form>
    </div>
  );
}
