import React, { useState } from 'react';
import {
  AlertCircle,
  Clock,
  CreditCard,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import { PROVIDER_REGISTRY, getProviderDisplay } from '../shared/providerRegistry';
import {
  formatCountdown,
  formatDateTime,
  formatMoney,
  formatResetSchedule,
} from '../lib/formatters';
import { VerificationLabel } from '../components/StatusLabel';
import type { MeasurementType, ResetSchedule, SubscriptionRecord } from '../shared/types';

export function SubscriptionsPage() {
  const {
    subscriptions,
    addSubscription,
    updateSubscription,
    deleteSubscription,
    logSubscriptionUsage,
    settings,
    demoMode,
  } = useAppData();

  const [showAdd, setShowAdd] = useState(false);
  const [providerId, setProviderId] = useState('chatgpt');
  const [planName, setPlanName] = useState('ChatGPT Plus');
  const [price, setPrice] = useState(20);
  const [currency, setCurrency] = useState('USD');
  const [billingCycle, setBillingCycle] = useState<SubscriptionRecord['billingCycle']>('monthly');
  const [renewalDate, setRenewalDate] = useState('');
  const [measurementType, setMeasurementType] = useState<MeasurementType>('messages');
  const [usageQuota, setUsageQuota] = useState<string>('80');
  const [resetSchedule, setResetSchedule] = useState<ResetSchedule>('rolling_3h');
  const [restrictions, setRestrictions] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [logAmountById, setLogAmountById] = useState<Record<string, string>>({});

  const subProviders = PROVIDER_REGISTRY.filter(
    (p) => p.category === 'subscription' || p.category === 'both'
  );

  const handleProviderChange = (pid: string) => {
    setProviderId(pid);
    const cap = PROVIDER_REGISTRY.find((p) => p.id === pid);
    const defaultPlan = cap?.subscriptionPlans?.[0];
    if (defaultPlan) {
      setPlanName(defaultPlan.name);
      setPrice(defaultPlan.priceUsd);
      setBillingCycle(defaultPlan.billingCycle);
      setMeasurementType(defaultPlan.measurementType);
      setUsageQuota(defaultPlan.defaultQuota ? String(defaultPlan.defaultQuota) : '');
      setResetSchedule(defaultPlan.resetSchedule);
      setRestrictions(defaultPlan.restrictions);
    } else {
      setPlanName('Custom Plan');
      setRestrictions('');
    }
  };

  const computeNextResetIso = (schedule: ResetSchedule): string | undefined => {
    const now = Date.now();
    if (schedule === 'rolling_3h') return new Date(now + 3 * 3600_000).toISOString();
    if (schedule === 'rolling_5h') return new Date(now + 5 * 3600_000).toISOString();
    if (schedule === 'daily') return new Date(now + 24 * 3600_000).toISOString();
    if (schedule === 'weekly') return new Date(now + 7 * 86400_000).toISOString();
    if (schedule === 'monthly') return new Date(now + 30 * 86400_000).toISOString();
    return undefined;
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSaving(true);
    try {
      const cap = getProviderDisplay(providerId);
      const qNum = usageQuota ? Number(usageQuota) : undefined;
      await addSubscription({
        providerId,
        subscriptionName: planName || cap.displayName,
        plan: planName || 'Standard',
        price: Number(price) || 0,
        currency,
        billingCycle,
        startDate: new Date().toISOString().slice(0, 10),
        renewalDate: renewalDate || undefined,
        measurementType,
        usageQuota: qNum,
        consumedQuota: qNum ? 0 : undefined,
        quotaSupported: Boolean(qNum),
        usageRestrictions: restrictions || undefined,
        resetSchedule,
        nextResetAt: computeNextResetIso(resetSchedule),
        resetSource: 'manual',
        status: 'active',
        dataSource: 'Manual Quota & Billing',
        verificationStatus: 'manually_entered',
        lastUpdatedIso: new Date().toISOString(),
      });
      setShowAdd(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add subscription.');
    } finally {
      setSaving(false);
    }
  };

  const handleLogUsage = async (sub: SubscriptionRecord) => {
    const raw = Number(logAmountById[sub.id] ?? '1');
    if (!Number.isFinite(raw) || raw <= 0) return;
    await logSubscriptionUsage({ subscriptionId: sub.id, amount: raw });
    setLogAmountById((prev) => ({ ...prev, [sub.id]: '1' }));
  };

  const handleResetQuota = async (sub: SubscriptionRecord) => {
    await updateSubscription(sub.id, {
      consumedQuota: 0,
      nextResetAt: computeNextResetIso(sub.resetSchedule),
      status: 'active',
    });
  };

  const monthlyTotal = subscriptions
    .filter((s) => s.status === 'active' || s.status === 'stale')
    .reduce((sum, s) => {
      const factor = s.billingCycle === 'yearly' ? 1 / 12 : s.billingCycle === 'weekly' ? 4.33 : 1;
      return sum + s.price * factor;
    }, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-zinc-100">
            Consumer AI Subscriptions
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            Track ChatGPT, Claude, Google AI, Perplexity, Grok, Cursor, and Copilot plans, reset timers, and manual usage logs separately from developer API tokens.
          </p>
        </div>
        <button
          onClick={() => setShowAdd((v) => !v)}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-violet-600 text-white hover:bg-violet-500"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Subscription</span>
        </button>
      </div>

      {/* Transparency notice */}
      <div className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-4 flex items-start gap-3 text-xs text-slate-600 dark:text-zinc-400">
        <AlertCircle className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
        <div>
          Consumer web plans (ChatGPT Plus/Pro, Claude Pro/Max, Google AI Pro/Ultra, Perplexity Pro, Grok, Cursor Pro) do not provide official public usage REST APIs. This platform never scrapes browser cookies or collects your web passwords — use the quota logging and reset countdown engine below to maintain verified personal records.
        </div>
      </div>

      {/* Add Subscription Form */}
      {showAdd && (
        <form
          onSubmit={handleCreate}
          className="rounded-xl border border-violet-500/30 bg-white dark:bg-[#111115] p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
              Add Consumer AI Subscription
            </h3>
            <span className="text-xs text-slate-500 dark:text-zinc-400">
              Normalized monthly spend: {formatMoney(monthlyTotal, settings.currency, 'USD')}
            </span>
          </div>

          {demoMode && (
            <div className="p-3 rounded-lg border border-amber-500/30 bg-amber-500/10 text-xs text-amber-700 dark:text-amber-300">
              Remove Demo Data in the top bar before saving real subscriptions.
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">Provider</label>
              <select
                value={providerId}
                onChange={(e) => handleProviderChange(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs"
              >
                {subProviders.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.displayName}
                  </option>
                ))}
                <option value="custom_sub">Custom AI Subscription</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">Plan Name</label>
              <input
                type="text"
                required
                value={planName}
                onChange={(e) => setPlanName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">Price</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={price}
                onChange={(e) => setPrice(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">Billing Cycle</label>
              <select
                value={billingCycle}
                onChange={(e) => setBillingCycle(e.target.value as SubscriptionRecord['billingCycle'])}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs"
              >
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
                <option value="weekly">Weekly</option>
                <option value="custom">Custom</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">Currency</label>
              <input
                type="text"
                value={currency}
                onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">Quota Unit</label>
              <select
                value={measurementType}
                onChange={(e) => setMeasurementType(e.target.value as MeasurementType)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs"
              >
                <option value="messages">Messages</option>
                <option value="requests">Requests</option>
                <option value="credits">Credits</option>
                <option value="tokens">Tokens</option>
                <option value="model_specific">Model-specific</option>
                <option value="custom">Custom</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">
                Quota Limit (leave blank if uncapped)
              </label>
              <input
                type="number"
                min="0"
                placeholder="e.g. 80"
                value={usageQuota}
                onChange={(e) => setUsageQuota(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">Reset Schedule</label>
              <select
                value={resetSchedule}
                onChange={(e) => setResetSchedule(e.target.value as ResetSchedule)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs"
              >
                <option value="rolling_3h">Rolling 3-hour</option>
                <option value="rolling_5h">Rolling 5-hour</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="custom">Custom</option>
                <option value="unknown">Unknown / Not exposed</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">Renewal Date</label>
              <input
                type="date"
                value={renewalDate}
                onChange={(e) => setRenewalDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">
                Usage Restrictions / Notes
              </label>
              <input
                type="text"
                value={restrictions}
                onChange={(e) => setRestrictions(e.target.value)}
                placeholder="e.g. Rolling 3h window on flagship reasoning models"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-3.5 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || demoMode}
              className="px-4 py-1.5 rounded-lg text-xs font-medium bg-violet-600 text-white hover:bg-violet-500 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Subscription'}
            </button>
          </div>
        </form>
      )}

      {/* Subscription Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {subscriptions.length === 0 ? (
          <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-8 text-center text-xs text-slate-500 dark:text-zinc-400">
            No subscriptions tracked yet. Click &ldquo;Add Subscription&rdquo; to track ChatGPT Plus, Claude Pro, Google AI Pro, Cursor, or any custom AI plan.
          </div>
        ) : (
          subscriptions.map((sub) => {
            const cap = getProviderDisplay(sub.providerId);
            const hasQuota = typeof sub.usageQuota === 'number' && sub.usageQuota > 0;
            const consumed = sub.consumedQuota ?? 0;
            const remaining = hasQuota ? Math.max(0, (sub.usageQuota ?? 0) - consumed) : null;
            const pct = hasQuota ? Math.min(100, (consumed / (sub.usageQuota ?? 1)) * 100) : null;
            const isStale =
              sub.lastUpdatedIso &&
              Date.now() - new Date(sub.lastUpdatedIso).getTime() > 7 * 86400_000;

            return (
              <div
                key={sub.id}
                className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <CreditCard className="w-4 h-4 shrink-0" style={{ color: cap.accentColor }} />
                      <h3 className="font-display text-base font-semibold text-slate-900 dark:text-zinc-100">
                        {sub.subscriptionName}
                      </h3>
                      {isStale && (
                        <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                          STALE
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-xs text-slate-500 dark:text-zinc-400 flex flex-wrap items-center gap-1.5">
                      <span>{cap.displayName}</span>
                      <span>·</span>
                      <VerificationLabel status={sub.verificationStatus} />
                      <span>·</span>
                      <span>{sub.status}</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-lg font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">
                      {formatMoney(sub.price, settings.currency, sub.currency)}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-zinc-400">
                      per {sub.billingCycle}
                    </div>
                  </div>
                </div>

                {sub.usageRestrictions && (
                  <p className="text-xs text-slate-600 dark:text-zinc-400">{sub.usageRestrictions}</p>
                )}

                {hasQuota ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono text-slate-700 dark:text-zinc-200 tabular-nums">
                        {consumed} / {sub.usageQuota} {sub.measurementType} consumed ({remaining} remaining)
                      </span>
                      <span className="font-mono text-slate-500 dark:text-zinc-400 tabular-nums">
                        {pct?.toFixed(0)}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-zinc-900 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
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
                  <div className="text-xs text-slate-500 dark:text-zinc-400">
                    Quota limit: {sub.quotaSupported ? 'Unlimited' : 'Not exposed by provider'}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-zinc-800/70 text-xs text-slate-500 dark:text-zinc-400">
                  <div className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    <span>{formatResetSchedule(sub.resetSchedule)}</span>
                    {sub.nextResetAt && (
                      <span className="font-mono text-slate-700 dark:text-zinc-300">
                        ({formatCountdown(sub.nextResetAt)})
                      </span>
                    )}
                  </div>
                  <span>Renews: {formatDateTime(sub.renewalDate, settings.dateFormat)}</span>
                </div>

                {!demoMode && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-zinc-800/70">
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        value={logAmountById[sub.id] ?? '1'}
                        onChange={(e) =>
                          setLogAmountById((prev) => ({ ...prev, [sub.id]: e.target.value }))
                        }
                        className="w-16 px-2 py-1 rounded-md border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs font-mono"
                      />
                      <button
                        onClick={() => handleLogUsage(sub)}
                        className="px-3 py-1 rounded-md text-xs font-medium bg-slate-900 dark:bg-zinc-800 text-white hover:bg-slate-800 dark:hover:bg-zinc-700"
                      >
                        Log {sub.measurementType}
                      </button>
                      <button
                        onClick={() => handleResetQuota(sub)}
                        title="Reset quota window"
                        className="flex items-center gap-1 px-2.5 py-1 rounded-md text-xs border border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-900"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset</span>
                      </button>
                    </div>
                    <button
                      onClick={() => deleteSubscription(sub.id)}
                      title="Delete subscription"
                      className="p-1.5 rounded-md text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
