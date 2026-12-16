import React, { useState } from 'react';
import { Check, ChevronRight, Sparkles, X } from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import { SUPPORTED_CURRENCIES } from '../lib/formatters';
import { PROVIDER_REGISTRY } from '../shared/providerRegistry';
import type { SyncFrequency } from '../shared/types';

export function OnboardingModal({ onOpenAddCredential }: { onOpenAddCredential: () => void }) {
  const {
    showOnboarding,
    completeOnboarding,
    addSubscription,
    updateSettings,
    updateBudgetConfig,
    enableDemoMode,
    settings,
    budget,
  } = useAppData();

  const [step, setStep] = useState(1);
  const [selectedSubs, setSelectedSubs] = useState<string[]>(['chatgpt', 'claude']);
  const [syncFreq, setSyncFreq] = useState<SyncFrequency>(settings.defaultSyncFrequency);
  const [currency, setCurrency] = useState(settings.currency);
  const [monthlyApiBudget, setMonthlyApiBudget] = useState(budget.monthlyApiBudget);
  const [monthlySubBudget, setMonthlySubBudget] = useState(budget.monthlySubscriptionBudget);
  const [saving, setSaving] = useState(false);

  if (!showOnboarding) return null;

  const subProviders = PROVIDER_REGISTRY.filter(
    (p) => p.category === 'subscription' || p.category === 'both'
  );
  const apiProviders = PROVIDER_REGISTRY.filter(
    (p) => p.category === 'api' || p.category === 'both'
  );

  const toggleSub = (id: string) => {
    setSelectedSubs((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleFinish = async () => {
    setSaving(true);
    try {
      for (const pid of selectedSubs) {
        const cap = subProviders.find((p) => p.id === pid);
        const plan = cap?.subscriptionPlans?.[0];
        if (cap && plan) {
          await addSubscription({
            providerId: pid,
            subscriptionName: plan.name,
            plan: plan.name,
            price: plan.priceUsd,
            currency: 'USD',
            billingCycle: plan.billingCycle,
            measurementType: plan.measurementType,
            usageQuota: plan.defaultQuota,
            consumedQuota: 0,
            quotaSupported: false,
            usageRestrictions: plan.restrictions,
            resetSchedule: plan.resetSchedule,
            resetSource: 'manual',
            status: 'active',
            dataSource: 'Manual Quota & Billing',
            verificationStatus: 'manually_entered',
            lastUpdatedIso: new Date().toISOString(),
          });
        }
      }
      await updateSettings({ currency, defaultSyncFrequency: syncFreq });
      await updateBudgetConfig({
        currency,
        monthlyApiBudget,
        monthlySubscriptionBudget: monthlySubBudget,
        combinedMonthlyBudget: monthlyApiBudget + monthlySubBudget,
      });
      await completeOnboarding();
    } finally {
      setSaving(false);
    }
  };

  const handleStartDemo = async () => {
    await enableDemoMode();
    await completeOnboarding();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-zinc-800">
          <div className="text-xs font-medium text-slate-500 dark:text-zinc-400">
            Setup Step {step} of 7
          </div>
          <button
            onClick={completeOnboarding}
            className="text-xs text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 flex items-center gap-1"
          >
            <span>Skip Setup</span>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
          {step === 1 && (
            <div className="space-y-4">
              <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-zinc-100">
                Welcome to AI Usage Intelligence
              </h2>
              <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">
                Centralize your personal AI consumer subscriptions (ChatGPT, Claude, Google AI, Cursor, Copilot) alongside your developer API usage and costs in one trustworthy dashboard. We only use official documented endpoints and never scrape browser cookies or fabricate quotas.
              </p>
              <div className="pt-2 flex flex-wrap gap-3">
                <button
                  onClick={handleStartDemo}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Explore with Sample Demo Data First</span>
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-zinc-100">
                Select AI Subscription Providers
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Choose subscriptions you want to track for renewals, monthly spend, and quota resets.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {subProviders.map((p) => {
                  const selected = selectedSubs.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => toggleSub(p.id)}
                      className={`flex items-center justify-between p-3 rounded-lg border text-left transition-colors ${
                        selected
                          ? 'border-violet-500 bg-violet-500/10 text-slate-900 dark:text-zinc-100'
                          : 'border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-400 hover:bg-slate-50 dark:hover:bg-zinc-900'
                      }`}
                    >
                      <span className="text-sm font-medium">{p.displayName}</span>
                      {selected && <Check className="w-4 h-4 text-violet-500" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-zinc-100">
                Subscription Capability & Transparency Check
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Before connecting accounts, review what each consumer provider officially exposes:
              </p>
              <div className="space-y-2">
                {subProviders
                  .filter((p) => selectedSubs.includes(p.id))
                  .map((p) => (
                    <div
                      key={p.id}
                      className="p-3 rounded-lg border border-slate-200 dark:border-zinc-800 text-xs space-y-1"
                    >
                      <div className="font-semibold text-slate-900 dark:text-zinc-100">
                        {p.displayName} · {p.authMethod}
                      </div>
                      <p className="text-slate-600 dark:text-zinc-400">{p.limitationNote}</p>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-3">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-zinc-100">
                Developer API Providers
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                API keys are encrypted server-side with AES-256-GCM and never stored in Firestore or browser storage.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                {apiProviders.slice(0, 6).map((p) => (
                  <div
                    key={p.id}
                    className="p-3 rounded-lg border border-slate-200 dark:border-zinc-800 space-y-1"
                  >
                    <div className="font-semibold text-slate-900 dark:text-zinc-100">
                      {p.displayName}
                    </div>
                    <div className="text-slate-500 dark:text-zinc-400">
                      {p.exposesHistoricalUsage ? 'Official Usage API Supported' : 'Live Validation + Universal Proxy'}
                    </div>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  completeOnboarding();
                  onOpenAddCredential();
                }}
                className="px-4 py-2 rounded-lg text-xs font-medium bg-violet-600 text-white hover:bg-violet-500"
              >
                Add an API Key Now
              </button>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-3">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-zinc-100">
                Configure Background Synchronization
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Server-side scheduled sync runs independently even when your browser tab is closed.
              </p>
              <select
                value={syncFreq}
                onChange={(e) => setSyncFreq(e.target.value as SyncFrequency)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-sm text-slate-900 dark:text-zinc-100"
              >
                <option value="15m">Every 15 minutes</option>
                <option value="30m">Every 30 minutes</option>
                <option value="1h">Every hour (Recommended)</option>
                <option value="6h">Every 6 hours</option>
                <option value="daily">Daily</option>
                <option value="manual">Manual synchronization only</option>
              </select>
            </div>
          )}

          {step === 6 && (
            <div className="space-y-4">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-zinc-100">
                Set Currency & Monthly Budget
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">
                    Currency
                  </label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-sm"
                  >
                    {SUPPORTED_CURRENCIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">
                    Monthly API Budget
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={monthlyApiBudget}
                    onChange={(e) => setMonthlyApiBudget(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">
                    Monthly Subscriptions
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={monthlySubBudget}
                    onChange={(e) => setMonthlySubBudget(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-sm font-mono"
                  />
                </div>
              </div>
            </div>
          )}

          {step === 7 && (
            <div className="space-y-3">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-zinc-100">
                Ready to Open Dashboard
              </h2>
              <p className="text-sm text-slate-600 dark:text-zinc-400">
                {selectedSubs.length} subscription(s) selected · Sync frequency: {syncFreq} · Monthly combined budget: {monthlyApiBudget + monthlySubBudget} {currency}.
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between px-6 py-4 border-t border-slate-200 dark:border-zinc-800">
          <button
            type="button"
            disabled={step === 1}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            className="px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-300 disabled:opacity-40"
          >
            Back
          </button>
          {step < 7 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(7, s + 1))}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-violet-600 text-white hover:bg-violet-500"
            >
              <span>Continue</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={handleFinish}
              className="px-5 py-2 rounded-lg text-xs font-medium bg-violet-600 text-white hover:bg-violet-500 disabled:opacity-50"
            >
              {saving ? 'Saving Workspace...' : 'Open Dashboard'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
