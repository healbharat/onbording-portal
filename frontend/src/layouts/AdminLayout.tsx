import * as React from 'react';
import type { NotificationRecord } from '@workdesk/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Award,
  BarChart3,
  Bell,
  Building2,
  Calendar,
  CalendarPlus,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileCheck,
  FileSignature,
  FileText,
  FolderLock,
  GitBranch,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Mail,
  Menu,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Sliders,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  X,
} from 'lucide-react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { CompanyFooter, useCompanySettings } from '@/components/ui/CompanyFooter';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/api';
import { cn, formatDateTime } from '@/lib/utils';

interface NavGroup {
  label: string;
  items: Array<{
    to: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    phaseBadge?: 'P2' | 'P3';
  }>;
}

const ADMIN_NAV_GROUPS: NavGroup[] = [
  {
    label: 'MAIN WORKSPACE',
    items: [
      { to: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/admin/candidates', label: 'All Candidates', icon: Users },
      { to: '/admin/candidates/create', label: 'Create Candidate', icon: UserPlus },
      { to: '/admin/departments', label: 'Departments', icon: Building2 },
      { to: '/admin/batches', label: 'Batch Management', icon: Layers },
    ],
  },
  {
    label: 'INTERVIEW MANAGEMENT',
    items: [
      { to: '/admin/interviews', label: 'Interview Dashboard', icon: LayoutDashboard },
      { to: '/admin/interviews/create', label: 'Schedule Interview', icon: CalendarPlus },
      { to: '/admin/interviews/all', label: 'All Interviews', icon: Users },
      { to: '/admin/interviews/calendar', label: 'Interview Calendar', icon: Calendar },
      { to: '/admin/interviews/results', label: 'Interview Results', icon: Award },
      { to: '/admin/interviews/emails', label: 'Interview Email History', icon: Mail },
      { to: '/admin/hr-staff', label: 'HR Staff Management', icon: UserCheck },
    ],
  },
  {
    label: 'ONBOARDING MANAGEMENT',
    items: [
      { to: '/admin/onboarding-setup', label: 'Onboarding Setup Center', icon: ShieldCheck },
      { to: '/admin/onboarding', label: 'Onboarding Overview', icon: ClipboardCheck },
      { to: '/admin/offer-letters', label: 'Offer Letters', icon: Award },
      { to: '/admin/onboarding-tasks', label: 'Onboarding Tasks', icon: CheckSquare },
      { to: '/admin/documents', label: 'Document Verification', icon: FileCheck },
      { to: '/admin/agreements', label: 'Agreements & Signatures', icon: FileSignature },
      { to: '/admin/policies', label: 'Company Policies', icon: FileText },
      { to: '/admin/workflows', label: 'Workflow Builder', icon: GitBranch },
    ],
  },
  {
    label: 'COMMUNICATION',
    items: [
      { to: '/admin/notifications', label: 'Notifications', icon: Bell },
      { to: '/admin/email-management', label: 'Email Management', icon: Mail },
      { to: '/admin/support-tickets', label: 'Support Tickets', icon: LifeBuoy },
      { to: '/admin/reminders', label: 'Automated Reminders', icon: CheckSquare },
    ],
  },
  {
    label: 'RECORDS & COMPLIANCE',
    items: [
      { to: '/admin/records', label: 'Digital Records Vault', icon: FolderLock },
      { to: '/admin/reports', label: 'Reports & Analytics', icon: BarChart3 },
      { to: '/admin/exit-management', label: 'Exit Management', icon: UserX },
      { to: '/admin/audit-logs', label: 'Audit Logs', icon: Activity },
      { to: '/admin/privacy-requests', label: 'Privacy Requests', icon: Shield },
    ],
  },
  {
    label: 'CONFIGURATION',
    items: [
      { to: '/admin/company-settings', label: 'Company Settings', icon: Settings },
      { to: '/admin/account-settings', label: 'Account Settings', icon: Sliders },
      { to: '/admin/roles-permissions', label: 'Roles & Permissions', icon: Shield },
      { to: '/admin/system-settings', label: 'System Settings', icon: Sliders },
      { to: '/admin/system-health', label: 'System Health', icon: Activity },
      { to: '/admin/readiness', label: 'Production Readiness', icon: ClipboardCheck },
    ],
  },
];

export function AdminLayout() {
  const { user, logout } = useAuth();
  const { data: company } = useCompanySettings();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [notifOpen, setNotifOpen] = React.useState(false);
  const [profileOpen, setProfileOpen] = React.useState(false);
  const [globalSearch, setGlobalSearch] = React.useState('');

  const { data: notifData } = useQuery({
    queryKey: ['admin-notifications'],
    queryFn: async () => {
      const res = await apiRequest<{ items: NotificationRecord[]; unreadCount: number }>(
        '/admin/notifications'
      );
      return res.data;
    },
    refetchInterval: 120_000,
    refetchIntervalInBackground: false,
  });

  const handleGlobalSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!globalSearch.trim()) return;
    navigate(`/admin/candidates?search=${encodeURIComponent(globalSearch.trim())}`);
  };

  const handleMarkRead = async (id: string) => {
    await apiRequest(`/admin/notifications/${id}/read`, { method: 'PATCH' });
    await queryClient.invalidateQueries({ queryKey: ['admin-notifications'] });
  };

  const renderNav = (isMobile = false) => (
    <div className="flex h-full flex-col bg-[#10243B] text-slate-200">
      <div className="flex h-14 items-center justify-between border-b border-slate-700/70 px-4">
        <Link to="/admin/dashboard" className="flex items-center gap-2.5 overflow-hidden">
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
          {(!collapsed || isMobile) && (
            <div className="truncate">
              <p className="truncate text-xs font-semibold text-white">
                {company?.displayName || 'Heal Bharat WorkDesk'}
              </p>
              <p className="truncate text-[10px] text-slate-400">Admin Workspace</p>
            </div>
          )}
        </Link>
        {!isMobile && (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="rounded p-1 text-slate-400 hover:bg-[#1B3657] hover:text-white"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        )}
        {isMobile && (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded p-1 text-slate-400 hover:text-white"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-2.5 py-4">
        {ADMIN_NAV_GROUPS.map((group) => (
          <div key={group.label}>
            {(!collapsed || isMobile) && (
              <p className="mb-1.5 px-2.5 text-[10px] font-semibold tracking-wider text-slate-400">
                {group.label}
              </p>
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/admin/candidates'}
                    onClick={() => isMobile && setMobileOpen(false)}
                    title={collapsed && !isMobile ? item.label : undefined}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center justify-between rounded px-2.5 py-1.5 text-xs font-medium transition-colors',
                        isActive
                          ? 'bg-[#2563EB] text-white'
                          : 'text-slate-300 hover:bg-[#1B3657] hover:text-white'
                      )
                    }
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon className="h-4 w-4 shrink-0" />
                      {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
                    </span>
                    {(!collapsed || isMobile) && item.phaseBadge && (
                      <span className="ml-1.5 rounded bg-slate-700/80 px-1.5 py-0.5 text-[9px] font-semibold text-slate-300">
                        {item.phaseBadge}
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F8FAFC]">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden shrink-0 border-r border-[#E2E8F0] transition-all duration-200 lg:block',
          collapsed ? 'w-16' : 'w-64'
        )}
      >
        <div className="sticky top-0 h-screen">{renderNav(false)}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64">{renderNav(true)}</div>
          <div className="flex-1 bg-slate-900/50" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[#E2E8F0] bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded p-1.5 text-[#64748B] hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <form onSubmit={handleGlobalSearch} className="relative hidden sm:block">
              <Search className="absolute left-2.5 top-2 h-4 w-4 text-[#64748B]" />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search candidates by ID, name, or email..."
                className="h-8 w-64 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] pl-8 pr-3 text-xs text-[#0F172A] placeholder:text-[#64748B] focus:bg-white md:w-80"
              />
            </form>
          </div>

          <div className="flex items-center gap-3">
            {/* Notification Center */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setProfileOpen(false);
                }}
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
                      to="/admin/notifications"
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

            {/* Admin Profile Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((o) => !o);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs hover:bg-slate-50"
              >
                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-[#10243B] text-[10px] font-semibold text-white">
                  AD
                </div>
                <span className="hidden max-w-[140px] truncate font-medium text-[#0F172A] sm:inline">
                  {user?.email}
                </span>
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-52 rounded-md border border-[#E2E8F0] bg-white py-1 shadow-lg">
                  <div className="border-b border-[#E2E8F0] px-3.5 py-2">
                    <p className="text-xs font-semibold text-[#0F172A]">Administrator</p>
                    <p className="truncate text-[11px] text-[#64748B]">{user?.email}</p>
                  </div>
                  <Link
                    to="/admin/account-settings"
                    onClick={() => setProfileOpen(false)}
                    className="block px-3.5 py-2 text-xs text-[#0F172A] hover:bg-slate-50"
                  >
                    Account Settings
                  </Link>
                  <Link
                    to="/admin/company-settings"
                    onClick={() => setProfileOpen(false)}
                    className="block px-3.5 py-2 text-xs text-[#0F172A] hover:bg-slate-50"
                  >
                    Company Settings
                  </Link>
                  <button
                    type="button"
                    onClick={() => void logout()}
                    className="flex w-full items-center gap-2 border-t border-[#E2E8F0] px-3.5 py-2 text-left text-xs text-[#DC2626] hover:bg-red-50"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <div className="mx-auto max-w-7xl">
            <Outlet />
          </div>
        </main>

        <CompanyFooter />
      </div>
    </div>
  );
}
