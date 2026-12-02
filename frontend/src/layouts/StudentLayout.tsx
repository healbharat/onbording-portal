import * as React from 'react';
import type { NotificationRecord } from '@workdesk/shared';
import { formatCandidateDisplayName } from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Award,
  Bell,
  ClipboardCheck,
  FileCheck,
  FileSignature,
  FileText,
  FolderLock,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  Settings,
  User,
  X,
} from 'lucide-react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { CompanyFooter, useCompanySettings } from '@/components/ui/CompanyFooter';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/api';
import { cn, formatDateTime } from '@/lib/utils';

const STUDENT_NAV: Array<{
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  phase?: string;
}> = [
  { to: '/student/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/student/profile', label: 'My Profile', icon: User },
  { to: '/student/onboarding', label: 'My Onboarding', icon: ClipboardCheck },
  { to: '/student/offer-letter', label: 'Offer Letter', icon: Award },
  { to: '/student/documents', label: 'My Documents', icon: FileCheck },
  { to: '/student/agreements', label: 'Agreements', icon: FileSignature },
  { to: '/student/policies', label: 'Company Policies', icon: FileText },
  { to: '/student/records', label: 'My Records', icon: FolderLock },
  { to: '/student/notifications', label: 'Notifications', icon: Bell },
  { to: '/student/support', label: 'Help & Support', icon: LifeBuoy },
  { to: '/student/exit-request', label: 'Exit Request', icon: LogOut },
  { to: '/student/settings', label: 'Account Settings', icon: Settings },
];

export function StudentLayout() {
  const { user, candidate, logout } = useAuth();
  const { data: company } = useCompanySettings();
  const queryClient = useQueryClient();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [notifOpen, setNotifOpen] = React.useState(false);

  const { data: notifData } = useQuery({
    queryKey: ['student-notifications'],
    queryFn: async () => {
      const res = await apiRequest<{ items: NotificationRecord[]; unreadCount: number }>(
        '/student/notifications'
      );
      return res.data;
    },
    refetchInterval: 120_000,
    refetchIntervalInBackground: false,
  });

  const handleMarkRead = async (id: string) => {
    await apiRequest(`/student/notifications/${id}/read`, { method: 'PATCH' });
    await queryClient.invalidateQueries({ queryKey: ['student-notifications'] });
  };

  const displayName = candidate ? formatCandidateDisplayName(candidate) : user?.email || 'Candidate';

  const renderNav = (isMobile = false) => (
    <div className="flex h-full flex-col bg-[#10243B] text-slate-200">
      <div className="flex h-14 items-center justify-between border-b border-slate-700/70 px-4">
        <Link to="/student/dashboard" className="flex items-center gap-2.5 overflow-hidden">
          {company?.logoUrl ? (
            <img
              src={company.logoUrl}
              alt={company.displayName}
              className="h-7 w-7 shrink-0 rounded bg-white object-contain p-0.5"
            />
          ) : (
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-[#2563EB] text-xs font-bold text-white">
              HB
            </div>
          )}
          <div className="truncate">
            <p className="truncate text-xs font-semibold text-white">
              {company?.displayName || 'Heal Bharat WorkDesk'}
            </p>
            <p className="truncate text-[10px] text-slate-400">Candidate Portal</p>
          </div>
        </Link>
        {isMobile && (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded p-1 text-slate-400 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2.5 py-4">
        {STUDENT_NAV.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => isMobile && setMobileOpen(false)}
              className={({ isActive }) =>
                cn(
                  'flex items-center justify-between rounded px-2.5 py-2 text-xs font-medium transition-colors',
                  isActive
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-300 hover:bg-[#1B3657] hover:text-white'
                )
              }
            >
              <span className="flex items-center gap-2.5 truncate">
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.phase && (
                <span className="rounded bg-slate-700/80 px-1.5 py-0.5 text-[9px] font-semibold text-slate-300">
                  {item.phase}
                </span>
              )}
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-slate-700/70 p-2.5">
        <button
          type="button"
          onClick={() => void logout()}
          className="flex w-full items-center gap-2.5 rounded px-2.5 py-2 text-xs font-medium text-slate-300 hover:bg-[#1B3657] hover:text-white"
        >
          <LogOut className="h-4 w-4" />
          Logout
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F8FAFC]">
      <aside className="hidden w-60 shrink-0 border-r border-[#E2E8F0] lg:block">
        <div className="sticky top-0 h-screen">{renderNav(false)}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-60">{renderNav(true)}</div>
          <div className="flex-1 bg-slate-900/50" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[#E2E8F0] bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded p-1.5 text-[#64748B] hover:bg-slate-100 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="text-xs text-[#64748B]">
              Candidate ID:{' '}
              <span className="font-mono font-semibold text-[#0F172A]">
                {candidate?.candidateId || '—'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                className="relative rounded-md p-2 text-[#64748B] hover:bg-slate-100 hover:text-[#0F172A]"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {(notifData?.unreadCount || 0) > 0 && (
                  <span className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#DC2626] px-1 text-[10px] font-semibold text-white">
                    {notifData?.unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-md border border-[#E2E8F0] bg-white shadow-lg">
                  <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-2.5">
                    <span className="text-xs font-semibold text-[#0F172A]">Notifications</span>
                    <Link
                      to="/student/notifications"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs font-medium text-[#2563EB] hover:underline"
                    >
                      View all
                    </Link>
                  </div>
                  <div className="max-h-72 divide-y divide-[#E2E8F0] overflow-y-auto">
                    {notifData?.items && notifData.items.length > 0 ? (
                      notifData.items.slice(0, 5).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => void handleMarkRead(n.id)}
                          className={cn(
                            'w-full px-4 py-3 text-left text-xs hover:bg-slate-50',
                            !n.read && 'bg-blue-50/40'
                          )}
                        >
                          <p className="font-medium text-[#0F172A]">{n.title}</p>
                          <p className="mt-0.5 text-[#64748B]">{n.message}</p>
                          <p className="mt-1 text-[10px] text-slate-400">
                            {formatDateTime(n.createdAt)}
                          </p>
                        </button>
                      ))
                    ) : (
                      <p className="px-4 py-6 text-center text-xs text-[#64748B]">
                        No notifications yet.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>

            <Link
              to="/student/profile"
              className="flex items-center gap-2 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs hover:bg-slate-50"
            >
              {candidate?.personalInformation?.profilePhotoUrl ? (
                <img
                  src={candidate.personalInformation.profilePhotoUrl}
                  alt={displayName}
                  className="h-5 w-5 rounded-full object-cover"
                />
              ) : (
                <div className="flex h-5 w-5 items-center justify-center rounded-full bg-[#10243B] text-[10px] font-semibold text-white">
                  {displayName.slice(0, 2).toUpperCase()}
                </div>
              )}
              <span className="hidden max-w-[140px] truncate font-medium text-[#0F172A] sm:inline">
                {displayName}
              </span>
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <div className="mx-auto max-w-6xl">
            <Outlet />
          </div>
        </main>

        <CompanyFooter />
      </div>
    </div>
  );
}
