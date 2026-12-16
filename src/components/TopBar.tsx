import React, { useState } from 'react';
import { Calendar, Menu, Moon, RefreshCw, Sun, Trash2 } from 'lucide-react';
import type { DateRangePreset, NavPageId } from '../shared/types';
import { useAppData } from '../context/AppDataContext';
import { NAV_ITEMS } from './Sidebar';

interface TopBarProps {
  activePage: NavPageId;
  onOpenMobileMenu: () => void;
  onOpenAddCredential: () => void;
}

const DATE_PRESETS: Array<{ id: DateRangePreset; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: 'Last 7 days' },
  { id: '30d', label: 'Last 30 days' },
  { id: '90d', label: 'Last 90 days' },
  { id: 'this_month', label: 'This month' },
  { id: 'prev_month', label: 'Previous month' },
  { id: 'custom', label: 'Custom range' },
];

export function TopBar({ activePage, onOpenMobileMenu, onOpenAddCredential }: TopBarProps) {
  const {
    settings,
    toggleTheme,
    datePreset,
    setDatePreset,
    customStartDate,
    setCustomStartDate,
    customEndDate,
    setCustomEndDate,
    syncAllAccounts,
    demoMode,
    disableAndRemoveDemoData,
    apiAccounts,
  } = useAppData();

  const [syncingAll, setSyncingAll] = useState(false);

  const currentNav = NAV_ITEMS.find((i) => i.id === activePage);

  const handleSyncAll = async () => {
    setSyncingAll(true);
    try {
      await syncAllAccounts();
    } finally {
      setSyncingAll(false);
    }
  };

  return (
    <header className="sticky top-0 z-30 bg-slate-50/90 dark:bg-[#09090b]/90 backdrop-blur-md border-b border-slate-200 dark:border-zinc-800/80">
      <div className="flex items-center justify-between gap-4 px-4 sm:px-6 h-14">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={onOpenMobileMenu}
            className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-zinc-300 hover:bg-slate-200/60 dark:hover:bg-zinc-800"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2 text-sm min-w-0">
            <span className="hidden sm:inline text-slate-400 dark:text-zinc-500 whitespace-nowrap">
              Workspace
            </span>
            <span className="hidden sm:inline text-slate-300 dark:text-zinc-700">/</span>
            <h1 className="font-display font-semibold text-slate-900 dark:text-zinc-100 truncate">
              {currentNav?.label || 'Overview'}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <div className="hidden md:flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2.5 py-1.5">
            <Calendar className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500 shrink-0" />
            <select
              value={datePreset}
              onChange={(e) => setDatePreset(e.target.value as DateRangePreset)}
              className="bg-transparent text-xs font-medium text-slate-700 dark:text-zinc-200 focus:outline-none cursor-pointer"
              aria-label="Global date range"
            >
              {DATE_PRESETS.map((p) => (
                <option key={p.id} value={p.id} className="bg-white dark:bg-zinc-900">
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          {demoMode && (
            <button
              onClick={disableAndRemoveDemoData}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 transition-colors whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Remove Demo Data</span>
            </button>
          )}

          <button
            onClick={toggleTheme}
            className="p-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
            title={`Switch to ${settings.theme === 'dark' ? 'light' : 'dark'} theme`}
            aria-label="Toggle theme"
          >
            {settings.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {!demoMode && apiAccounts.length > 0 ? (
            <button
              onClick={handleSyncAll}
              disabled={syncingAll}
              className="flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-violet-600 text-white hover:bg-violet-500 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingAll ? 'animate-spin' : ''}`} />
              <span>{syncingAll ? 'Syncing...' : 'Sync All'}</span>
            </button>
          ) : (
            <button
              onClick={onOpenAddCredential}
              className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-violet-600 text-white hover:bg-violet-500 transition-colors whitespace-nowrap shrink-0"
            >
              Connect API Key
            </button>
          )}
        </div>
      </div>

      {datePreset === 'custom' && (
        <div className="flex flex-wrap items-center gap-3 px-4 sm:px-6 py-2 border-t border-slate-200 dark:border-zinc-800/80 text-xs">
          <span className="text-slate-500 dark:text-zinc-400">Custom Range:</span>
          <input
            type="date"
            value={customStartDate}
            onChange={(e) => setCustomStartDate(e.target.value)}
            className="px-2 py-1 rounded-md border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-800 dark:text-zinc-200"
          />
          <span className="text-slate-400">to</span>
          <input
            type="date"
            value={customEndDate}
            onChange={(e) => setCustomEndDate(e.target.value)}
            className="px-2 py-1 rounded-md border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-800 dark:text-zinc-200"
          />
        </div>
      )}
    </header>
  );
}
