import React from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  ChevronLeft,
  ChevronRight,
  Cpu,
  CreditCard,
  DollarSign,
  FileText,
  History,
  LayoutDashboard,
  Link2,
  LogOut,
  Settings,
  Sparkles,
  TrendingUp,
  Workflow,
  X,
} from 'lucide-react';
import type { NavPageId } from '../shared/types';
import { useAppData } from '../context/AppDataContext';

interface NavItem {
  id: NavPageId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  section: 'core' | 'analytics' | 'system';
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, section: 'core' },
  { id: 'subscriptions', label: 'Subscriptions', icon: CreditCard, section: 'core' },
  { id: 'api-usage', label: 'API Usage', icon: Cpu, section: 'core' },
  { id: 'connections', label: 'Connections', icon: Link2, section: 'core' },
  { id: 'token-analytics', label: 'Token Analytics', icon: BarChart3, section: 'analytics' },
  { id: 'cost-analytics', label: 'Cost Analytics', icon: DollarSign, section: 'analytics' },
  { id: 'history', label: 'Usage History', icon: History, section: 'analytics' },
  { id: 'predictions', label: 'Predictions', icon: TrendingUp, section: 'analytics' },
  { id: 'alerts', label: 'Alerts', icon: Bell, section: 'system' },
  { id: 'reports', label: 'Reports', icon: FileText, section: 'system' },
  { id: 'integrations', label: 'Integrations', icon: Workflow, section: 'system' },
  { id: 'settings', label: 'Settings', icon: Settings, section: 'system' },
];

interface SidebarProps {
  activePage: NavPageId;
  onSelectPage: (id: NavPageId) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activePage,
  onSelectPage,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const { user, notifications, demoMode, logout } = useAppData();
  const unreadCount = notifications.filter((n) => !n.read).length;

  const renderGroup = (title: string, section: NavItem['section']) => {
    const items = NAV_ITEMS.filter((i) => i.section === section);
    return (
      <div className="space-y-1">
        {!collapsed && (
          <div className="px-3 pt-3 pb-1 text-[11px] font-medium text-slate-400 dark:text-zinc-500">
            {title}
          </div>
        )}
        {items.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                onSelectPage(item.id);
                onCloseMobile();
              }}
              title={collapsed ? item.label : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-violet-600/10 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-900'
              } ${collapsed ? 'justify-center px-2' : ''}`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {!collapsed && <span className="truncate flex-1 text-left">{item.label}</span>}
              {!collapsed && item.id === 'alerts' && unreadCount > 0 && (
                <span className="font-mono text-xs text-amber-600 dark:text-amber-400 tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  };

  const sidebarBody = (
    <div className="flex flex-col h-full bg-white dark:bg-[#0c0c0f] border-r border-slate-200 dark:border-zinc-800/80">
      <div className={`flex items-center justify-between px-4 h-14 border-b border-slate-200 dark:border-zinc-800/80 shrink-0`}>
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-violet-600 via-blue-600 to-cyan-500 flex items-center justify-center shrink-0">
            <Activity className="w-4 h-4 text-white" />
          </div>
          {!collapsed && (
            <span className="font-display font-semibold text-sm tracking-tight text-slate-900 dark:text-zinc-100 truncate">
              AI Usage Intelligence
            </span>
          )}
        </div>
        <button
          onClick={onToggleCollapse}
          className="hidden lg:flex items-center justify-center w-7 h-7 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-900 transition-colors"
          aria-label="Toggle sidebar"
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
        <button
          onClick={onCloseMobile}
          className="lg:hidden flex items-center justify-center w-8 h-8 rounded-md text-slate-500 dark:text-zinc-400"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {demoMode && !collapsed && (
        <div className="mx-3 mt-3 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/25 text-xs text-amber-700 dark:text-amber-300 flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          <span className="font-medium truncate">DEMO DATA Active</span>
        </div>
      )}

      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-3">
        {renderGroup('Core Tracking', 'core')}
        {renderGroup('Analytics', 'analytics')}
        {renderGroup('Automation & System', 'system')}
      </nav>

      <div className="p-3 border-t border-slate-200 dark:border-zinc-800/80 shrink-0">
        {!collapsed ? (
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-900 dark:text-zinc-100 truncate">
                {user?.displayName || 'Workspace Owner'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                {user?.email || 'Not signed in'}
              </div>
            </div>
            {user && (
              <button
                onClick={logout}
                title="Sign out"
                className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-900 transition-colors shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>
        ) : (
          user && (
            <button
              onClick={logout}
              title="Sign out"
              className="w-full flex justify-center p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-900 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside
        className={`hidden lg:block shrink-0 transition-all duration-200 ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        <div className="sticky top-0 h-screen">{sidebarBody}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/60" onClick={onCloseMobile} />
          <div className="relative w-64 max-w-[85vw] h-full z-10">{sidebarBody}</div>
        </div>
      )}
    </>
  );
}
