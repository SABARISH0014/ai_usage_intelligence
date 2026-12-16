import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAppData } from '../context/AppDataContext';
import { getProviderDisplay } from '../shared/providerRegistry';
import { formatNumber, formatTokens } from '../lib/formatters';

export function TokenAnalyticsPage() {
  const { summary, apiAccounts, subscriptions } = useAppData();
  const [providerFilter, setProviderFilter] = useState('all');
  const [modelFilter, setModelFilter] = useState('all');
  const [accountFilter, setAccountFilter] = useState('all');
  const [granularity, setGranularity] = useState<'daily' | 'weekly' | 'monthly'>('daily');

  const providers = useMemo(
    () => [...new Set(summary.filteredUsage.map((u) => u.providerId))],
    [summary.filteredUsage]
  );
  const models = useMemo(
    () => [...new Set(summary.filteredUsage.map((u) => u.model))],
    [summary.filteredUsage]
  );

  const filtered = useMemo(() => {
    return summary.filteredUsage.filter((u) => {
      if (providerFilter !== 'all' && u.providerId !== providerFilter) return false;
      if (modelFilter !== 'all' && u.model !== modelFilter) return false;
      if (accountFilter !== 'all' && u.accountId !== accountFilter) return false;
      return true;
    });
  }, [summary.filteredUsage, providerFilter, modelFilter, accountFilter]);

  const totals = useMemo(() => {
    return filtered.reduce(
      (acc, r) => {
        acc.input += r.inputTokens;
        acc.output += r.outputTokens;
        acc.cached += r.cachedTokens ?? 0;
        acc.reasoning += r.reasoningTokens ?? 0;
        acc.total += r.totalTokens;
        acc.requests += r.requests;
        return acc;
      },
      { input: 0, output: 0, cached: 0, reasoning: 0, total: 0, requests: 0 }
    );
  }, [filtered]);

  const timeSeries = useMemo(() => {
    const map = new Map<string, { bucket: string; input: number; output: number; cached: number }>();
    for (const r of filtered) {
      const d = new Date(r.dateIso);
      let key = r.dateIso.slice(0, 10);
      if (granularity === 'monthly') {
        key = r.dateIso.slice(0, 7);
      } else if (granularity === 'weekly') {
        const start = new Date(d);
        start.setDate(d.getDate() - d.getDay());
        key = start.toISOString().slice(0, 10);
      }
      const prev = map.get(key) ?? { bucket: key, input: 0, output: 0, cached: 0 };
      prev.input += r.inputTokens;
      prev.output += r.outputTokens;
      prev.cached += r.cachedTokens ?? 0;
      map.set(key, prev);
    }
    return [...map.values()].sort((a, b) => a.bucket.localeCompare(b.bucket));
  }, [filtered, granularity]);

  const byProvider = useMemo(() => {
    const map = new Map<string, { name: string; input: number; output: number; total: number }>();
    for (const r of filtered) {
      const name = getProviderDisplay(r.providerId).shortName;
      const prev = map.get(r.providerId) ?? { name, input: 0, output: 0, total: 0 };
      prev.input += r.inputTokens;
      prev.output += r.outputTokens;
      prev.total += r.totalTokens;
      map.set(r.providerId, prev);
    }
    return [...map.values()].sort((a, b) => b.total - a.total);
  }, [filtered]);

  const byModel = useMemo(() => {
    const map = new Map<string, { model: string; input: number; output: number; total: number; requests: number }>();
    for (const r of filtered) {
      const prev = map.get(r.model) ?? { model: r.model, input: 0, output: 0, total: 0, requests: 0 };
      prev.input += r.inputTokens;
      prev.output += r.outputTokens;
      prev.total += r.totalTokens;
      prev.requests += r.requests;
      map.set(r.model, prev);
    }
    return [...map.values()].sort((a, b) => b.total - a.total).slice(0, 10);
  }, [filtered]);

  const subMessageCount = subscriptions.reduce(
    (sum, s) => sum + (s.consumedQuota ?? 0),
    0
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-zinc-100">
            Token Analytics
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            Developer API token breakdown (input, output, cached, reasoning). Consumer subscription message counts ({subMessageCount} logged) are excluded so token math remains exact.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={providerFilter}
            onChange={(e) => setProviderFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs"
          >
            <option value="all">All Providers</option>
            {providers.map((p) => (
              <option key={p} value={p}>
                {getProviderDisplay(p).displayName}
              </option>
            ))}
          </select>
          <select
            value={modelFilter}
            onChange={(e) => setModelFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs"
          >
            <option value="all">All Models</option>
            {models.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <select
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs"
          >
            <option value="all">All API Accounts</option>
            {apiAccounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.accountName}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* KPI Row */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-4">
          <div className="text-[11px] text-slate-500 dark:text-zinc-400">Input Tokens</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-violet-600 dark:text-violet-400">
            {formatTokens(totals.input)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-4">
          <div className="text-[11px] text-slate-500 dark:text-zinc-400">Output Tokens</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-cyan-600 dark:text-cyan-400">
            {formatTokens(totals.output)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-4">
          <div className="text-[11px] text-slate-500 dark:text-zinc-400">Cached Tokens</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums">
            {formatTokens(totals.cached)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-4">
          <div className="text-[11px] text-slate-500 dark:text-zinc-400">Reasoning Tokens</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums">
            {formatTokens(totals.reasoning)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-4">
          <div className="text-[11px] text-slate-500 dark:text-zinc-400">Total Tokens</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums">
            {formatTokens(totals.total)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-4">
          <div className="text-[11px] text-slate-500 dark:text-zinc-400">Total Requests</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums">
            {formatNumber(totals.requests)}
          </div>
        </div>
      </section>

      {/* Input vs Output over Time */}
      <section className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
            Input vs Output Tokens ({granularity})
          </h3>
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 dark:border-zinc-800 p-0.5 text-xs">
            {(['daily', 'weekly', 'monthly'] as const).map((g) => (
              <button
                key={g}
                onClick={() => setGranularity(g)}
                className={`px-2.5 py-1 rounded-md capitalize ${
                  granularity === g
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-600 dark:text-zinc-400'
                }`}
              >
                {g}
              </button>
            ))}
          </div>
        </div>

        {timeSeries.length === 0 ? (
          <div className="h-72 flex items-center justify-center text-xs text-slate-500 dark:text-zinc-400">
            No token records match the current filters.
          </div>
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={timeSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                <XAxis dataKey="bucket" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} tickFormatter={formatTokens} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#18181b',
                    borderColor: '#27272a',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#f4f4f5',
                  }}
                  formatter={(v: unknown) => formatTokens(Number(v ?? 0))}
                />
                <Legend />
                <Bar dataKey="input" name="Input Tokens" stackId="tok" fill="#8b5cf6" radius={[0, 0, 0, 0]} />
                <Bar dataKey="output" name="Output Tokens" stackId="tok" fill="#06b6d4" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Provider Comparison & Model Breakdown */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-5">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100 mb-4">
            Provider-Wise Token Comparison
          </h3>
          {byProvider.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-xs text-slate-500">
              No provider data available.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byProvider}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} tickFormatter={formatTokens} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#18181b',
                      borderColor: '#27272a',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: '#f4f4f5',
                    }}
                    formatter={(v: unknown) => formatTokens(Number(v ?? 0))}
                  />
                  <Bar dataKey="input" name="Input" fill="#8b5cf6" />
                  <Bar dataKey="output" name="Output" fill="#3b82f6" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-zinc-800/80">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
              Model-Wise Token Leaderboard
            </h3>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-zinc-800/70">
            {byModel.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">No model usage found.</div>
            ) : (
              byModel.map((m) => (
                <div key={m.model} className="px-5 py-3 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-mono font-medium text-slate-900 dark:text-zinc-100">
                      {m.model}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-zinc-400">
                      {formatNumber(m.requests)} req · In {formatTokens(m.input)} / Out {formatTokens(m.output)}
                    </div>
                  </div>
                  <div className="font-mono font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">
                    {formatTokens(m.total)}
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
