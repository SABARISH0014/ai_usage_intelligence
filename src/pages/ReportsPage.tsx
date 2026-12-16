import React from 'react';
import { Download, FileJson, Printer } from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import { PROVIDER_REGISTRY, getProviderDisplay } from '../shared/providerRegistry';
import { formatMoney, formatNumber, formatTokens } from '../lib/formatters';

export function ReportsPage() {
  const {
    summary,
    subscriptions,
    apiAccounts,
    settings,
    exportUsageCsv,
    exportAllDataJson,
  } = useAppData();

  const cur = settings.currency;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-zinc-100">
            Executive Usage & Audit Reports
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            Export structured backups, inspect cost reconciliation, and audit provider capability boundaries.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={exportUsageCsv}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-900"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            onClick={exportAllDataJson}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-900"
          >
            <FileJson className="w-3.5 h-3.5" />
            <span>Backup JSON</span>
          </button>
          <button
            onClick={() => window.print()}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-violet-600 text-white hover:bg-violet-500"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Report</span>
          </button>
        </div>
      </div>

      {/* Executive Summary */}
      <section className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-5 space-y-4">
        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
          Selected Period Summary
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
          <div>
            <div className="text-slate-500 dark:text-zinc-400">Active Subscriptions</div>
            <div className="mt-1 font-mono text-lg font-semibold tabular-nums">
              {subscriptions.length} ({formatMoney(summary.monthlySubscriptionExpenditure, cur, cur)}/mo)
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-zinc-400">Connected API Keys</div>
            <div className="mt-1 font-mono text-lg font-semibold tabular-nums">
              {apiAccounts.length}
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-zinc-400">API Tokens / Requests</div>
            <div className="mt-1 font-mono text-lg font-semibold tabular-nums">
              {formatTokens(summary.totalTokensConsumed)} / {formatNumber(summary.totalApiRequests)}
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-zinc-400">Combined Monthly Spend</div>
            <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-violet-600 dark:text-violet-400">
              {formatMoney(summary.combinedMonthlyExpenditure, cur, cur)}
            </div>
          </div>
        </div>
      </section>

      {/* Subscription Line-Item Table */}
      <section className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-zinc-800/80">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
            Subscription Billing Ledger
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-zinc-800 text-slate-500 dark:text-zinc-400">
              <tr>
                <th className="py-3 px-4 font-medium">Subscription</th>
                <th className="py-3 px-4 font-medium">Provider</th>
                <th className="py-3 px-4 font-medium">Billing Cycle</th>
                <th className="py-3 px-4 font-medium text-right">Amount</th>
                <th className="py-3 px-4 font-medium">Data Provenance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/70">
              {subscriptions.map((s) => (
                <tr key={s.id}>
                  <td className="py-2.5 px-4 font-medium">{s.subscriptionName}</td>
                  <td className="py-2.5 px-4 text-slate-500 dark:text-zinc-400">
                    {getProviderDisplay(s.providerId).displayName}
                  </td>
                  <td className="py-2.5 px-4 capitalize">{s.billingCycle}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {formatMoney(s.price, cur, s.currency)}
                  </td>
                  <td className="py-2.5 px-4 text-slate-500 dark:text-zinc-400">{s.dataSource}</td>
                </tr>
              ))}
              {subscriptions.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-500">
                    No subscriptions recorded.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Capability Audit Matrix */}
      <section className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-zinc-800/80">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
            Provider Data-Provenance & Capability Matrix
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-zinc-800 text-slate-500 dark:text-zinc-400">
              <tr>
                <th className="py-3 px-4 font-medium">Provider</th>
                <th className="py-3 px-4 font-medium">Category</th>
                <th className="py-3 px-4 font-medium">Support Level</th>
                <th className="py-3 px-4 font-medium">Historical Usage API</th>
                <th className="py-3 px-4 font-medium">Billing API</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/70">
              {PROVIDER_REGISTRY.map((p) => (
                <tr key={p.id}>
                  <td className="py-2.5 px-4 font-medium">{p.displayName}</td>
                  <td className="py-2.5 px-4 capitalize text-slate-500 dark:text-zinc-400">
                    {p.category}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[11px]">{p.integrationSupportLevel}</td>
                  <td className="py-2.5 px-4">
                    {p.exposesHistoricalUsage ? 'Official REST API' : 'Proxy / Manual / CSV'}
                  </td>
                  <td className="py-2.5 px-4">
                    {p.exposesBillingInfo ? 'Supported' : 'Unavailable'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
