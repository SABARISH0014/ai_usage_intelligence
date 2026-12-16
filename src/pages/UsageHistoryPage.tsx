import React, { useMemo, useState } from 'react';
import { Download, Search, X } from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import { getProviderDisplay } from '../shared/providerRegistry';
import {
  formatDateTime,
  formatMoney,
  formatNumber,
  formatTokens,
} from '../lib/formatters';
import { VerificationLabel } from '../components/StatusLabel';

export function UsageHistoryPage() {
  const {
    apiUsage,
    subscriptionUsage,
    usageSnapshots,
    settings,
    exportUsageCsv,
  } = useAppData();

  const [search, setSearch] = useState('');
  const [providerFilter, setProviderFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [selectedSnapshotJson, setSelectedSnapshotJson] = useState<string | null>(null);
  const pageSize = 20;

  const combinedRows = useMemo(() => {
    const apiRows = apiUsage.map((u) => ({
      id: u.id,
      dateIso: u.dateIso,
      providerId: u.providerId,
      kind: 'API Usage',
      modelOrUnit: u.model,
      volumeLabel: `${formatTokens(u.totalTokens)} tok (${formatNumber(u.requests)} req)`,
      costUsd: u.costUsd,
      dataSource: u.dataSource,
      verificationStatus: u.verificationStatus,
    }));
    const subRows = subscriptionUsage.map((s) => ({
      id: s.id,
      dateIso: s.recordedAtIso,
      providerId: s.providerId,
      kind: 'Subscription',
      modelOrUnit: s.model || s.measurementType,
      volumeLabel: `${s.amount} ${s.measurementType}`,
      costUsd: null as number | null,
      dataSource: s.dataSource,
      verificationStatus: s.verificationStatus,
    }));
    return [...apiRows, ...subRows].sort((a, b) => b.dateIso.localeCompare(a.dateIso));
  }, [apiUsage, subscriptionUsage]);

  const providers = useMemo(
    () => [...new Set(combinedRows.map((r) => r.providerId))],
    [combinedRows]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return combinedRows.filter((r) => {
      if (providerFilter !== 'all' && r.providerId !== providerFilter) return false;
      if (!q) return true;
      return (
        r.providerId.toLowerCase().includes(q) ||
        r.modelOrUnit.toLowerCase().includes(q) ||
        r.dataSource.toLowerCase().includes(q)
      );
    });
  }, [combinedRows, providerFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-zinc-100">
            Usage History & Immutable Snapshots
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            Searchable, verifiable ledger across developer API records, proxy calls, and consumer subscription logs.
          </p>
        </div>
        <button
          onClick={exportUsageCsv}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-900"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export CSV</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by model, provider, or data source..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs"
          />
        </div>
        <select
          value={providerFilter}
          onChange={(e) => {
            setProviderFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs"
        >
          <option value="all">All Providers</option>
          {providers.map((p) => (
            <option key={p} value={p}>
              {getProviderDisplay(p).displayName}
            </option>
          ))}
        </select>
      </div>

      {/* History Table */}
      <section className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-zinc-800 text-slate-500 dark:text-zinc-400">
              <tr>
                <th className="py-3 px-4 font-medium">Timestamp</th>
                <th className="py-3 px-4 font-medium">Provider</th>
                <th className="py-3 px-4 font-medium">Type</th>
                <th className="py-3 px-4 font-medium">Model / Unit</th>
                <th className="py-3 px-4 font-medium text-right">Volume</th>
                <th className="py-3 px-4 font-medium text-right">Cost</th>
                <th className="py-3 px-4 font-medium">Data Source</th>
                <th className="py-3 px-4 font-medium">Verification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/70">
              {paged.map((r) => (
                <tr key={r.id}>
                  <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-zinc-300 whitespace-nowrap">
                    {formatDateTime(r.dateIso, settings.dateFormat, true)}
                  </td>
                  <td className="py-2.5 px-4 text-slate-900 dark:text-zinc-100">
                    {getProviderDisplay(r.providerId).shortName}
                  </td>
                  <td className="py-2.5 px-4 text-slate-500 dark:text-zinc-400">{r.kind}</td>
                  <td className="py-2.5 px-4 font-mono">{r.modelOrUnit}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{r.volumeLabel}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {r.costUsd === null
                      ? 'N/A'
                      : formatMoney(r.costUsd, settings.currency, 'USD', 4)}
                  </td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-zinc-400">{r.dataSource}</td>
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    <VerificationLabel status={r.verificationStatus} />
                  </td>
                </tr>
              ))}
              {paged.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    No usage history rows match your search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between px-4 py-3 border-t border-slate-200 dark:border-zinc-800 text-xs text-slate-500 dark:text-zinc-400">
          <span>
            Showing {paged.length} of {filtered.length} record(s)
          </span>
          <div className="flex items-center gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-2.5 py-1 rounded border border-slate-200 dark:border-zinc-800 disabled:opacity-40"
            >
              Prev
            </button>
            <span className="font-mono">
              {page} / {totalPages}
            </span>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-2.5 py-1 rounded border border-slate-200 dark:border-zinc-800 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </section>

      {/* Immutable Raw Snapshots */}
      <section className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-zinc-800/80">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
            Immutable Synchronization Snapshots
          </h3>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-zinc-800/70">
          {usageSnapshots.length === 0 ? (
            <div className="p-6 text-xs text-slate-500 dark:text-zinc-400">
              No raw provider snapshots stored yet. Run a live API sync to store verifiable audit snapshots.
            </div>
          ) : (
            usageSnapshots.slice(0, 12).map((s) => (
              <div key={s.id} className="px-5 py-3 flex items-center justify-between text-xs">
                <div>
                  <span className="font-semibold text-slate-900 dark:text-zinc-100">
                    {getProviderDisplay(s.providerId).shortName}
                  </span>{' '}
                  · <span className="font-mono text-slate-500">{s.endpoint}</span>
                  <div className="text-[11px] text-slate-400">
                    {formatDateTime(s.retrievedAtIso, settings.dateFormat, true)}
                  </div>
                </div>
                <button
                  onClick={() => setSelectedSnapshotJson(s.summaryJson)}
                  className="px-3 py-1 rounded-md border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-900"
                >
                  Inspect JSON
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      {selectedSnapshotJson && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-xl rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200 dark:border-zinc-800">
              <span className="text-xs font-semibold">Raw Snapshot Payload</span>
              <button onClick={() => setSelectedSnapshotJson(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <pre className="p-4 text-xs font-mono overflow-auto max-h-96 text-slate-700 dark:text-zinc-300">
              {selectedSnapshotJson}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
