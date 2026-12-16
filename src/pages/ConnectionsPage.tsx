import React from 'react';
import { ExternalLink, KeyRound, Link2, Unlink } from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import { PROVIDER_REGISTRY } from '../shared/providerRegistry';
import { formatDateTime } from '../lib/formatters';
import { ConnectionStatusLabel } from '../components/StatusLabel';
import type { NavPageId } from '../shared/types';

interface ConnectionsPageProps {
  onOpenAddCredential: (providerId?: string) => void;
  onNavigate: (page: NavPageId) => void;
}

export function ConnectionsPage({ onOpenAddCredential, onNavigate }: ConnectionsPageProps) {
  const {
    connections,
    subscriptions,
    apiAccounts,
    disconnectProvider,
    settings,
    demoMode,
  } = useAppData();

  const consumerProviders = PROVIDER_REGISTRY.filter(
    (p) => p.category === 'subscription' || p.category === 'both'
  );
  const developerProviders = PROVIDER_REGISTRY.filter(
    (p) => p.category === 'api' || p.category === 'both'
  );

  const renderProviderCard = (p: (typeof PROVIDER_REGISTRY)[number], section: 'sub' | 'api') => {
    const conn = connections.find((c) => c.providerId === p.id);
    const matchingAccounts = apiAccounts.filter((a) => a.providerId === p.id);
    const matchingSubs = subscriptions.filter((s) => s.providerId === p.id);
    const isConnected =
      Boolean(conn && conn.status !== 'not_connected') ||
      (section === 'api' ? matchingAccounts.length > 0 : matchingSubs.length > 0);

    const status = conn?.status ?? (isConnected ? 'connected' : 'not_connected');

    return (
      <div
        key={`${section}_${p.id}`}
        className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-5 flex flex-col justify-between gap-4"
      >
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: p.accentColor }}
                />
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
                  {p.displayName}
                </h3>
              </div>
              <div className="mt-1 flex items-center gap-2 text-xs">
                <ConnectionStatusLabel status={status} />
                {conn?.lastSyncAt && (
                  <span className="text-slate-400 dark:text-zinc-500">
                    · Synced {formatDateTime(conn.lastSyncAt, settings.dateFormat)}
                  </span>
                )}
              </div>
            </div>
            {p.docsUrl && (
              <a
                href={p.docsUrl}
                target="_blank"
                rel="noreferrer"
                className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200"
                title="Official documentation"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>

          <div className="text-xs text-slate-600 dark:text-zinc-400 space-y-1">
            <div>
              <span className="font-medium text-slate-800 dark:text-zinc-200">Auth:</span>{' '}
              {p.authMethod}
            </div>
            <p className="text-[11px] leading-relaxed">{p.limitationNote}</p>
          </div>

          <div className="grid grid-cols-1 gap-1.5 text-[11px] pt-1">
            {p.availableMetrics.length > 0 && (
              <div className="text-emerald-700 dark:text-emerald-400">
                Available: {p.availableMetrics.slice(0, 2).join(' · ')}
              </div>
            )}
            {p.unsupportedMetrics.length > 0 && (
              <div className="text-slate-500 dark:text-zinc-500">
                Unsupported: {p.unsupportedMetrics[0]}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-zinc-800/70">
          {section === 'api' ? (
            <button
              onClick={() => onOpenAddCredential(p.id)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-violet-600 text-white hover:bg-violet-500"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{matchingAccounts.length > 0 ? 'Add Another Key' : 'Connect API Key'}</span>
            </button>
          ) : (
            <button
              onClick={() => onNavigate('subscriptions')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-zinc-800 text-slate-800 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-900"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>{matchingSubs.length > 0 ? 'Manage Plan' : 'Track Subscription'}</span>
            </button>
          )}

          {isConnected && !demoMode && (
            <button
              onClick={() => disconnectProvider(p.id)}
              className="flex items-center gap-1 text-xs text-slate-500 hover:text-rose-500"
            >
              <Unlink className="w-3.5 h-3.5" />
              <span>Disconnect</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-8">
      <div>
        <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-zinc-100">
          AI Provider Connections
        </h2>
        <p className="text-xs text-slate-500 dark:text-zinc-400">
          Explicit capability breakdown for every consumer AI subscription and developer API provider. No mock connections or hidden scraping.
        </p>
      </div>

      <section className="space-y-3">
        <h3 className="font-display text-sm font-semibold text-slate-800 dark:text-zinc-200">
          Consumer AI Subscriptions
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {consumerProviders.map((p) => renderProviderCard(p, 'sub'))}
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="font-display text-sm font-semibold text-slate-800 dark:text-zinc-200">
          Developer AI API Platforms
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {developerProviders.map((p) => renderProviderCard(p, 'api'))}
        </div>
      </section>
    </div>
  );
}
