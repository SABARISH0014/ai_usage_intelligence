import type {
  ApiAccountRecord,
  ApiUsageRecord,
  BudgetConfigRecord,
  CostRecord,
  DateRangePreset,
  NotificationRecord,
  ProviderConnection,
  SubscriptionRecord,
} from '../shared/types';
import { getProviderDisplay } from '../shared/providerRegistry';
import { convertCurrency } from './formatters';

export interface DateBounds {
  startMs: number;
  endMs: number;
}

export function getDateRangeBounds(
  preset: DateRangePreset,
  customStart?: string,
  customEnd?: string
): DateBounds {
  const now = new Date();
  const endMs = now.getTime();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

  switch (preset) {
    case 'today':
      return { startMs: startOfToday, endMs };
    case '7d':
      return { startMs: endMs - 7 * 86400_000, endMs };
    case '30d':
      return { startMs: endMs - 30 * 86400_000, endMs };
    case '90d':
      return { startMs: endMs - 90 * 86400_000, endMs };
    case 'this_month':
      return { startMs: new Date(now.getFullYear(), now.getMonth(), 1).getTime(), endMs };
    case 'prev_month': {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
      const end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999).getTime();
      return { startMs: start, endMs: end };
    }
    case 'custom': {
      const s = customStart ? new Date(customStart).getTime() : endMs - 30 * 86400_000;
      const e = customEnd ? new Date(customEnd).getTime() + 86399_000 : endMs;
      return {
        startMs: Number.isNaN(s) ? endMs - 30 * 86400_000 : s,
        endMs: Number.isNaN(e) ? endMs : e,
      };
    }
  }
}

export function isIsoWithinBounds(iso: string | undefined, bounds: DateBounds): boolean {
  if (!iso) return false;
  const ms = new Date(iso).getTime();
  if (Number.isNaN(ms)) return false;
  return ms >= bounds.startMs && ms <= bounds.endMs;
}

export function computeMonthlySubscriptionEquivalent(sub: SubscriptionRecord, targetCurrency: string): number {
  const base = convertCurrency(sub.price, sub.currency, targetCurrency);
  if (sub.billingCycle === 'yearly') return base / 12;
  if (sub.billingCycle === 'weekly') return base * 4.33;
  return base;
}

export function computeDashboardSummary(params: {
  connections: ProviderConnection[];
  subscriptions: SubscriptionRecord[];
  apiAccounts: ApiAccountRecord[];
  apiUsage: ApiUsageRecord[];
  costRecords: CostRecord[];
  bounds: DateBounds;
  currency: string;
}) {
  const { connections, subscriptions, apiAccounts, apiUsage, costRecords, bounds, currency } = params;

  const filteredUsage = apiUsage.filter((u) => isIsoWithinBounds(u.dateIso, bounds));
  const filteredCosts = costRecords.filter((c) => isIsoWithinBounds(c.dateIso, bounds));

  const connectedProviders = connections.filter(
    (c) => c.status === 'connected' || c.status === 'unsupported_usage_endpoint'
  ).length;
  const activeSubscriptions = subscriptions.filter((s) => s.status === 'active' || s.status === 'stale').length;
  const totalApiProviders = new Set(apiAccounts.map((a) => a.providerId)).size;

  const totalInputTokens = filteredUsage.reduce((s, r) => s + r.inputTokens, 0);
  const totalOutputTokens = filteredUsage.reduce((s, r) => s + r.outputTokens, 0);
  const totalCachedTokens = filteredUsage.reduce((s, r) => s + (r.cachedTokens ?? 0), 0);
  const totalReasoningTokens = filteredUsage.reduce((s, r) => s + (r.reasoningTokens ?? 0), 0);
  const totalTokensConsumed = filteredUsage.reduce((s, r) => s + r.totalTokens, 0);
  const totalApiRequests = filteredUsage.reduce((s, r) => s + r.requests, 0);
  const totalFailedRequests = filteredUsage.reduce((s, r) => s + (r.failedRequests ?? 0), 0);

  const latencyRecords = filteredUsage.filter((r) => typeof r.avgLatencyMs === 'number' && r.avgLatencyMs > 0);
  const avgLatencyMs = latencyRecords.length
    ? Math.round(latencyRecords.reduce((s, r) => s + (r.avgLatencyMs ?? 0), 0) / latencyRecords.length)
    : null;

  // API expenditure in selected window (prefer actual CostRecords, fallback to usage costUsd)
  const apiCostRows = filteredCosts.filter((c) => c.category === 'api');
  const apiCostFromCostRecords = apiCostRows.reduce(
    (s, c) => s + convertCurrency(c.amount, c.currency, currency),
    0
  );
  const apiCostFromUsage = filteredUsage.reduce(
    (s, u) => s + convertCurrency(u.costUsd, 'USD', currency),
    0
  );
  const apiExpenditure = apiCostFromCostRecords > 0 ? apiCostFromCostRecords : apiCostFromUsage;

  // Current calendar month API spend
  const now = new Date();
  const thisMonthBounds = {
    startMs: new Date(now.getFullYear(), now.getMonth(), 1).getTime(),
    endMs: now.getTime(),
  };
  const monthApiCosts = costRecords.filter(
    (c) => c.category === 'api' && isIsoWithinBounds(c.dateIso, thisMonthBounds)
  );
  const monthlyApiExpenditure =
    monthApiCosts.length > 0
      ? monthApiCosts.reduce((s, c) => s + convertCurrency(c.amount, c.currency, currency), 0)
      : apiUsage
          .filter((u) => isIsoWithinBounds(u.dateIso, thisMonthBounds))
          .reduce((s, u) => s + convertCurrency(u.costUsd, 'USD', currency), 0);

  // Today's API spend
  const todayBounds = {
    startMs: new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(),
    endMs: now.getTime(),
  };
  const todayApiCosts = costRecords.filter(
    (c) => c.category === 'api' && isIsoWithinBounds(c.dateIso, todayBounds)
  );
  const dailyApiExpenditure =
    todayApiCosts.length > 0
      ? todayApiCosts.reduce((s, c) => s + convertCurrency(c.amount, c.currency, currency), 0)
      : apiUsage
          .filter((u) => isIsoWithinBounds(u.dateIso, todayBounds))
          .reduce((s, u) => s + convertCurrency(u.costUsd, 'USD', currency), 0);

  const monthlySubscriptionExpenditure = subscriptions
    .filter((s) => s.status === 'active' || s.status === 'stale')
    .reduce((s, sub) => s + computeMonthlySubscriptionEquivalent(sub, currency), 0);

  const combinedMonthlyExpenditure = monthlyApiExpenditure + monthlySubscriptionExpenditure;

  return {
    connectedProviders,
    activeSubscriptions,
    totalApiProviders,
    totalInputTokens,
    totalOutputTokens,
    totalCachedTokens,
    totalReasoningTokens,
    totalTokensConsumed,
    totalApiRequests,
    totalFailedRequests,
    avgLatencyMs,
    apiExpenditure,
    dailyApiExpenditure,
    monthlyApiExpenditure,
    monthlySubscriptionExpenditure,
    combinedMonthlyExpenditure,
    filteredUsage,
    filteredCosts,
  };
}

export interface PredictionInsight {
  id: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  detail: string;
  metricValue?: string;
}

export function computePredictions(params: {
  apiUsage: ApiUsageRecord[];
  costRecords: CostRecord[];
  subscriptions: SubscriptionRecord[];
  budget: BudgetConfigRecord;
  currency: string;
}) {
  const { apiUsage, costRecords, subscriptions, budget, currency } = params;
  const now = new Date();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const dayOfMonth = Math.max(1, now.getDate());
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

  const monthUsage = apiUsage.filter((u) => new Date(u.dateIso).getTime() >= monthStart);
  const monthTokens = monthUsage.reduce((s, u) => s + u.totalTokens, 0);

  const monthCostRows = costRecords.filter(
    (c) => c.category === 'api' && new Date(c.dateIso).getTime() >= monthStart
  );
  const monthApiSpend =
    monthCostRows.length > 0
      ? monthCostRows.reduce((s, c) => s + convertCurrency(c.amount, c.currency, currency), 0)
      : monthUsage.reduce((s, u) => s + convertCurrency(u.costUsd, 'USD', currency), 0);

  const activeDaysSet = new Set(monthUsage.map((u) => u.dateIso.slice(0, 10)));
  const observedDays = Math.max(1, activeDaysSet.size);
  const avgDailyTokens = monthTokens / observedDays;
  const avgDailySpend = monthApiSpend / Math.max(1, dayOfMonth);

  const projectedMonthlyApiTokens = Math.round((monthTokens / dayOfMonth) * daysInMonth);
  const projectedMonthlyApiSpend = avgDailySpend * daysInMonth;
  const monthlySubSpend = subscriptions
    .filter((s) => s.status === 'active' || s.status === 'stale')
    .reduce((s, sub) => s + computeMonthlySubscriptionEquivalent(sub, currency), 0);
  const projectedCombinedMonthlySpend = projectedMonthlyApiSpend + monthlySubSpend;

  // Provider & model concentration
  const spendByProvider = new Map<string, number>();
  const spendByModel = new Map<string, number>();
  const tokensByProvider = new Map<string, number>();

  for (const u of apiUsage) {
    tokensByProvider.set(u.providerId, (tokensByProvider.get(u.providerId) ?? 0) + u.totalTokens);
    const c = convertCurrency(u.costUsd, 'USD', currency);
    if (c > 0) {
      spendByProvider.set(u.providerId, (spendByProvider.get(u.providerId) ?? 0) + c);
      spendByModel.set(u.model, (spendByModel.get(u.model) ?? 0) + c);
    }
  }
  for (const c of costRecords.filter((r) => r.category === 'api')) {
    const val = convertCurrency(c.amount, c.currency, currency);
    spendByProvider.set(c.providerId, (spendByProvider.get(c.providerId) ?? 0) + val);
    if (c.model) spendByModel.set(c.model, (spendByModel.get(c.model) ?? 0) + val);
  }

  const topProvider = [...tokensByProvider.entries()].sort((a, b) => b[1] - a[1])[0];
  const topCostProvider = [...spendByProvider.entries()].sort((a, b) => b[1] - a[1])[0];
  const topModel = [...spendByModel.entries()].sort((a, b) => b[1] - a[1])[0];

  // Anomaly detection: latest day vs 7-day average
  const dailyTotals = new Map<string, number>();
  for (const u of apiUsage) {
    const day = u.dateIso.slice(0, 10);
    dailyTotals.set(day, (dailyTotals.get(day) ?? 0) + u.totalTokens);
  }
  const sortedDays = [...dailyTotals.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  let spikeDetected: { day: string; ratio: number } | null = null;
  if (sortedDays.length >= 4) {
    const latest = sortedDays[sortedDays.length - 1];
    const prior = sortedDays.slice(-8, -1);
    const priorAvg = prior.reduce((s, d) => s + d[1], 0) / prior.length;
    if (priorAvg > 0 && latest[1] > priorAvg * 1.75) {
      spikeDetected = { day: latest[0], ratio: Number((latest[1] / priorAvg).toFixed(1)) };
    }
  }

  const insights: PredictionInsight[] = [];
  const apiBudgetConverted = convertCurrency(budget.monthlyApiBudget, budget.currency, currency);
  if (apiBudgetConverted > 0 && projectedMonthlyApiSpend > apiBudgetConverted) {
    insights.push({
      id: 'pred-budget',
      severity: 'warning',
      title: 'Projected to exceed monthly API budget (Estimate)',
      detail: `At your current daily burn rate, estimated API spend could reach ${projectedMonthlyApiSpend.toFixed(2)} ${currency} vs your ${apiBudgetConverted.toFixed(2)} ${currency} API budget.`,
    });
  }

  for (const sub of subscriptions) {
    if (sub.status === 'active' && sub.usageQuota && sub.consumedQuota !== undefined) {
      const pct = (sub.consumedQuota / sub.usageQuota) * 100;
      if (pct >= 75) {
        insights.push({
          id: `pred-sub-${sub.id}`,
          severity: pct >= 95 ? 'critical' : 'warning',
          title: `${sub.subscriptionName} quota may exhaust before reset (Estimate)`,
          detail: `${sub.consumedQuota} of ${sub.usageQuota} ${sub.measurementType} consumed (${pct.toFixed(0)}%).`,
        });
      }
    }
  }

  if (spikeDetected) {
    insights.push({
      id: 'pred-spike',
      severity: 'warning',
      title: 'Unusual token consumption spike detected (Estimate)',
      detail: `Token usage on ${spikeDetected.day} was ${spikeDetected.ratio}x higher than your trailing 7-day average.`,
    });
  }

  if (topCostProvider) {
    const totalAllCost = [...spendByProvider.values()].reduce((s, v) => s + v, 0);
    if (totalAllCost > 0) {
      const share = (topCostProvider[1] / totalAllCost) * 100;
      if (share >= 50) {
        insights.push({
          id: 'pred-concentration',
          severity: 'info',
          title: `${getProviderDisplay(topCostProvider[0]).displayName} drives ${share.toFixed(0)}% of API spend`,
          detail: 'This provider accounts for the majority of your recorded developer API expenditure.',
        });
      }
    }
  }

  return {
    avgDailyTokens: Math.round(avgDailyTokens),
    avgDailySpend,
    projectedMonthlyApiTokens,
    projectedMonthlyApiSpend,
    projectedCombinedMonthlySpend,
    topProviderId: topProvider?.[0] ?? null,
    topCostModel: topCostProvider?.[0] ?? null,
    mostExpensiveModel: topModel?.[0] ?? null,
    insights,
  };
}

export function deriveAutomatedAlerts(params: {
  subscriptions: SubscriptionRecord[];
  monthlyApiSpend: number;
  combinedMonthlySpend: number;
  budget: BudgetConfigRecord;
  currency: string;
  quotaThresholdPct: number;
  renewalReminderDays: number;
}): Omit<NotificationRecord, 'id' | 'ownerId'>[] {
  const {
    subscriptions,
    monthlyApiSpend,
    combinedMonthlySpend,
    budget,
    currency,
    quotaThresholdPct,
    renewalReminderDays,
  } = params;
  const alerts: Omit<NotificationRecord, 'id' | 'ownerId'>[] = [];
  const nowIso = new Date().toISOString();

  const budgetConverted = convertCurrency(budget.combinedMonthlyBudget, budget.currency, currency);
  if (budgetConverted > 0) {
    const pct = (combinedMonthlySpend / budgetConverted) * 100;
    const checks: Array<{ threshold: number; enabled: boolean; severity: 'warning' | 'critical' }> = [
      { threshold: 100, enabled: budget.alertAt100, severity: 'critical' },
      { threshold: 90, enabled: budget.alertAt90, severity: 'critical' },
      { threshold: 80, enabled: budget.alertAt80, severity: 'warning' },
      { threshold: 70, enabled: budget.alertAt70, severity: 'warning' },
    ];
    for (const chk of checks) {
      if (chk.enabled && pct >= chk.threshold) {
        alerts.push({
          type: 'budget_alert',
          severity: chk.severity,
          title: `Combined AI spend reached ${pct.toFixed(0)}% of monthly budget`,
          message: `Threshold alert (${chk.threshold}%): Current combined spend is ${combinedMonthlySpend.toFixed(2)} ${currency} of ${budgetConverted.toFixed(2)} ${currency} (API spend: ${monthlyApiSpend.toFixed(2)} ${currency}).`,
          read: false,
          timestampIso: nowIso,
        });
        break;
      }
    }
  }

  for (const sub of subscriptions) {
    if (sub.status !== 'active') continue;
    if (sub.usageQuota && sub.consumedQuota !== undefined && sub.usageQuota > 0) {
      const pct = (sub.consumedQuota / sub.usageQuota) * 100;
      if (pct >= 100) {
        alerts.push({
          type: 'quota_exhausted',
          severity: 'critical',
          title: `${sub.subscriptionName} quota exhausted`,
          message: `100% of configured ${sub.measurementType} quota (${sub.consumedQuota}/${sub.usageQuota}) consumed.`,
          providerId: sub.providerId,
          read: false,
          timestampIso: nowIso,
        });
      } else if (pct >= quotaThresholdPct) {
        alerts.push({
          type: 'quota_threshold',
          severity: 'warning',
          title: `${sub.subscriptionName} quota at ${pct.toFixed(0)}%`,
          message: `${sub.consumedQuota} of ${sub.usageQuota} ${sub.measurementType} used.`,
          providerId: sub.providerId,
          read: false,
          timestampIso: nowIso,
        });
      }
    }
    if (sub.renewalDate) {
      const daysUntil = (new Date(sub.renewalDate).getTime() - Date.now()) / 86400_000;
      if (daysUntil >= 0 && daysUntil <= renewalReminderDays) {
        alerts.push({
          type: 'renewal_upcoming',
          severity: 'info',
          title: `${sub.subscriptionName} renews in ${Math.ceil(daysUntil)} day(s)`,
          message: `Scheduled renewal on ${sub.renewalDate} (${sub.price} ${sub.currency}).`,
          providerId: sub.providerId,
          read: false,
          timestampIso: nowIso,
        });
      }
    }
  }

  return alerts;
}
