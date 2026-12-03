import * as React from 'react';
import type { InterviewPermission } from '@workdesk/shared';
import {
  Award,
  Building2,
  Calendar,
  CalendarPlus,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { CompanyFooter } from '@/components/ui/CompanyFooter';
import { useAuth } from '@/context/AuthContext';
import { cn } from '@/lib/utils';

interface HrNavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  requiredPermission?: InterviewPermission;
}

const HR_NAV_ITEMS: HrNavItem[] = [
  {
    to: '/hr/dashboard',
    label: 'Interview Dashboard',
    icon: LayoutDashboard,
    requiredPermission: 'interviews.view',
  },
  {
    to: '/hr/interviews/create',
    label: 'Schedule Interview',
    icon: CalendarPlus,
    requiredPermission: 'interviews.create',
  },
  {
    to: '/hr/interviews/all',
    label: 'All Interviews',
    icon: Users,
    requiredPermission: 'interviews.view',
  },
  {
    to: '/hr/interviews/calendar',
    label: 'Interview Calendar',
    icon: Calendar,
    requiredPermission: 'interviews.view',
  },
  {
    to: '/hr/interviews/results',
    label: 'Interview Results',
    icon: Award,
    requiredPermission: 'interviews.view',
  },
  {
    to: '/hr/interviews/emails',
    label: 'Interview Email History',
    icon: Mail,
    requiredPermission: 'interviews.email_history.view',
  },
  {
    to: '/hr/profile',
    label: 'My HR Profile',
    icon: UserCheck,
  },
];

export function HrLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = React.useState(false);

  const granted = React.useMemo(() => new Set(user?.permissions || []), [user?.permissions]);
  const visibleItems = HR_NAV_ITEMS.filter(
    (item) => !item.requiredPermission || granted.has(item.requiredPermission)
  );

  const handleLogout = async () => {
    await logout();
    navigate('/hr/login', { replace: true });
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#10243B] text-white">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded bg-[#2563EB] text-white">
            <Building2 className="h-4 w-4" />
          </div>
          <div>
            <p className="text-xs font-semibold leading-tight">Heal Bharat WorkDesk</p>
            <p className="text-[10px] text-slate-300">HR Interview Staff</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded p-1 text-slate-300 hover:bg-white/10 lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4">
        <p className="mb-2 px-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          INTERVIEW MANAGEMENT
        </p>
        <nav className="space-y-1">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-2.5 rounded-md px-2.5 py-2 text-xs font-medium transition-colors',
                    isActive
                      ? 'bg-[#2563EB] text-white'
                      : 'text-slate-200 hover:bg-white/10 hover:text-white'
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-white/10 p-3">
        <div className="mb-2 px-2 text-[11px] text-slate-300">
          <p className="truncate font-medium text-white">{user?.fullName || user?.email}</p>
          <p className="truncate font-mono text-[10px] text-slate-400">
            {user?.hrEmployeeId || 'INTERVIEW_HR'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 hover:text-white"
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F8FAFC]">
      <aside className="hidden w-64 shrink-0 lg:block">{sidebarContent}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64">{sidebarContent}</div>
          <div className="flex-1 bg-black/40" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-[#E2E8F0] bg-white px-4 lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded p-1.5 text-[#475569] hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="text-xs font-semibold text-[#0F172A]">
              HR Interview Management Portal
            </span>
          </div>
          <div className="text-right text-xs">
            <span className="font-medium text-[#0F172A]">{user?.fullName || user?.email}</span>
            <span className="ml-2 rounded bg-blue-50 px-2 py-0.5 font-mono text-[10px] font-medium text-[#2563EB]">
              {user?.hrEmployeeId || 'INTERVIEW_HR'}
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6">
          <Outlet />
        </main>
        <CompanyFooter />
      </div>
    </div>
  );
}
