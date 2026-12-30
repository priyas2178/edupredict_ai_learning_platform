import React, { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  CalendarCheck2,
  Cpu,
  Database,
  FileText,
  Gauge,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Sparkles,
  Sun,
  Table2,
  TrendingUp,
  User,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../hooks/AuthContext';
import { useTheme } from '../../theme/ThemeContext';
import { api } from '../../services/api';
import { cn } from '../ui/Primitives';

const NAV_BY_ROLE = {
  student: [
    { to: '/student', label: 'Dashboard', icon: LayoutDashboard, end: true, mobile: true },
    { to: '/student/academics', label: 'My Academics', icon: BookOpen, mobile: true },
    { to: '/student/prediction', label: 'Prediction', icon: Gauge, mobile: true },
    { to: '/student/analysis', label: 'Subject Analysis', icon: BarChart3, mobile: false },
    { to: '/student/learning-plan', label: 'Learning Plan', icon: CalendarCheck2, mobile: true },
    { to: '/student/progress', label: 'Progress & Reports', icon: TrendingUp, mobile: false },
    { to: '/student/achievements', label: 'Alerts & Badges', icon: Award, mobile: false },
    { to: '/student/profile', label: 'Profile & Settings', icon: User, mobile: true },
  ],
  faculty: [
    { to: '/faculty', label: 'Dashboard', icon: LayoutDashboard, end: true, mobile: true },
    { to: '/faculty/students', label: 'Assigned Students', icon: Users, mobile: true },
    { to: '/faculty/data-entry', label: 'Fast Marks Entry', icon: Table2, mobile: true },
    { to: '/faculty/resources', label: 'Learning Resources', icon: BookOpen, mobile: true },
    { to: '/faculty/profile', label: 'My Profile', icon: User, mobile: true },
  ],
  admin: [
    { to: '/admin', label: 'Institution Overview', icon: Building2, end: true, mobile: true },
    { to: '/admin/manage', label: 'Users & Structure', icon: Database, mobile: true },
    { to: '/admin/models', label: 'ML Models', icon: Cpu, mobile: true },
    { to: '/admin/audit-log', label: 'Audit Log', icon: FileText, mobile: true },
    { to: '/admin/profile', label: 'Profile', icon: User, mobile: true },
  ],
};

function initials(name = '') {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
}

export function AppShell() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileDrawer, setMobileDrawer] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  const navItems = NAV_BY_ROLE[user?.role] || NAV_BY_ROLE.student;
  const mobileItems = navItems.filter((i) => i.mobile).slice(0, 5);

  const { data: notifData } = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => (await api.get('/notifications')).data,
    refetchInterval: 45000,
    enabled: Boolean(user),
  });
  const unreadCount = notifData?.unreadCount || 0;

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const handleSearch = (e) => {
    e.preventDefault();
    if (!searchTerm.trim()) return;
    if (user?.role === 'faculty') navigate(`/faculty/students?search=${encodeURIComponent(searchTerm.trim())}`);
    else if (user?.role === 'admin') navigate(`/admin/manage?search=${encodeURIComponent(searchTerm.trim())}`);
    else navigate('/student/academics');
  };

  const roleChip =
    user?.role === 'admin'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
      : user?.role === 'faculty'
      ? 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800'
      : 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800';

  return (
    <div className="min-h-screen w-full overflow-x-hidden">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-[var(--border-subtle)] bg-[var(--surface-opaque)]/90 backdrop-blur-xl transition-all duration-200 lg:flex',
          collapsed ? 'w-[76px]' : 'w-[256px]'
        )}
        aria-label="Primary Navigation"
      >
        <div className="flex h-16 items-center justify-between gap-2 px-4">
          <Link to={navItems[0].to} className="flex items-center gap-2.5 overflow-hidden">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-violet-600 text-white shadow-md">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </span>
            {!collapsed && (
              <div className="flex items-center gap-2 min-w-0">
                <div className="leading-tight">
                  <div className="font-display text-sm font-bold tracking-tight">Lumina SPPRS</div>
                </div>
                <span className={cn('rounded-full border px-1.5 py-0.5 text-[10px] font-semibold capitalize', roleChip)}>
                  {user?.role}
                </span>
              </div>
            )}
          </Link>
        </div>

        <nav className="mt-2 flex-1 space-y-1 overflow-y-auto px-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                title={collapsed ? item.label : undefined}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-[#0058BE] text-white shadow-sm'
                      : 'text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]'
                  )
                }
              >
                <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-[var(--border-subtle)] p-3 space-y-2">
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            {!collapsed && <span>Collapse sidebar</span>}
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            {!collapsed && <span>Sign out</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileDrawer && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm" onClick={() => setMobileDrawer(false)} />
          <div className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-[var(--surface-opaque)] p-4 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-violet-600 text-white">
                  <Sparkles className="h-4 w-4" />
                </span>
                <span className="font-display text-sm font-bold">Lumina SPPRS</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileDrawer(false)}
                className="rounded-lg p-2 hover:bg-[var(--surface-subtle)]"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setMobileDrawer(false)}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium',
                        isActive
                          ? 'bg-[#0058BE] text-white'
                          : 'text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)]'
                      )
                    }
                  >
                    <Icon className="h-5 w-5" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>
            <button
              type="button"
              onClick={handleLogout}
              className="mt-4 flex items-center justify-center gap-2 rounded-xl border border-rose-200 px-4 py-2.5 text-sm font-semibold text-rose-600 dark:border-rose-900 dark:text-rose-400"
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className={cn('flex min-h-screen flex-col transition-all duration-200', collapsed ? 'lg:pl-[76px]' : 'lg:pl-[256px]')}>
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--surface)]/90 px-4 backdrop-blur-xl sm:px-6">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileDrawer(true)}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <form onSubmit={handleSearch} className="hidden max-w-md flex-1 items-center sm:flex">
              <div className="relative w-full">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
                <input
                  type="search"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={
                    user?.role === 'student'
                      ? 'Search subjects, tasks, or resources...'
                      : 'Search by student name or register no...'
                  }
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] py-2 pl-9 pr-3 text-sm outline-none focus:border-blue-500"
                />
              </div>
            </form>
            <span className="font-display text-sm font-bold truncate sm:hidden">Lumina SPPRS</span>
          </div>

          <div className="flex items-center gap-2">
            {user?.role === 'student' && (
              <Link
                to="/student/achievements"
                className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] hover:bg-[var(--surface-subtle)]"
                aria-label={`Notifications (${unreadCount} unread)`}
              >
                <Bell className="h-[18px] w-[18px]" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </Link>
            )}
            <button
              type="button"
              onClick={toggleTheme}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] hover:bg-[var(--surface-subtle)]"
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {theme === 'dark' ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
            </button>
            <Link
              to={`/${user?.role}/profile`}
              className="flex items-center gap-2.5 rounded-xl px-2 py-1 hover:bg-[var(--surface-subtle)]"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0058BE] text-xs font-bold text-white">
                {initials(user?.name)}
              </span>
              <div className="hidden text-left leading-tight md:block">
                <div className="text-xs font-semibold">{user?.name}</div>
                <div className="text-[11px] text-[var(--ink-muted)]">
                  {user?.profile?.registerNo || user?.profile?.department || user?.role}
                </div>
              </div>
            </Link>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1380px] flex-1 px-4 py-6 pb-24 sm:px-6 lg:pb-8">
          <Outlet />
        </main>
      </div>

      {/* Fixed 5-item Mobile Bottom Navigation (< lg) */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-[var(--border-subtle)] bg-[var(--surface-opaque)]/95 px-1 py-1.5 backdrop-blur-xl lg:hidden"
        aria-label="Mobile Navigation"
      >
        {mobileItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'flex min-h-[44px] min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-[10px] font-semibold',
                  isActive ? 'text-[#0058BE] dark:text-blue-400' : 'text-[var(--ink-muted)]'
                )
              }
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span className="truncate max-w-[60px]">{item.label.split(' ')[0]}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
