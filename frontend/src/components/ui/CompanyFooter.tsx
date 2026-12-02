import { DEFAULT_COMPANY_SETTINGS, type CompanySettings } from '@workdesk/shared';
import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api';

export function useCompanySettings() {
  return useQuery({
    queryKey: ['public-company-settings'],
    queryFn: async () => {
      try {
        const res = await apiRequest<CompanySettings>('/company/public-settings');
        return res.data;
      } catch {
        return DEFAULT_COMPANY_SETTINGS as unknown as CompanySettings;
      }
    },
    staleTime: 5 * 60 * 1000,
  });
}

export function CompanyFooter() {
  const { data: settings } = useCompanySettings();
  const company = settings || (DEFAULT_COMPANY_SETTINGS as unknown as CompanySettings);

  return (
    <footer className="border-t border-[#E2E8F0] bg-white px-6 py-4 text-xs text-[#64748B]">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 sm:flex-row">
        <div>
          <span>{company.footerCopyright || `© 2026 ${company.companyLegalName}. All rights reserved.`}</span>
          {company.llpin && <span className="ml-2 text-slate-400">| LLPIN: {company.llpin}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-4">
          {company.companyWebsite && (
            <a
              href={company.companyWebsite}
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#0F172A] hover:underline"
            >
              Website
            </a>
          )}
          {company.privacyPolicyUrl && (
            <a
              href={company.privacyPolicyUrl}
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#0F172A] hover:underline"
            >
              Privacy Policy
            </a>
          )}
          {company.termsConditionsUrl && (
            <a
              href={company.termsConditionsUrl}
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#0F172A] hover:underline"
            >
              Terms &amp; Conditions
            </a>
          )}
          {company.supportEmail && (
            <a href={`mailto:${company.supportEmail}`} className="hover:text-[#0F172A] hover:underline">
              Support
            </a>
          )}
        </div>
      </div>
    </footer>
  );
}
