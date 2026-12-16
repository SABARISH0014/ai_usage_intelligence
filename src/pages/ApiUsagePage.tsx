import React, { useState } from 'react';
import {
  Cpu,
  KeyRound,
  Play,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import { PROVIDER_REGISTRY, getProviderDisplay } from '../shared/providerRegistry';
import {
  formatDateTime,
  formatMoney,
  formatNumber,
  formatTokens,
} from '../lib/formatters';
import { VerificationLabel } from '../components/StatusLabel';

export function ApiUsagePage({ onOpenAddCredential }: { onOpenAddCredential: () => void }) {
  const {
    apiAccounts,
    summary,
    syncAccountNow,
    sendProxyRequest,
    importUsageCsv,
    settings,
    demoMode,
  } = useAppData();

  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  // Universal Proxy Playground state
  const [proxyAccountId, setProxyAccountId] = useState<string>(apiAccounts[0]?.id || '');
  const [proxyModel, setProxyModel] = useState<string>('gpt-4o-mini');
  const [proxyPrompt, setProxyPrompt] = useState<string>('Summarize the current AI API status in one sentence.');
  const [proxyRunning, setProxyRunning] = useState(false);
  const [proxyOutput, setProxyOutput] = useState<string | null>(null);

  // CSV Import state
  const [csvProvider, setCsvProvider] = useState('openai_api');
  const [csvText, setCsvText] = useState(
    'date,provider,model,requests,input_tokens,output_tokens,cost_usd\n2026-03-01,gemini_api,gemini-2.5-flash,120,240000,48000,0.065'
  );
  const [csvResult, setCsvResult] = useState<string | null>(null);

  const cur = settings.currency;
  const selectedProxyAccount =
    apiAccounts.find((a) => a.id === proxyAccountId) ?? apiAccounts[0];

  const handleSync = async (accId: string) => {
    const acc = apiAccounts.find((a) => a.id === accId);
    if (!acc) return;
    setSyncingId(accId);
    setSyncNotice(null);
    try {
      const msg = await syncAccountNow(acc);
      setSyncNotice(`${acc.accountName}: ${msg}`);
    } catch (err) {
      setSyncNotice(err instanceof Error ? err.message : 'Sync failed.');
    } finally {
      setSyncingId(null);
    }
  };

  const handleRunProxy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProxyAccount) return;
    setProxyRunning(true);
    setProxyOutput(null);
    try {
      const res = await sendProxyRequest({
        account: selectedProxyAccount,
        model: proxyModel,
        prompt: proxyPrompt,
      });
      if (res.ok) {
        setProxyOutput(
          `Success (${res.tokens ?? 0} tokens · ${formatMoney(res.costUsd ?? 0, cur, 'USD')}): ${res.replyText || ''}`
        );
      } else {
        setProxyOutput(`Error: ${res.error || 'Proxy request failed.'}`);
      }
    } finally {
      setProxyRunning(false);
    }
  };

  const handleCsvImport = async () => {
    setCsvResult(null);
    try {
      const count = await importUsageCsv(csvText, csvProvider);
      setCsvResult(`Imported ${count} CSV usage row(s) into Firestore.`);
    } catch (err) {
      setCsvResult(err instanceof Error ? err.message : 'CSV import failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-zinc-100">
            Developer AI API Usage Tracker
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            Track official usage & billing APIs (OpenAI Admin, Anthropic Admin, OpenRouter, DeepSeek, GitHub Copilot Org) plus Universal Proxy & CSV metering.
          </p>
        </div>
        <button
          onClick={onOpenAddCredential}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-violet-600 text-white hover:bg-violet-500"
        >
          <KeyRound className="w-3.5 h-3.5" />
          <span>Add API Key</span>
        </button>
      </div>

      {syncNotice && (
        <div className="px-4 py-3 rounded-xl border border-cyan-500/30 bg-cyan-500/10 text-xs text-cyan-800 dark:text-cyan-200">
          {syncNotice}
        </div>
      )}

      {/* Summary Strip */}
      <section className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3.5">
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-4">
          <div className="text-[11px] text-slate-500 dark:text-zinc-400">API Requests</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums">
            {formatNumber(summary.totalApiRequests)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-4">
          <div className="text-[11px] text-slate-500 dark:text-zinc-400">Input Tokens</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums">
            {formatTokens(summary.totalInputTokens)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-4">
          <div className="text-[11px] text-slate-500 dark:text-zinc-400">Output Tokens</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums">
            {formatTokens(summary.totalOutputTokens)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-4">
          <div className="text-[11px] text-slate-500 dark:text-zinc-400">Cached Tokens</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums">
            {formatTokens(summary.totalCachedTokens)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-4">
          <div className="text-[11px] text-slate-500 dark:text-zinc-400">Avg Latency</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums">
            {summary.avgLatencyMs ? `${summary.avgLatencyMs}ms` : 'Unavailable'}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-4">
          <div className="text-[11px] text-slate-500 dark:text-zinc-400">Window API Spend</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums">
            {formatMoney(summary.apiExpenditure, cur, cur)}
          </div>
        </div>
      </section>

      {/* Connected API Accounts */}
      <section className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-zinc-800/80 flex items-center justify-between">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
            Connected Developer API Accounts
          </h3>
          <span className="text-xs text-slate-500 dark:text-zinc-400">
            {apiAccounts.length} account(s)
          </span>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-zinc-800/70">
          {apiAccounts.length === 0 ? (
            <div className="p-6 text-xs text-slate-500 dark:text-zinc-400">
              No API accounts connected. Click &ldquo;Add API Key&rdquo; to connect OpenAI, Anthropic, Gemini, OpenRouter, DeepSeek, Groq, Mistral, xAI, Cohere, or a custom OpenAI-compatible API.
            </div>
          ) : (
            apiAccounts.map((acc) => {
              const cap = getProviderDisplay(acc.providerId);
              const rows = summary.filteredUsage.filter((u) => u.accountId === acc.id);
              const tokens = rows.reduce((s, r) => s + r.totalTokens, 0);
              const reqs = rows.reduce((s, r) => s + r.requests, 0);
              const spend = rows.reduce((s, r) => s + r.costUsd, 0);
              const models = [...new Set(rows.map((r) => r.model))];
              return (
                <div
                  key={acc.id}
                  className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Cpu className="w-4 h-4 shrink-0" style={{ color: cap.accentColor }} />
                      <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                        {acc.accountName}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-zinc-400">
                        · {cap.displayName} · <span className="font-mono">{acc.maskedKey}</span>
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-zinc-400 flex flex-wrap items-center gap-2">
                      <span>Key tier: {acc.keyType}</span>
                      <span>·</span>
                      <span>Status: {acc.credentialStatus}</span>
                      <span>·</span>
                      <span>
                        Last sync:{' '}
                        {acc.lastSyncIso
                          ? formatDateTime(acc.lastSyncIso, settings.dateFormat, true)
                          : 'Never'}
                      </span>
                      {typeof acc.balanceAmount === 'number' && (
                        <>
                          <span>·</span>
                          <span className="text-emerald-600 dark:text-emerald-400 font-mono">
                            Balance: {formatMoney(acc.balanceAmount, cur, acc.balanceCurrency || 'USD')}
                          </span>
                        </>
                      )}
                    </div>
                    {models.length > 0 && (
                      <div className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                        Models: {models.join(', ')}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <div className="text-right">
                      <div className="font-mono text-sm font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">
                        {formatMoney(spend, cur, 'USD')}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 tabular-nums">
                        {formatTokens(tokens)} tok · {formatNumber(reqs)} req
                      </div>
                    </div>
                    <button
                      onClick={() => handleSync(acc.id)}
                      disabled={syncingId === acc.id || demoMode}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-900 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${syncingId === acc.id ? 'animate-spin' : ''}`}
                      />
                      <span>Sync Now</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Universal Proxy & CSV Import */}
      <section className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <form
          onSubmit={handleRunProxy}
          className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-5 space-y-4"
        >
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
              Universal AI API Proxy Metering
            </h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              For providers without historical billing REST APIs (Gemini API, Groq, Cohere, standard keys), route calls through the server-side proxy to capture exact input/output tokens, latency, and cost.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">
                API Account
              </label>
              <select
                value={selectedProxyAccount?.id || ''}
                onChange={(e) => {
                  const id = e.target.value;
                  setProxyAccountId(id);
                  const found = apiAccounts.find((a) => a.id === id);
                  if (found) {
                    const models = getProviderDisplay(found.providerId).defaultModels;
                    if (models[0]) setProxyModel(models[0]);
                  }
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs"
              >
                {apiAccounts.length === 0 ? (
                  <option value="">No API accounts available</option>
                ) : (
                  apiAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.accountName} ({getProviderDisplay(a.providerId).shortName})
                    </option>
                  ))
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">Model</label>
              <input
                type="text"
                value={proxyModel}
                onChange={(e) => setProxyModel(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">
              Test Prompt
            </label>
            <textarea
              rows={3}
              value={proxyPrompt}
              onChange={(e) => setProxyPrompt(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs"
            />
          </div>

          {proxyOutput && (
            <div className="p-3 rounded-lg bg-slate-100 dark:bg-zinc-900 text-xs text-slate-700 dark:text-zinc-200 whitespace-pre-wrap">
              {proxyOutput}
            </div>
          )}

          <div className="flex items-center justify-between">
            <span className="text-[11px] text-slate-500 dark:text-zinc-400">
              Detailed prompt logging: {settings.detailedProxyLogging ? 'Enabled' : 'Metadata only'}
            </span>
            <button
              type="submit"
              disabled={proxyRunning || demoMode || !selectedProxyAccount}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-cyan-600 text-white hover:bg-cyan-500 disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{proxyRunning ? 'Metering...' : 'Send Metered Request'}</span>
            </button>
          </div>
        </form>

        <div className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-5 space-y-4">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
              CSV Usage & Billing Import
            </h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Import official CSV exports from Google Cloud Billing, Groq Console, Cursor, or OpenAI into your tracked records (marked as Manually Entered).
            </p>
          </div>

          <div>
            <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">
              Default Provider (if CSV lacks provider column)
            </label>
            <select
              value={csvProvider}
              onChange={(e) => setCsvProvider(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs"
            >
              {PROVIDER_REGISTRY.filter((p) => p.category !== 'subscription').map((p) => (
                <option key={p.id} value={p.id}>
                  {p.displayName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">
              CSV Content (date,provider,model,requests,input_tokens,output_tokens,cost_usd)
            </label>
            <textarea
              rows={4}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs font-mono"
            />
          </div>

          {csvResult && (
            <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-zinc-900 text-xs text-slate-700 dark:text-zinc-200">
              {csvResult}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              disabled={demoMode}
              onClick={handleCsvImport}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-slate-900 dark:bg-zinc-800 text-white hover:bg-slate-800 dark:hover:bg-zinc-700 disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import CSV Rows</span>
            </button>
          </div>
        </div>
      </section>

      {/* Model Breakdown Table */}
      <section className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-zinc-800/80">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
            Recent API Usage Records
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-zinc-800 text-slate-500 dark:text-zinc-400">
              <tr>
                <th className="py-3 px-4 font-medium">Date</th>
                <th className="py-3 px-4 font-medium">Provider</th>
                <th className="py-3 px-4 font-medium">Model</th>
                <th className="py-3 px-4 font-medium text-right">Requests</th>
                <th className="py-3 px-4 font-medium text-right">Input</th>
                <th className="py-3 px-4 font-medium text-right">Output</th>
                <th className="py-3 px-4 font-medium text-right">Cost</th>
                <th className="py-3 px-4 font-medium">Provenance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/70">
              {summary.filteredUsage.slice(0, 15).map((r) => (
                <tr key={r.id}>
                  <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-zinc-300 whitespace-nowrap">
                    {formatDateTime(r.dateIso, settings.dateFormat)}
                  </td>
                  <td className="py-2.5 px-4 text-slate-800 dark:text-zinc-200">
                    {getProviderDisplay(r.providerId).shortName}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-700 dark:text-zinc-300">
                    {r.model}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {formatNumber(r.requests)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {formatTokens(r.inputTokens)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {formatTokens(r.outputTokens)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {formatMoney(r.costUsd, cur, 'USD', 4)}
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    <VerificationLabel status={r.verificationStatus} />
                  </td>
                </tr>
              ))}
              {summary.filteredUsage.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500 dark:text-zinc-400">
                    No API usage records in the selected date filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
