import type {
  ApiAccountRecord,
  ApiRequestLogRecord,
  ApiUsageRecord,
  BudgetConfigRecord,
  CostRecord,
  NotificationRecord,
  ProviderConnection,
  SubscriptionRecord,
  SyncHistoryRecord,
  SyncJobRecord,
} from './types';

function daysAgoIso(days: number, hour = 14): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  d.setUTCHours(hour, 15, 0, 0);
  return d.toISOString();
}

function daysFromNowIso(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString();
}

function hoursFromNowIso(hours: number): string {
  const d = new Date();
  d.setTime(d.getTime() + hours * 3600 * 1000);
  return d.toISOString();
}

export function buildDemoDataset(ownerId: string) {
  const nowIso = new Date().toISOString();

  const connections: ProviderConnection[] = [
    {
      id: 'demo-conn-chatgpt',
      ownerId,
      providerId: 'chatgpt',
      category: 'subscription',
      status: 'unsupported_usage_endpoint',
      authMethod: 'Manual Quota Tracking',
      health: 'healthy',
      lastSyncAt: nowIso,
      isDemo: true,
    },
    {
      id: 'demo-conn-claude',
      ownerId,
      providerId: 'claude',
      category: 'subscription',
      status: 'unsupported_usage_endpoint',
      authMethod: 'Manual Quota Tracking',
      health: 'healthy',
      lastSyncAt: nowIso,
      isDemo: true,
    },
    {
      id: 'demo-conn-google-ai',
      ownerId,
      providerId: 'google_ai',
      category: 'subscription',
      status: 'unsupported_usage_endpoint',
      authMethod: 'Manual Quota Tracking',
      health: 'healthy',
      lastSyncAt: nowIso,
      isDemo: true,
    },
    {
      id: 'demo-conn-openai-api',
      ownerId,
      providerId: 'openai_api',
      category: 'api',
      status: 'connected',
      authMethod: 'Organization Admin Key',
      health: 'healthy',
      lastSyncAt: daysAgoIso(0, 12),
      isDemo: true,
    },
    {
      id: 'demo-conn-anthropic-api',
      ownerId,
      providerId: 'anthropic_api',
      category: 'api',
      status: 'connected',
      authMethod: 'Anthropic Admin Key',
      health: 'healthy',
      lastSyncAt: daysAgoIso(0, 12),
      isDemo: true,
    },
    {
      id: 'demo-conn-gemini-api',
      ownerId,
      providerId: 'gemini_api',
      category: 'api',
      status: 'connected',
      authMethod: 'Gemini API Key + Universal Proxy',
      health: 'healthy',
      lastSyncAt: daysAgoIso(0, 12),
      isDemo: true,
    },
  ];

  const subscriptions: SubscriptionRecord[] = [
    {
      id: 'demo-sub-chatgpt-plus',
      ownerId,
      providerId: 'chatgpt',
      subscriptionName: 'ChatGPT Plus (Personal)',
      plan: 'Plus',
      price: 20,
      currency: 'USD',
      billingCycle: 'monthly',
      startDate: daysAgoIso(18).slice(0, 10),
      renewalDate: daysFromNowIso(12).slice(0, 10),
      measurementType: 'messages',
      usageQuota: 80,
      consumedQuota: 54,
      quotaSupported: false,
      usageRestrictions: '80 flagship messages per rolling 3-hour window',
      resetSchedule: 'rolling_3h',
      nextResetAt: hoursFromNowIso(1.5),
      resetSource: 'manual',
      status: 'active',
      dataSource: 'DEMO DATA (Manual Quota)',
      verificationStatus: 'manually_entered',
      lastUpdatedIso: nowIso,
      isDemo: true,
    },
    {
      id: 'demo-sub-claude-pro',
      ownerId,
      providerId: 'claude',
      subscriptionName: 'Claude Pro',
      plan: 'Pro',
      price: 20,
      currency: 'USD',
      billingCycle: 'monthly',
      startDate: daysAgoIso(22).slice(0, 10),
      renewalDate: daysFromNowIso(8).slice(0, 10),
      measurementType: 'messages',
      usageQuota: 45,
      consumedQuota: 38,
      quotaSupported: false,
      usageRestrictions: 'Dynamic 5-hour rolling context-weighted limit',
      resetSchedule: 'rolling_5h',
      nextResetAt: hoursFromNowIso(2.2),
      resetSource: 'manual',
      status: 'active',
      dataSource: 'DEMO DATA (Manual Quota)',
      verificationStatus: 'manually_entered',
      lastUpdatedIso: nowIso,
      isDemo: true,
    },
    {
      id: 'demo-sub-gemini-pro',
      ownerId,
      providerId: 'google_ai',
      subscriptionName: 'Google AI Pro',
      plan: 'AI Pro',
      price: 19.99,
      currency: 'USD',
      billingCycle: 'monthly',
      startDate: daysAgoIso(10).slice(0, 10),
      renewalDate: daysFromNowIso(20).slice(0, 10),
      measurementType: 'credits',
      usageQuota: 1000,
      consumedQuota: 420,
      quotaSupported: false,
      usageRestrictions: '1,000 monthly AI credits across Gemini & Flow',
      resetSchedule: 'monthly',
      nextResetAt: daysFromNowIso(20),
      resetSource: 'manual',
      status: 'active',
      dataSource: 'DEMO DATA (Manual Quota)',
      verificationStatus: 'manually_entered',
      lastUpdatedIso: nowIso,
      isDemo: true,
    },
  ];

  const apiAccounts: ApiAccountRecord[] = [
    {
      id: 'demo-acc-openai',
      ownerId,
      providerId: 'openai_api',
      accountName: 'Personal OpenAI Org',
      credentialId: 'demo-cred-openai',
      maskedKey: 'sk-admin-...demo1',
      keyType: 'admin',
      orgOrProjectId: 'org-demo-personal',
      credentialStatus: 'valid',
      syncFrequency: '1h',
      lastValidatedIso: nowIso,
      lastSyncIso: daysAgoIso(0, 12),
      lastSyncStatus: 'success',
      isDemo: true,
    },
    {
      id: 'demo-acc-anthropic',
      ownerId,
      providerId: 'anthropic_api',
      accountName: 'Claude Console Workspace',
      credentialId: 'demo-cred-anthropic',
      maskedKey: 'sk-ant-admin-...demo2',
      keyType: 'admin',
      orgOrProjectId: 'wrkspc-demo',
      credentialStatus: 'valid',
      syncFrequency: '1h',
      lastValidatedIso: nowIso,
      lastSyncIso: daysAgoIso(0, 12),
      lastSyncStatus: 'success',
      isDemo: true,
    },
    {
      id: 'demo-acc-gemini',
      ownerId,
      providerId: 'gemini_api',
      accountName: 'AI Studio Dev Key',
      credentialId: 'demo-cred-gemini',
      maskedKey: 'AIza...demo3',
      keyType: 'standard',
      orgOrProjectId: 'personal-ai-lab',
      credentialStatus: 'valid',
      syncFrequency: '6h',
      lastValidatedIso: nowIso,
      lastSyncIso: daysAgoIso(0, 12),
      lastSyncStatus: 'partial',
      isDemo: true,
    },
  ];

  const apiUsage: ApiUsageRecord[] = [];
  const costRecords: CostRecord[] = [];

  for (let d = 29; d >= 0; d--) {
    const dateIso = daysAgoIso(d, 10);
    const dayStr = dateIso.slice(0, 10);
    const wave = ((29 - d) % 7) + 1;

    // OpenAI daily record
    const oaIn = 42000 + wave * 11500;
    const oaOut = 14500 + wave * 4200;
    const oaCached = 12000 + wave * 2000;
    const oaCost = Number(((oaIn * 2.5 + oaOut * 10 + oaCached * 1.25) / 1_000_000).toFixed(4));
    apiUsage.push({
      id: `demo-usage-oa-${d}`,
      ownerId,
      accountId: 'demo-acc-openai',
      providerId: 'openai_api',
      model: d % 3 === 0 ? 'o3-mini' : 'gpt-4o',
      sourceRecordId: `demo-oa-${dayStr}`,
      reportingPeriod: dayStr,
      dateIso,
      requests: 38 + wave * 9,
      failedRequests: d % 9 === 0 ? 1 : 0,
      inputTokens: oaIn,
      outputTokens: oaOut,
      cachedTokens: oaCached,
      reasoningTokens: d % 3 === 0 ? 6400 + wave * 900 : 0,
      totalTokens: oaIn + oaOut,
      avgLatencyMs: 920 + wave * 45,
      costUsd: oaCost,
      costType: 'actual_billed',
      dataSource: 'DEMO DATA (OpenAI Org Usage API)',
      verificationStatus: 'official_provider_data',
      retrievedAtIso: nowIso,
      isDemo: true,
    });
    costRecords.push({
      id: `demo-cost-oa-${d}`,
      ownerId,
      providerId: 'openai_api',
      category: 'api',
      model: d % 3 === 0 ? 'o3-mini' : 'gpt-4o',
      amount: oaCost,
      currency: 'USD',
      dateIso,
      costType: 'actual_billed',
      sourceRecordId: `demo-oa-${dayStr}`,
      verificationStatus: 'official_provider_data',
      isDemo: true,
    });

    // Anthropic daily record
    const anIn = 35000 + wave * 9400;
    const anOut = 11200 + wave * 3600;
    const anCached = 18000 + wave * 3100;
    const anCost = Number(((anIn * 3.0 + anOut * 15.0 + anCached * 0.3) / 1_000_000).toFixed(4));
    apiUsage.push({
      id: `demo-usage-an-${d}`,
      ownerId,
      accountId: 'demo-acc-anthropic',
      providerId: 'anthropic_api',
      model: 'claude-sonnet-4-5',
      sourceRecordId: `demo-an-${dayStr}`,
      reportingPeriod: dayStr,
      dateIso,
      requests: 29 + wave * 6,
      failedRequests: 0,
      inputTokens: anIn,
      outputTokens: anOut,
      cachedTokens: anCached,
      totalTokens: anIn + anOut,
      avgLatencyMs: 1140 + wave * 38,
      costUsd: anCost,
      costType: 'actual_billed',
      dataSource: 'DEMO DATA (Anthropic Usage API)',
      verificationStatus: 'official_provider_data',
      retrievedAtIso: nowIso,
      isDemo: true,
    });
    costRecords.push({
      id: `demo-cost-an-${d}`,
      ownerId,
      providerId: 'anthropic_api',
      category: 'api',
      model: 'claude-sonnet-4-5',
      amount: anCost,
      currency: 'USD',
      dateIso,
      costType: 'actual_billed',
      sourceRecordId: `demo-an-${dayStr}`,
      verificationStatus: 'official_provider_data',
      isDemo: true,
    });

    // Gemini daily proxy record
    const geIn = 64000 + wave * 14000;
    const geOut = 18500 + wave * 4800;
    const geCost = Number(((geIn * 0.15 + geOut * 0.6) / 1_000_000).toFixed(4));
    apiUsage.push({
      id: `demo-usage-ge-${d}`,
      ownerId,
      accountId: 'demo-acc-gemini',
      providerId: 'gemini_api',
      model: 'gemini-2.5-flash',
      sourceRecordId: `demo-ge-${dayStr}`,
      reportingPeriod: dayStr,
      dateIso,
      requests: 55 + wave * 11,
      failedRequests: 0,
      inputTokens: geIn,
      outputTokens: geOut,
      cachedTokens: 0,
      totalTokens: geIn + geOut,
      avgLatencyMs: 540 + wave * 25,
      costUsd: geCost,
      costType: 'estimated_token_cost',
      dataSource: 'DEMO DATA (Universal AI Proxy)',
      verificationStatus: 'locally_calculated',
      retrievedAtIso: nowIso,
      isDemo: true,
    });
    costRecords.push({
      id: `demo-cost-ge-${d}`,
      ownerId,
      providerId: 'gemini_api',
      category: 'api',
      model: 'gemini-2.5-flash',
      amount: geCost,
      currency: 'USD',
      dateIso,
      costType: 'estimated_token_cost',
      sourceRecordId: `demo-ge-${dayStr}`,
      verificationStatus: 'locally_calculated',
      isDemo: true,
    });
  }

  // Subscription cost entries for current month
  subscriptions.forEach((sub) => {
    costRecords.push({
      id: `demo-cost-${sub.id}`,
      ownerId,
      providerId: sub.providerId,
      category: 'subscription',
      amount: sub.price,
      currency: sub.currency,
      dateIso: daysAgoIso(15),
      costType: 'manual_payment',
      sourceRecordId: sub.id,
      verificationStatus: 'manually_entered',
      isDemo: true,
    });
  });

  const requestLogs: ApiRequestLogRecord[] = [
    {
      id: 'demo-log-1',
      ownerId,
      accountId: 'demo-acc-openai',
      providerId: 'openai_api',
      model: 'gpt-4o',
      timestampIso: daysAgoIso(0, 13),
      inputTokens: 1840,
      outputTokens: 612,
      cachedTokens: 512,
      totalTokens: 2452,
      durationMs: 1120,
      status: 'success',
      costUsd: 0.0114,
      detailedLogged: false,
      isDemo: true,
    },
    {
      id: 'demo-log-2',
      ownerId,
      accountId: 'demo-acc-anthropic',
      providerId: 'anthropic_api',
      model: 'claude-sonnet-4-5',
      timestampIso: daysAgoIso(0, 11),
      inputTokens: 3200,
      outputTokens: 980,
      cachedTokens: 1200,
      totalTokens: 4180,
      durationMs: 1480,
      status: 'success',
      costUsd: 0.0247,
      detailedLogged: false,
      isDemo: true,
    },
    {
      id: 'demo-log-3',
      ownerId,
      accountId: 'demo-acc-gemini',
      providerId: 'gemini_api',
      model: 'gemini-2.5-flash',
      timestampIso: daysAgoIso(0, 9),
      inputTokens: 5400,
      outputTokens: 1420,
      cachedTokens: 0,
      totalTokens: 6820,
      durationMs: 620,
      status: 'success',
      costUsd: 0.0017,
      detailedLogged: false,
      isDemo: true,
    },
  ];

  const syncJobs: SyncJobRecord[] = [
    {
      id: 'demo-job-openai',
      ownerId,
      accountId: 'demo-acc-openai',
      providerId: 'openai_api',
      frequency: '1h',
      enabled: true,
      lastRunIso: daysAgoIso(0, 12),
      nextRunIso: hoursFromNowIso(1),
      isDemo: true,
    },
    {
      id: 'demo-job-anthropic',
      ownerId,
      accountId: 'demo-acc-anthropic',
      providerId: 'anthropic_api',
      frequency: '1h',
      enabled: true,
      lastRunIso: daysAgoIso(0, 12),
      nextRunIso: hoursFromNowIso(1),
      isDemo: true,
    },
  ];

  const syncHistory: SyncHistoryRecord[] = [
    {
      id: 'demo-sync-1',
      ownerId,
      providerId: 'openai_api',
      accountId: 'demo-acc-openai',
      startedAtIso: daysAgoIso(0, 12),
      durationMs: 842,
      recordsRetrieved: 30,
      result: 'success',
      nextSyncIso: hoursFromNowIso(1),
      isDemo: true,
    },
    {
      id: 'demo-sync-2',
      ownerId,
      providerId: 'anthropic_api',
      accountId: 'demo-acc-anthropic',
      startedAtIso: daysAgoIso(0, 12),
      durationMs: 915,
      recordsRetrieved: 30,
      result: 'success',
      nextSyncIso: hoursFromNowIso(1),
      isDemo: true,
    },
    {
      id: 'demo-sync-3',
      ownerId,
      providerId: 'gemini_api',
      accountId: 'demo-acc-gemini',
      startedAtIso: daysAgoIso(0, 11),
      durationMs: 310,
      recordsRetrieved: 0,
      result: 'partial',
      errorMessage: 'Historical billing endpoint unsupported on Developer API key; Proxy metering active.',
      nextSyncIso: hoursFromNowIso(6),
      isDemo: true,
    },
  ];

  const notifications: NotificationRecord[] = [
    {
      id: 'demo-notif-1',
      ownerId,
      type: 'quota_threshold',
      severity: 'warning',
      title: 'Claude Pro rolling quota at 84%',
      message: '38 of 45 manually tracked rolling messages used. Next reset in ~2.2 hours.',
      providerId: 'claude',
      read: false,
      timestampIso: daysAgoIso(0, 12),
      isDemo: true,
    },
    {
      id: 'demo-notif-2',
      ownerId,
      type: 'renewal_upcoming',
      severity: 'info',
      title: 'Claude Pro renewal in 8 days',
      message: 'Monthly subscription ($20.00 USD) is scheduled to renew soon.',
      providerId: 'claude',
      read: false,
      timestampIso: daysAgoIso(1, 9),
      isDemo: true,
    },
  ];

  const budget: BudgetConfigRecord = {
    id: 'default',
    ownerId,
    monthlyApiBudget: 50,
    monthlySubscriptionBudget: 80,
    combinedMonthlyBudget: 130,
    currency: 'USD',
    alertAt70: true,
    alertAt80: true,
    alertAt90: true,
    alertAt100: true,
  };

  return {
    connections,
    subscriptions,
    apiAccounts,
    apiUsage,
    costRecords,
    requestLogs,
    syncJobs,
    syncHistory,
    notifications,
    budget,
  };
}
