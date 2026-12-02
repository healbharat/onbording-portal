import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { companySettingsUpdateSchema, type CompanySettings } from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import { Textarea } from '@/components/ui/Textarea';
import { apiRequest } from '@/lib/api';

type FormValues = z.infer<typeof companySettingsUpdateSchema>;

export function CompanySettingsPage() {
  const queryClient = useQueryClient();
  const [savedMsg, setSavedMsg] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const { data: settings, isLoading } = useQuery({
    queryKey: ['admin-company-settings'],
    queryFn: async () => (await apiRequest<CompanySettings>('/admin/company-settings')).data,
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(companySettingsUpdateSchema),
  });

  React.useEffect(() => {
    if (settings) {
      reset({
        companyLegalName: settings.companyLegalName,
        displayName: settings.displayName,
        llpin: settings.llpin || '',
        logoUrl: settings.logoUrl || '',
        companyWebsite: settings.companyWebsite || '',
        officialEmail: settings.officialEmail || '',
        supportEmail: settings.supportEmail || '',
        hrEmail: settings.hrEmail || '',
        contactNumber: settings.contactNumber || '',
        registeredOfficeAddress: settings.registeredOfficeAddress || '',
        companyDescription: settings.companyDescription || '',
        primaryBrandColor: settings.primaryBrandColor || '#10243B',
        secondaryBrandColor: settings.secondaryBrandColor || '#2563EB',
        footerCopyright: settings.footerCopyright || '',
        privacyPolicyUrl: settings.privacyPolicyUrl || '',
        termsConditionsUrl: settings.termsConditionsUrl || '',
        companyGuidelinesUrl: settings.companyGuidelinesUrl || '',
        internshipPolicyUrl: settings.internshipPolicyUrl || '',
        supportUrl: settings.supportUrl || '',
        requireDateOfBirth: settings.requireDateOfBirth,
        requireAddress: settings.requireAddress,
        requireEmergencyContact: settings.requireEmergencyContact,
      });
    }
  }, [settings, reset]);

  const onSubmit = async (values: FormValues) => {
    setSavedMsg(null);
    setErrorMsg(null);
    try {
      await apiRequest('/admin/company-settings', {
        method: 'PATCH',
        body: JSON.stringify(values),
      });
      setSavedMsg('Company settings updated successfully.');
      await queryClient.invalidateQueries({ queryKey: ['admin-company-settings'] });
      await queryClient.invalidateQueries({ queryKey: ['public-company-settings'] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update company settings');
    }
  };

  if (isLoading) {
    return <Skeleton className="h-96 w-full" />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Company Settings"
        description="Manage organization identity, branding, official contact details, and policy links displayed across the portal."
        breadcrumbs={[
          { label: 'Dashboard', to: '/admin/dashboard' },
          { label: 'Company Settings' },
        ]}
      />

      {savedMsg && (
        <div className="rounded border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-[#16A34A]">
          {savedMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-[#DC2626]">
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Organization &amp; Branding</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Company Legal Name
              </label>
              <Input error={errors.companyLegalName?.message} {...register('companyLegalName')} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">Display Name</label>
              <Input error={errors.displayName?.message} {...register('displayName')} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">LLPIN</label>
              <Input {...register('llpin')} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Company Logo URL
              </label>
              <Input placeholder="https://..." error={errors.logoUrl?.message} {...register('logoUrl')} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Company Website
              </label>
              <Input {...register('companyWebsite')} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Contact Number
              </label>
              <Input {...register('contactNumber')} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Primary Brand Color
              </label>
              <Input {...register('primaryBrandColor')} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Secondary Brand Color
              </label>
              <Input {...register('secondaryBrandColor')} />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Registered Office Address
              </label>
              <Textarea {...register('registeredOfficeAddress')} />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Company Description
              </label>
              <Textarea {...register('companyDescription')} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Emails, Policies &amp; Footer Links</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">Official Email</label>
              <Input {...register('officialEmail')} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">Support Email</label>
              <Input {...register('supportEmail')} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">HR Email</label>
              <Input {...register('hrEmail')} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Footer Copyright
              </label>
              <Input {...register('footerCopyright')} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Privacy Policy URL
              </label>
              <Input {...register('privacyPolicyUrl')} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Terms &amp; Conditions URL
              </label>
              <Input {...register('termsConditionsUrl')} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Company Guidelines URL
              </label>
              <Input {...register('companyGuidelinesUrl')} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Internship Policy URL
              </label>
              <Input {...register('internshipPolicyUrl')} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">Support URL</label>
              <Input {...register('supportUrl')} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Candidate Data Collection Policies</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <label className="flex items-center gap-2.5">
              <input type="checkbox" {...register('requireDateOfBirth')} />
              <span>Require Date of Birth during candidate profile creation</span>
            </label>
            <label className="flex items-center gap-2.5">
              <input type="checkbox" {...register('requireAddress')} />
              <span>Require Residential Address during candidate profile creation</span>
            </label>
            <label className="flex items-center gap-2.5">
              <input type="checkbox" {...register('requireEmergencyContact')} />
              <span>Require Emergency Contact information</span>
            </label>
          </CardContent>
        </Card>

        <Button type="submit" variant="secondary" loading={isSubmitting}>
          Save Company Settings
        </Button>
      </form>
    </div>
  );
}
