import React, { useMemo } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Cpu,
  CreditCard,
  DollarSign,
  Layers,
  Sparkles,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAppData } from '../context/AppDataContext';
import { getProviderDisplay } from '../shared/providerRegistry';
import {
  formatCountdown,
  formatDateTime,
  formatMoney,
  formatNumber,
  formatResetSchedule,
  formatTokens,
} from '../lib/formatters';
import { VerificationLabel } from '../components/StatusLabel';
import type { NavPageId } from '../shared/types';

interface OverviewPageProps {
  onNavigate: (page: NavPageId) => void;
  onOpenAddCredential: () => void;
}

export function OverviewPage({ onNavigate, onOpenAddCredential }: OverviewPageProps) {
  const {
    summary,
    subscriptions,
    apiAccounts,
    apiUsage,
    syncHistory,
    settings,
    budget,
    demoMode,
    enableDemoMode,
  } = useAppData();

  const cur = settings.currency;

  const dailyChartData = useMemo(() => {
    const byDay = new Map<string, { day: string; tokens: number; costUsd: number; requests: number }>();
    for (const row of summary.filteredUsage) {
      const day = row.dateIso.slice(0, 10);
      const prev = byDay.get(day) ?? { day, tokens: 0, costUsd: 0, requests: 0 };
      prev.tokens += row.totalTokens;
      prev.costUsd += row.costUsd;
      prev.requests += row.requests;
      byDay.set(day, prev);
    }
    return [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day));
  }, [summary.filteredUsage]);

  const activityFeed = useMemo(() => {
    const syncEvents = syncHistory.slice(0, 8).map((h) => ({
      id: `sync_${h.id}`,
      timestampIso: h.startedAtIso,
      title: `${getProviderDisplay(h.providerId).shortName} sync ${h.result}`,
      detail:
        h.errorMessage ||
        `${h.recordsRetrieved} record(s) retrieved in ${h.durationMs}ms`,
      kind: 'sync' as const,
      ok: h.result === 'success' || h.result === 'partial',
    }));

    const usageEvents = apiUsage.slice(0, 6).map((u) => ({
      id: `use_${u.id}`,
      timestampIso: u.retrievedAtIso || u.dateIso,
      title: `${getProviderDisplay(u.providerId).shortName} · ${u.model}`,
      detail: `${formatTokens(u.totalTokens)} tokens · ${formatMoney(u.costUsd, cur, 'USD')} · ${u.dataSource}`,
      kind: 'usage' as const,
      ok: true,
    }));

    return [...syncEvents, ...usageEvents]
      .sort((a, b) => b.timestampIso.localeCompare(a.timestampIso))
      .slice(0, 10);
  }, [syncHistory, apiUsage, cur]);

  const isEmpty =
    subscriptions.length === 0 && apiAccounts.length === 0 && apiUsage.length === 0;

  const kpis = [
    {
      label: 'Connected AI Providers',
      value: formatNumber(summary.connectedProviders),
      sub: 'Subscriptions & APIs combined',
    },
    {
      label: 'Active AI Subscriptions',
      value: formatNumber(summary.activeSubscriptions),
      sub: `${formatMoney(summary.monthlySubscriptionExpenditure, cur, cur)} / mo`,
    },
    {
      label: 'Total API Providers',
      value: formatNumber(summary.totalApiProviders),
      sub: `${apiAccounts.length} key(s) configured`,
    },
    {
      label: 'Total API Requests',
      value: formatNumber(summary.totalApiRequests),
      sub:
        summary.totalFailedRequests > 0
          ? `${summary.totalFailedRequests} failed`
          : 'Selected date window',
    },
    {
      label: 'Input Tokens',
      value: formatTokens(summary.totalInputTokens),
      sub: 'Prompt & cached input',
    },
    {
      label: 'Output Tokens',
      value: formatTokens(summary.totalOutputTokens),
      sub: 'Generated completions',
    },
    {
      label: 'Total Tokens Consumed',
      value: formatTokens(summary.totalTokensConsumed),
      sub: 'Developer APIs only',
    },
    {
      label: 'Monthly API Spend',
      value: formatMoney(summary.monthlyApiExpenditure, cur, cur),
      sub: `Today: ${formatMoney(summary.dailyApiExpenditure, cur, cur)}`,
    },
    {
      label: 'Monthly Subscription Spend',
      value: formatMoney(summary.monthlySubscriptionExpenditure, cur, cur),
      sub: 'Normalized monthly total',
    },
    {
      label: 'Combined AI Expenditure',
      value: formatMoney(summary.combinedMonthlyExpenditure, cur, cur),
      sub: `Budget: ${formatMoney(budget.combinedMonthlyBudget, cur, budget.currency)}`,
      highlight: true,
    },
  ];

  const budgetPct =
    budget.combinedMonthlyBudget > 0
      ? Math.min(100, (summary.combinedMonthlyExpenditure / budget.combinedMonthlyBudget) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {demoMode && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>
              <strong>DEMO DATA Active:</strong> Displaying clearly isolated sample data. Real connections and live API syncs remain disabled until you remove demo data.
            </span>
          </div>
        </div>
      )}

      {isEmpty && !demoMode && (
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-zinc-100">
              All Your AI Accounts. One Intelligent Dashboard.
            </h2>
            <p className="text-sm text-slate-600 dark:text-zinc-400">
              No AI accounts are connected yet. Add your personal AI subscriptions (ChatGPT Plus, Claude Pro, Google AI, Cursor) or connect an encrypted developer API key to begin tracking real usage and spend.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              onClick={enableDemoMode}
              className="px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-900"
            >
              Load Sample Demo Data
            </button>
            <button
              onClick={() => onNavigate('subscriptions')}
              className="px-4 py-2 rounded-lg text-xs font-medium border border-violet-500/40 text-violet-600 dark:text-violet-300 hover:bg-violet-500/10"
            >
              Add Subscription
            </button>
            <button
              onClick={onOpenAddCredential}
              className="px-4 py-2 rounded-lg text-xs font-medium bg-violet-600 text-white hover:bg-violet-500"
            >
              Connect API Key
            </button>
          </div>
        </div>
      )}

      {/* 10 Summary KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            className={`rounded-xl border p-4 transition-colors ${
              kpi.highlight
                ? 'border-violet-500/40 bg-gradient-to-br from-violet-500/10 via-blue-500/5 to-cyan-500/10'
                : 'border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115]'
            }`}
          >
            <div className="text-xs font-medium text-slate-500 dark:text-zinc-400 truncate">
              {kpi.label}
            </div>
            <div className="mt-2 font-mono text-2xl font-semibold tracking-tight text-slate-900 dark:text-zinc-100 tabular-nums">
              {kpi.value}
            </div>
            <div className="mt-1 text-[11px] text-slate-500 dark:text-zinc-500 truncate">
              {kpi.sub}
            </div>
          </div>
        ))}
      </section>

      {/* Budget Pace Strip */}
      <section className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-cyan-500" />
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
              Combined Monthly Budget Utilization
            </h2>
          </div>
          <div className="text-xs font-mono text-slate-600 dark:text-zinc-300 tabular-nums">
            {formatMoney(summary.combinedMonthlyExpenditure, cur, cur)} /{' '}
            {formatMoney(budget.combinedMonthlyBudget, cur, budget.currency)} ({budgetPct.toFixed(1)}%)
          </div>
        </div>
        <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-zinc-900 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${
              budgetPct >= 90
                ? 'bg-rose-500'
                : budgetPct >= 70
                  ? 'bg-amber-500'
                  : 'bg-gradient-to-r from-violet-500 via-blue-500 to-cyan-400'
            }`}
            style={{ width: `${budgetPct}%` }}
          />
        </div>
      </section>

      {/* Separate Consumer Subscriptions Overview & Developer API Overview */}
      <section className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* CONSUMER SUBSCRIPTION OVERVIEW */}
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-zinc-800/80">
            <div className="flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-violet-500" />
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
                  Consumer Subscription Overview
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                  Message, search & credit quotas kept strictly separate from API tokens
                </p>
              </div>
            </div>
            <button
              onClick={() => onNavigate('subscriptions')}
              className="flex items-center gap-1 text-xs font-medium text-violet-600 dark:text-violet-400 hover:underline"
            >
              <span>Manage</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-zinc-800/70">
            {subscriptions.length === 0 ? (
              <div className="p-6 text-xs text-slate-500 dark:text-zinc-400">
                No consumer subscriptions added yet.
              </div>
            ) : (
              subscriptions.map((sub) => {
                const cap = getProviderDisplay(sub.providerId);
                const hasQuota = typeof sub.usageQuota === 'number' && sub.usageQuota > 0;
                const consumed = sub.consumedQuota ?? 0;
                const remaining = hasQuota ? Math.max(0, (sub.usageQuota ?? 0) - consumed) : null;
                const pct = hasQuota ? Math.min(100, (consumed / (sub.usageQuota ?? 1)) * 100) : null;

                return (
                  <div key={sub.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: cap.accentColor }}
                          />
                          <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100 truncate">
                            {sub.subscriptionName}
                          </span>
                          {sub.status === 'stale' && (
                            <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                              STALE
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500 dark:text-zinc-400 flex flex-wrap items-center gap-1.5">
                          <span>{sub.plan}</span>
                          <span>·</span>
                          <VerificationLabel status={sub.verificationStatus} />
                          <span>·</span>
                          <span>Renews {formatDateTime(sub.renewalDate, settings.dateFormat)}</span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono text-sm font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">
                          {formatMoney(sub.price, cur, sub.currency)}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-zinc-400">
                          /{sub.billingCycle}
                        </div>
                      </div>
                    </div>

                    {hasQuota ? (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-600 dark:text-zinc-300 font-mono tabular-nums">
                            {consumed} / {sub.usageQuota} {sub.measurementType} used ({remaining} left)
                          </span>
                          <span className="font-mono text-slate-500 dark:text-zinc-400 tabular-nums">
                            {pct?.toFixed(0)}% · Reset: {formatCountdown(sub.nextResetAt)}
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-100 dark:bg-zinc-900 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              (pct ?? 0) >= 90
                                ? 'bg-rose-500'
                                : (pct ?? 0) >= 75
                                  ? 'bg-amber-500'
                                  : 'bg-violet-500'
                            }`}
                            style={{ width: `${pct ?? 0}%` }}
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="text-xs text-slate-500 dark:text-zinc-400 flex items-center justify-between">
                        <span>
                          Quota: {sub.quotaSupported ? 'Unlimited / Uncapped' : 'Unavailable via API'}
                        </span>
                        <span>{formatResetSchedule(sub.resetSchedule)}</span>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* DEVELOPER API OVERVIEW */}
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-zinc-800/80">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-cyan-500" />
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
                  Developer API Overview
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                  Token metering, requests & daily/monthly spend across API keys
                </p>
              </div>
            </div>
            <button
              onClick={() => onNavigate('api-usage')}
              className="flex items-center gap-1 text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline"
            >
              <span>Inspect APIs</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 border-b border-slate-100 dark:divide-zinc-800/70 dark:border-zinc-800/70">
            <div>
              <div className="text-[11px] text-slate-500 dark:text-zinc-400">Requests</div>
              <div className="font-mono text-base font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">
                {formatNumber(summary.totalApiRequests)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 dark:text-zinc-400">Total Tokens</div>
              <div className="font-mono text-base font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">
                {formatTokens(summary.totalTokensConsumed)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 dark:text-zinc-400">Daily Spend</div>
              <div className="font-mono text-base font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">
                {formatMoney(summary.dailyApiExpenditure, cur, cur)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 dark:text-zinc-400">Window Spend</div>
              <div className="font-mono text-base font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">
                {formatMoney(summary.apiExpenditure, cur, cur)}
              </div>
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-zinc-800/70">
            {apiAccounts.length === 0 ? (
              <div className="p-6 text-xs text-slate-500 dark:text-zinc-400">
                No developer API keys connected yet.
              </div>
            ) : (
              apiAccounts.map((acc) => {
                const cap = getProviderDisplay(acc.providerId);
                const rows = summary.filteredUsage.filter((u) => u.accountId === acc.id);
                const tokens = rows.reduce((s, r) => s + r.totalTokens, 0);
                const reqs = rows.reduce((s, r) => s + r.requests, 0);
                const spend = rows.reduce((s, r) => s + r.costUsd, 0);
                return (
                  <div key={acc.id} className="p-4 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: cap.accentColor }}
                        />
                        <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100 truncate">
                          {acc.accountName}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                        {cap.displayName} · <span className="font-mono">{acc.maskedKey}</span> ·{' '}
                        {acc.keyType}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono text-sm font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">
                        {formatMoney(spend, cur, 'USD')}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 tabular-nums">
                        {formatTokens(tokens)} tok · {formatNumber(reqs)} req
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </section>

      {/* Usage Trend Chart + Activity Feed */}
      <section className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div className="xl:col-span-2 rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-violet-500" />
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
                Daily API Token Volume
              </h2>
            </div>
            <span className="text-xs text-slate-500 dark:text-zinc-400">
              {dailyChartData.length} day(s) with recorded activity
            </span>
          </div>

          {dailyChartData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-xs text-slate-500 dark:text-zinc-400">
              No API usage records in the selected date window.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dailyChartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="ovTokensGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                  <XAxis
                    dataKey="day"
                    tick={{ fontSize: 11, fill: '#94a3b8' }}
                    tickFormatter={(v: string) => v.slice(5)}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#94a3b8' }}
                    tickFormatter={(v: number) => formatTokens(v)}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#18181b',
                      borderColor: '#27272a',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: '#f4f4f5',
                    }}
                    formatter={(value: unknown) => [formatTokens(Number(value ?? 0)), 'Tokens']}
                  />
                  <Area
                    type="monotone"
                    dataKey="tokens"
                    stroke="#8b5cf6"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#ovTokensGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-zinc-800/80">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-blue-500" />
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
                Synchronization & Usage Feed
              </h2>
            </div>
            <button
              onClick={() => onNavigate('history')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              Full History
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-zinc-800/70 max-h-72 overflow-y-auto">
            {activityFeed.length === 0 ? (
              <div className="p-6 text-xs text-slate-500 dark:text-zinc-400">
                No recent synchronization or usage events recorded.
              </div>
            ) : (
              activityFeed.map((item) => (
                <div key={item.id} className="px-4 py-3 flex items-start gap-2.5">
                  {!item.ok ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                  ) : (
                    <span className="w-1.5 h-1.5 rounded-full bg-cyan-500 shrink-0 mt-1.5" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium text-slate-900 dark:text-zinc-100 truncate">
                      {item.title}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                      {item.detail}
                    </div>
                    <div className="text-[10px] font-mono text-slate-400 dark:text-zinc-500 mt-0.5">
                      {formatDateTime(item.timestampIso, settings.dateFormat, true)}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
