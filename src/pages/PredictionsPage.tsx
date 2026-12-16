import React, { useMemo } from 'react';
import { AlertTriangle, Info, TrendingUp } from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import { computePredictions } from '../lib/analytics';
import { getProviderDisplay } from '../shared/providerRegistry';
import { formatMoney, formatTokens } from '../lib/formatters';

export function PredictionsPage() {
  const { apiUsage, costRecords, subscriptions, budget, settings } = useAppData();
  const cur = settings.currency;

  const pred = useMemo(
    () =>
      computePredictions({
        apiUsage,
        costRecords,
        subscriptions,
        budget,
        currency: cur,
      }),
    [apiUsage, costRecords, subscriptions, budget, cur]
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-zinc-100">
          Usage & Expenditure Predictions
        </h2>
        <p className="text-xs text-slate-500 dark:text-zinc-400">
          Statistical forecasts calculated strictly from your stored historical usage and subscription renewals. All projections are clearly labeled as Estimates.
        </p>
      </div>

      {/* Forecast Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-5">
          <div className="text-xs text-slate-500 dark:text-zinc-400">
            Avg Daily API Tokens (Estimate)
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums">
            {formatTokens(pred.avgDailyTokens)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-zinc-500">
            Projected month-end: {formatTokens(pred.projectedMonthlyApiTokens)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-5">
          <div className="text-xs text-slate-500 dark:text-zinc-400">
            Projected Monthly API Cost (Estimate)
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-cyan-600 dark:text-cyan-400">
            {formatMoney(pred.projectedMonthlyApiSpend, cur, cur)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-zinc-500">
            Daily run rate: {formatMoney(pred.avgDailySpend, cur, cur)}/day
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-5">
          <div className="text-xs text-slate-500 dark:text-zinc-400">
            Projected Combined Spend (Estimate)
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-violet-600 dark:text-violet-400">
            {formatMoney(pred.projectedCombinedMonthlySpend, cur, cur)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-zinc-500">
            API run-rate + active subscriptions
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-5">
          <div className="text-xs text-slate-500 dark:text-zinc-400">
            Primary Cost Driver
          </div>
          <div className="mt-2 font-display text-lg font-semibold truncate">
            {pred.topCostModel ? getProviderDisplay(pred.topCostModel).displayName : 'Unavailable'}
          </div>
          <div className="mt-1 text-[11px] font-mono text-slate-500 dark:text-zinc-500 truncate">
            Top model: {pred.mostExpensiveModel || 'Unavailable'}
          </div>
        </div>
      </section>

      {/* Insights & Anomaly List */}
      <section className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-zinc-800/80 flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-violet-500" />
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
            Automated Forecasts & Anomaly Insights
          </h3>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-zinc-800/70">
          {pred.insights.length === 0 ? (
            <div className="p-6 text-xs text-slate-500 dark:text-zinc-400">
              No budget overruns, quota exhaustion warnings, or unusual spikes detected in current data.
            </div>
          ) : (
            pred.insights.map((ins) => (
              <div key={ins.id} className="p-4 flex items-start gap-3">
                {ins.severity === 'info' ? (
                  <Info className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      ins.severity === 'critical' ? 'text-rose-500' : 'text-amber-500'
                    }`}
                  />
                )}
                <div className="space-y-1">
                  <div className="text-sm font-medium text-slate-900 dark:text-zinc-100">
                    {ins.title}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-zinc-400">{ins.detail}</p>
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
