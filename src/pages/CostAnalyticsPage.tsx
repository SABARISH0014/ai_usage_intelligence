import React, { useMemo, useState } from 'react';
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
import { PROVIDER_REGISTRY, getProviderDisplay } from '../shared/providerRegistry';
import { convertCurrency, formatMoney } from '../lib/formatters';

export function CostAnalyticsPage() {
  const {
    summary,
    subscriptions,
    costRecords,
    pricingConfigs,
    budget,
    settings,
    addManualCostRecord,
    upsertPricingConfig,
    demoMode,
  } = useAppData();

  const cur = settings.currency;

  // Manual payment form
  const [payProvider, setPayProvider] = useState('openai_api');
  const [payCategory, setPayCategory] = useState<'api' | 'subscription'>('api');
  const [payAmount, setPayAmount] = useState('15.00');
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [payMsg, setPayMsg] = useState<string | null>(null);

  // Custom pricing editor
  const [priceProvider, setPriceProvider] = useState('openai_api');
  const [priceModel, setPriceModel] = useState('gpt-4o');
  const [inputPerM, setInputPerM] = useState('2.5');
  const [outputPerM, setOutputPerM] = useState('10.0');
  const [priceMsg, setPriceMsg] = useState<string | null>(null);

  const yearlySubscriptions = subscriptions
    .filter((s) => s.status === 'active' || s.status === 'stale')
    .reduce((sum, s) => {
      const val = convertCurrency(s.price, s.currency, cur);
      if (s.billingCycle === 'monthly') return sum + val * 12;
      if (s.billingCycle === 'weekly') return sum + val * 52;
      return sum + val;
    }, 0);

  const spendByDay = useMemo(() => {
    const map = new Map<string, { day: string; apiUsd: number }>();
    for (const u of summary.filteredUsage) {
      const day = u.dateIso.slice(0, 10);
      const prev = map.get(day) ?? { day, apiUsd: 0 };
      prev.apiUsd += convertCurrency(u.costUsd, 'USD', cur);
      map.set(day, prev);
    }
    return [...map.values()].sort((a, b) => a.day.localeCompare(b.day));
  }, [summary.filteredUsage, cur]);

  const costProvenanceBreakdown = useMemo(() => {
    let actualBilled = 0;
    let estimated = 0;
    let manual = 0;
    for (const c of summary.filteredCosts) {
      const val = convertCurrency(c.amount, c.currency, cur);
      if (c.costType === 'actual_billed') actualBilled += val;
      else if (c.costType === 'estimated_token_cost') estimated += val;
      else manual += val;
    }
    return { actualBilled, estimated, manual };
  }, [summary.filteredCosts, cur]);

  const combinedBudget = convertCurrency(budget.combinedMonthlyBudget, budget.currency, cur);
  const budgetPct =
    combinedBudget > 0 ? Math.min(100, (summary.combinedMonthlyExpenditure / combinedBudget) * 100) : 0;

  const handleAddPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setPayMsg(null);
    await addManualCostRecord({
      providerId: payProvider,
      category: payCategory,
      amount: Number(payAmount) || 0,
      currency: cur,
      dateIso: `${payDate}T12:00:00.000Z`,
      costType: 'manual_payment',
      verificationStatus: 'manually_entered',
    });
    setPayMsg('Manual payment recorded.');
  };

  const handleSavePricing = async (e: React.FormEvent) => {
    e.preventDefault();
    setPriceMsg(null);
    await upsertPricingConfig({
      providerId: priceProvider,
      model: priceModel,
      inputPricePerMillion: Number(inputPerM) || 0,
      outputPricePerMillion: Number(outputPerM) || 0,
      currency: 'USD',
    });
    setPriceMsg('Custom model pricing saved.');
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-zinc-100">
          Cost Analytics & Budget Governance
        </h2>
        <p className="text-xs text-slate-500 dark:text-zinc-400">
          Distinguishes actual billed API costs, estimated proxy token costs, and manual subscription/invoice payments in {cur}.
        </p>
      </div>

      {/* Cost KPIs */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-4">
          <div className="text-[11px] text-slate-500 dark:text-zinc-400">Monthly Subscriptions</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums">
            {formatMoney(summary.monthlySubscriptionExpenditure, cur, cur)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-zinc-500">
            Yearly: {formatMoney(yearlySubscriptions, cur, cur)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-4">
          <div className="text-[11px] text-slate-500 dark:text-zinc-400">Monthly API Spend</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums">
            {formatMoney(summary.monthlyApiExpenditure, cur, cur)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-zinc-500">
            Today: {formatMoney(summary.dailyApiExpenditure, cur, cur)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-4">
          <div className="text-[11px] text-slate-500 dark:text-zinc-400">Combined Monthly</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-violet-600 dark:text-violet-400">
            {formatMoney(summary.combinedMonthlyExpenditure, cur, cur)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-zinc-500">
            {budgetPct.toFixed(1)}% of monthly budget
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-4">
          <div className="text-[11px] text-slate-500 dark:text-zinc-400">Actual Billed (Window)</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatMoney(costProvenanceBreakdown.actualBilled, cur, cur)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-zinc-500">
            From official provider billing
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-4">
          <div className="text-[11px] text-slate-500 dark:text-zinc-400">Estimated & Manual</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums">
            {formatMoney(
              costProvenanceBreakdown.estimated + costProvenanceBreakdown.manual,
              cur,
              cur
            )}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-zinc-500">
            Proxy estimates + logged payments
          </div>
        </div>
      </section>

      {/* Spend Trend Chart */}
      <section className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
            Daily API Expenditure Trend ({cur})
          </h3>
          <span className="text-xs text-slate-500 dark:text-zinc-400">
            Total recorded cost rows: {costRecords.length}
          </span>
        </div>
        {spendByDay.length === 0 ? (
          <div className="h-64 flex items-center justify-center text-xs text-slate-500">
            No API cost records in the selected window.
          </div>
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={spendByDay}>
                <defs>
                  <linearGradient id="costGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#06b6d4" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#18181b',
                    borderColor: '#27272a',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#f4f4f5',
                  }}
                  formatter={(v: unknown) => formatMoney(Number(v ?? 0), cur, cur, 4)}
                />
                <Area
                  type="monotone"
                  dataKey="apiUsd"
                  name={`Daily API Spend (${cur})`}
                  stroke="#06b6d4"
                  strokeWidth={2}
                  fill="url(#costGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Manual Payment Entry & Pricing Config */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <form
          onSubmit={handleAddPayment}
          className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-5 space-y-4"
        >
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
              Log Manual Invoice or Top-Up Payment
            </h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Record API credit top-ups or offline invoices when a provider lacks a billing API.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">Provider</label>
              <select
                value={payProvider}
                onChange={(e) => setPayProvider(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs"
              >
                {PROVIDER_REGISTRY.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.displayName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">Category</label>
              <select
                value={payCategory}
                onChange={(e) => setPayCategory(e.target.value as 'api' | 'subscription')}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs"
              >
                <option value="api">Developer API</option>
                <option value="subscription">Consumer Subscription</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">
                Amount ({cur})
              </label>
              <input
                type="number"
                step="0.01"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">Date</label>
              <input
                type="date"
                value={payDate}
                onChange={(e) => setPayDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs"
              />
            </div>
          </div>

          {payMsg && <div className="text-xs text-emerald-500">{payMsg}</div>}

          <button
            type="submit"
            disabled={demoMode}
            className="px-4 py-2 rounded-lg text-xs font-medium bg-violet-600 text-white hover:bg-violet-500 disabled:opacity-50"
          >
            Record Payment
          </button>
        </form>

        <form
          onSubmit={handleSavePricing}
          className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-5 space-y-4"
        >
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
              Token Cost Estimation Pricing Table
            </h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Override USD per 1M token rates used for Universal Proxy cost estimation.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">Provider</label>
              <select
                value={priceProvider}
                onChange={(e) => setPriceProvider(e.target.value)}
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
              <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">Model ID</label>
              <input
                type="text"
                value={priceModel}
                onChange={(e) => setPriceModel(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">
                Input $/1M Tokens
              </label>
              <input
                type="number"
                step="0.001"
                value={inputPerM}
                onChange={(e) => setInputPerM(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">
                Output $/1M Tokens
              </label>
              <input
                type="number"
                step="0.001"
                value={outputPerM}
                onChange={(e) => setOutputPerM(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs font-mono"
              />
            </div>
          </div>

          {priceMsg && <div className="text-xs text-emerald-500">{priceMsg}</div>}

          <div className="flex items-center justify-between">
            <span className="text-[11px] text-slate-500 dark:text-zinc-400">
              {pricingConfigs.length} custom override(s) saved
            </span>
            <button
              type="submit"
              disabled={demoMode}
              className="px-4 py-2 rounded-lg text-xs font-medium bg-slate-900 dark:bg-zinc-800 text-white hover:bg-slate-800 dark:hover:bg-zinc-700 disabled:opacity-50"
            >
              Save Pricing Override
            </button>
          </div>
        </form>
      </section>

      {pricingConfigs.length > 0 && (
        <section className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 dark:border-zinc-800/80 text-xs font-semibold">
            Active Custom Model Pricing Overrides
          </div>
          <div className="divide-y divide-slate-100 dark:divide-zinc-800/70">
            {pricingConfigs.map((cfg) => (
              <div key={cfg.id} className="px-5 py-2.5 flex items-center justify-between text-xs">
                <span>
                  {getProviderDisplay(cfg.providerId).shortName} ·{' '}
                  <span className="font-mono">{cfg.model}</span>
                </span>
                <span className="font-mono text-slate-600 dark:text-zinc-300">
                  In ${cfg.inputPricePerMillion}/M · Out ${cfg.outputPricePerMillion}/M
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
