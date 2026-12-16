import React, { useState } from 'react';
import { Check, Copy, KeyRound, Radio, RefreshCw, Trash2, Workflow } from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import { PROVIDER_REGISTRY, getProviderDisplay } from '../shared/providerRegistry';
import { formatDateTime } from '../lib/formatters';
import type { SyncFrequency } from '../shared/types';

export function IntegrationsPage() {
  const {
    apiAccounts,
    syncJobs,
    syncHistory,
    requestLogs,
    updateSyncSchedule,
    syncAccountNow,
    settings,
    demoMode,
    otelConfig,
    generateOtelToken,
    revokeOtelToken,
  } = useAppData();

  const [freshToken, setFreshToken] = useState<string | null>(null);
  const [cliTab, setCliTab] = useState<'claude_code' | 'codex' | 'gateway'>('claude_code');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [tokenBusy, setTokenBusy] = useState(false);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://your-dashboard-url';
  const displayToken = freshToken || '<YOUR_INGEST_TOKEN>';

  const claudeCodeSnippet = `export CLAUDE_CODE_ENABLE_TELEMETRY=1
export OTEL_METRICS_EXPORTER=otlp
export OTEL_LOGS_EXPORTER=otlp
export OTEL_EXPORTER_OTLP_PROTOCOL=http/json
export OTEL_EXPORTER_OTLP_ENDPOINT="${origin}/api/otel"
export OTEL_EXPORTER_OTLP_HEADERS="Authorization=Bearer ${displayToken}"`;

  const codexSnippet = `[otel]
environment = "personal"

[otel.exporter.otlp-http]
endpoint = "${origin}/api/otel/v1/metrics"
protocol = "json"
http_headers = { "Authorization" = "Bearer ${displayToken}" }`;

  const gatewaySnippet = `# OpenAI / Codex CLI (uses your OPENAI_API_KEY + live metering):
export OPENAI_BASE_URL="${origin}/api/gateway/openai/v1"
# In ~/.codex/config.toml set: http_headers = { "X-AIUI-Ingest-Token" = "${displayToken}" }

# Anthropic / Claude Code (uses your ANTHROPIC_API_KEY + live metering):
export ANTHROPIC_BASE_URL="${origin}/api/gateway/anthropic"
export ANTHROPIC_CUSTOM_HEADERS="X-AIUI-Ingest-Token: ${displayToken}"`;

  const activeSnippet =
    cliTab === 'claude_code'
      ? claudeCodeSnippet
      : cliTab === 'codex'
        ? codexSnippet
        : gatewaySnippet;

  const handleCopy = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleGenerate = async () => {
    setTokenBusy(true);
    try {
      const tok = await generateOtelToken();
      setFreshToken(tok);
    } finally {
      setTokenBusy(false);
    }
  };

  const handleRevoke = async () => {
    setTokenBusy(true);
    try {
      await revokeOtelToken();
      setFreshToken(null);
    } finally {
      setTokenBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-zinc-100">
          Integrations, Live CLI Telemetry & Universal Proxy
        </h2>
        <p className="text-xs text-slate-500 dark:text-zinc-400">
          Stream live token changes from Claude Code and OpenAI Codex CLI via OpenTelemetry or API Gateway, and manage server-side sync schedules.
        </p>
      </div>

      {/* Live CLI Telemetry Collector (Claude Code & OpenAI Codex CLI) */}
      <section className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-zinc-800/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-cyan-500" />
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
                Live CLI Token Collector (Claude Code &amp; Codex CLI)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                Receives live OTLP/HTTP JSON metrics or gateway calls and updates your dashboard automatically every 10s.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span
              className={`font-medium ${
                otelConfig.configured
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-zinc-400'
              }`}
            >
              {otelConfig.configured
                ? `Active (${otelConfig.prefix}) · ${otelConfig.eventsReceived} batch(es)`
                : 'Not configured'}
            </span>
          </div>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-600 dark:text-zinc-400">
              {otelConfig.lastUsedIso ? (
                <span>
                  Last live event received:{' '}
                  <span className="font-mono text-slate-800 dark:text-zinc-200">
                    {formatDateTime(otelConfig.lastUsedIso, settings.dateFormat, true)}
                  </span>
                </span>
              ) : (
                <span>
                  Generate a collector ingest token to authenticate telemetry from your local terminal.
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={demoMode || tokenBusy}
                onClick={handleGenerate}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-violet-600 text-white hover:bg-violet-500 disabled:opacity-50"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>{otelConfig.configured ? 'Rotate Ingest Token' : 'Generate Ingest Token'}</span>
              </button>
              {otelConfig.configured && (
                <button
                  type="button"
                  disabled={demoMode || tokenBusy}
                  onClick={handleRevoke}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-300 hover:text-rose-500"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Revoke</span>
                </button>
              )}
            </div>
          </div>

          {freshToken && (
            <div className="p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <div className="font-semibold text-emerald-700 dark:text-emerald-300">
                  Copy your ingest token now (shown once):
                </div>
                <div className="font-mono text-emerald-800 dark:text-emerald-200 break-all">
                  {freshToken}
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleCopy('token', freshToken)}
                className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 text-white hover:bg-emerald-500 shrink-0"
              >
                {copiedId === 'token' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copiedId === 'token' ? 'Copied' : 'Copy Token'}</span>
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 dark:border-zinc-800 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setCliTab('claude_code')}
                className={`px-3 py-1 rounded-md ${
                  cliTab === 'claude_code'
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-600 dark:text-zinc-400'
                }`}
              >
                Claude Code (OTel)
              </button>
              <button
                type="button"
                onClick={() => setCliTab('codex')}
                className={`px-3 py-1 rounded-md ${
                  cliTab === 'codex'
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-600 dark:text-zinc-400'
                }`}
              >
                Codex CLI (OTel)
              </button>
              <button
                type="button"
                onClick={() => setCliTab('gateway')}
                className={`px-3 py-1 rounded-md ${
                  cliTab === 'gateway'
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-600 dark:text-zinc-400'
                }`}
              >
                Gateway Proxy (API Keys)
              </button>
            </div>

            <button
              type="button"
              onClick={() => handleCopy('snippet', activeSnippet)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-900"
            >
              {copiedId === 'snippet' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedId === 'snippet' ? 'Copied Config' : 'Copy Config'}</span>
            </button>
          </div>

          <pre className="p-3.5 rounded-lg bg-slate-900 text-zinc-100 text-xs font-mono overflow-x-auto leading-relaxed">
            {activeSnippet}
          </pre>

          <p className="text-[11px] text-slate-500 dark:text-zinc-400">
            Note for <strong>Antigravity IDE</strong>: Type <span className="font-mono">/usage</span> in the prompt box or run <span className="font-mono">agy usage</span> in your terminal for live 5-hour/weekly plan quotas (Antigravity does not export external OTel token streams for its built-in subscription login).
          </p>
        </div>
      </section>

      {/* Background Sync Scheduler */}
      <section className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-zinc-800/80 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Workflow className="w-4 h-4 text-violet-500" />
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
              Background Sync Scheduler
            </h3>
          </div>
          <span className="text-xs text-slate-500 dark:text-zinc-400">
            Runs server-side every 60s check cycle
          </span>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-zinc-800/70">
          {apiAccounts.length === 0 ? (
            <div className="p-6 text-xs text-slate-500 dark:text-zinc-400">
              Connect an API account to configure automated background synchronization schedules.
            </div>
          ) : (
            apiAccounts.map((acc) => {
              const job = syncJobs.find((j) => j.accountId === acc.id);
              const freq = job?.frequency ?? acc.syncFrequency;
              const enabled = job?.enabled ?? freq !== 'manual';
              return (
                <div
                  key={acc.id}
                  className="p-4 flex flex-wrap items-center justify-between gap-4 text-xs"
                >
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-zinc-100">
                      {acc.accountName} · {getProviderDisplay(acc.providerId).shortName}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-zinc-400">
                      Last run:{' '}
                      {acc.lastSyncIso
                        ? formatDateTime(acc.lastSyncIso, settings.dateFormat, true)
                        : 'Not yet run'}
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <select
                      disabled={demoMode}
                      value={freq}
                      onChange={(e) =>
                        updateSyncSchedule(
                          acc,
                          e.target.value as SyncFrequency,
                          e.target.value !== 'manual'
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs"
                    >
                      <option value="15m">15m</option>
                      <option value="30m">30m</option>
                      <option value="1h">1h</option>
                      <option value="6h">6h</option>
                      <option value="daily">Daily</option>
                      <option value="manual">Manual</option>
                    </select>

                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={demoMode}
                        checked={enabled}
                        onChange={(e) => updateSyncSchedule(acc, freq, e.target.checked)}
                      />
                      <span>Enabled</span>
                    </label>

                    <button
                      disabled={demoMode}
                      onClick={() => syncAccountNow(acc)}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-900 disabled:opacity-50"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Run</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Sync History Log */}
      <section className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-zinc-800/80">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
            Synchronization Execution History
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-zinc-800 text-slate-500 dark:text-zinc-400">
              <tr>
                <th className="py-3 px-4 font-medium">Started</th>
                <th className="py-3 px-4 font-medium">Provider</th>
                <th className="py-3 px-4 font-medium">Result</th>
                <th className="py-3 px-4 font-medium text-right">Records</th>
                <th className="py-3 px-4 font-medium text-right">Duration</th>
                <th className="py-3 px-4 font-medium">Message</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/70">
              {syncHistory.slice(0, 15).map((h) => (
                <tr key={h.id}>
                  <td className="py-2.5 px-4 font-mono whitespace-nowrap">
                    {formatDateTime(h.startedAtIso, settings.dateFormat, true)}
                  </td>
                  <td className="py-2.5 px-4">{getProviderDisplay(h.providerId).shortName}</td>
                  <td
                    className={`py-2.5 px-4 font-medium ${
                      h.result === 'success'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : h.result === 'failed'
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {h.result}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {h.recordsRetrieved}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{h.durationMs}ms</td>
                  <td className="py-2.5 px-4 text-slate-500 dark:text-zinc-400 truncate max-w-xs">
                    {h.errorMessage || 'OK'}
                  </td>
                </tr>
              ))}
              {syncHistory.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500">
                    No synchronization runs logged yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Universal Proxy Logs & Registry Explorer */}
      <section className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-zinc-800/80">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
              Universal AI API Proxy Request Logs
            </h3>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-zinc-800/70 max-h-80 overflow-y-auto">
            {requestLogs.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">No Universal Proxy calls logged yet.</div>
            ) : (
              requestLogs.slice(0, 15).map((log) => (
                <div key={log.id} className="px-4 py-3 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-mono font-medium">
                      {getProviderDisplay(log.providerId).shortName} · {log.model}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-zinc-400">
                      {formatDateTime(log.timestampIso, settings.dateFormat, true)} · {log.durationMs}ms ·{' '}
                      {log.status}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div>{log.totalTokens} tok</div>
                    <div className="text-[11px] text-slate-500">${log.costUsd.toFixed(4)}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-zinc-800/80">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
              Official Endpoint & Rate-Limit Registry
            </h3>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-zinc-800/70 max-h-80 overflow-y-auto">
            {PROVIDER_REGISTRY.filter((p) => p.supportedEndpoints.length > 0).map((p) => (
              <div key={p.id} className="p-4 space-y-1 text-xs">
                <div className="font-semibold text-slate-900 dark:text-zinc-100">
                  {p.displayName}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-zinc-400">
                  Rate limits: {p.rateLimits}
                </div>
                <div className="font-mono text-[11px] text-cyan-600 dark:text-cyan-400 truncate">
                  {p.supportedEndpoints.join(' | ')}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
