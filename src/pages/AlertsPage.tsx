import React, { useState } from 'react';
import { AlertTriangle, Bell, Check, CheckCheck, Info } from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import { getProviderDisplay } from '../shared/providerRegistry';
import { formatDateTime, formatMoney } from '../lib/formatters';
import type { NavPageId } from '../shared/types';

export function AlertsPage({ onNavigate }: { onNavigate: (page: NavPageId) => void }) {
  const {
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
    budget,
    settings,
  } = useAppData();

  const [severityFilter, setSeverityFilter] = useState<'all' | 'critical' | 'warning' | 'info'>('all');

  const filtered = notifications.filter((n) =>
    severityFilter === 'all' ? true : n.severity === severityFilter
  );

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-zinc-100">
            Alerts & Notifications
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            Real-time budget thresholds, quota alerts, renewal reminders, and sync failure notifications.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value as typeof severityFilter)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs"
          >
            <option value="all">All Severities ({notifications.length})</option>
            <option value="critical">Critical</option>
            <option value="warning">Warning</option>
            <option value="info">Info</option>
          </select>
          {unreadCount > 0 && (
            <button
              onClick={markAllNotificationsRead}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-900"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Mark All Read</span>
            </button>
          )}
        </div>
      </div>

      {/* Active Threshold Configuration Summary */}
      <section className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex flex-wrap items-center gap-4 text-slate-600 dark:text-zinc-300">
          <span>
            Combined Budget:{' '}
            <strong className="font-mono">
              {formatMoney(budget.combinedMonthlyBudget, settings.currency, budget.currency)}
            </strong>
          </span>
          <span>·</span>
          <span>
            Budget triggers:{' '}
            {[
              budget.alertAt70 && '70%',
              budget.alertAt80 && '80%',
              budget.alertAt90 && '90%',
              budget.alertAt100 && '100%',
            ]
              .filter(Boolean)
              .join(', ') || 'None'}
          </span>
          <span>·</span>
          <span>Quota alert: {settings.quotaAlertThresholdPct}%</span>
          <span>·</span>
          <span>Renewal reminder: {settings.renewalReminderDays} days prior</span>
        </div>
        <button
          onClick={() => onNavigate('settings')}
          className="text-violet-600 dark:text-violet-400 font-medium hover:underline"
        >
          Edit Thresholds
        </button>
      </section>

      {/* Alerts List */}
      <section className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] divide-y divide-slate-100 dark:divide-zinc-800/70">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 dark:text-zinc-400 flex flex-col items-center gap-2">
            <Bell className="w-5 h-5 text-slate-400" />
            <span>No notifications match the selected filter.</span>
          </div>
        ) : (
          filtered.map((n) => (
            <div
              key={n.id}
              className={`p-4 flex items-start justify-between gap-4 ${
                n.read ? 'opacity-65' : ''
              }`}
            >
              <div className="flex items-start gap-3">
                {n.severity === 'info' ? (
                  <Info className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      n.severity === 'critical' ? 'text-rose-500' : 'text-amber-500'
                    }`}
                  />
                )}
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-slate-900 dark:text-zinc-100">
                      {n.title}
                    </span>
                    {n.providerId && (
                      <span className="text-slate-500 dark:text-zinc-400">
                        · {getProviderDisplay(n.providerId).shortName}
                      </span>
                    )}
                    <span className="font-mono text-[11px] text-slate-400 dark:text-zinc-500">
                      · {formatDateTime(n.timestampIso, settings.dateFormat, true)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-zinc-400">{n.message}</p>
                </div>
              </div>

              {!n.read && (
                <button
                  onClick={() => markNotificationRead(n.id)}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-md text-xs border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-900 shrink-0"
                >
                  <Check className="w-3 h-3" />
                  <span>Acknowledge</span>
                </button>
              )}
            </div>
          ))
        )}
      </section>
    </div>
  );
}
