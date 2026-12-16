export type ConnectionStatus =
  | 'not_connected'
  | 'connected'
  | 'auth_required'
  | 'permission_insufficient'
  | 'unsupported_usage_endpoint'
  | 'sync_failed'
  | 'temporarily_unavailable';

export type VerificationStatus =
  | 'official_provider_data'
  | 'locally_calculated'
  | 'manually_entered'
  | 'estimated'
  | 'unavailable';

export type SyncFrequency = '15m' | '30m' | '1h' | '6h' | 'daily' | 'manual';

export type MeasurementType =
  | 'messages'
  | 'tokens'
  | 'requests'
  | 'credits'
  | 'model_specific'
  | 'custom';

export type ResetSchedule =
  | 'rolling_3h'
  | 'rolling_5h'
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'custom'
  | 'unknown';

export type ProviderCategory = 'subscription' | 'api' | 'both';

export type KeyType = 'admin' | 'standard' | 'management' | 'oauth';

export type DateRangePreset =
  | 'today'
  | '7d'
  | '30d'
  | '90d'
  | 'this_month'
  | 'prev_month'
  | 'custom';

export type NavPageId =
  | 'overview'
  | 'subscriptions'
  | 'api-usage'
  | 'connections'
  | 'token-analytics'
  | 'cost-analytics'
  | 'history'
  | 'predictions'
  | 'alerts'
  | 'reports'
  | 'integrations'
  | 'settings';

export interface ModelPricingEntry {
  model: string;
  inputPricePerMillion: number;
  outputPricePerMillion: number;
  cachedPricePerMillion?: number;
}

export interface ProviderCapability {
  id: string;
  displayName: string;
  shortName: string;
  category: ProviderCategory;
  accentColor: string;
  docsUrl: string;
  authMethod: string;
  keyHint?: string;
  supportedScopes: string[];
  supportedEndpoints: string[];
  availableMetrics: string[];
  unsupportedMetrics: string[];
  rateLimits: string;
  defaultSyncFrequency: SyncFrequency;
  integrationSupportLevel:
    | 'full_official'
    | 'partial_official'
    | 'proxy_and_manual'
    | 'manual_only';
  limitationNote: string;
  subscriptionPlans?: Array<{
    name: string;
    priceUsd: number;
    billingCycle: 'monthly' | 'yearly';
    measurementType: MeasurementType;
    defaultQuota?: number;
    resetSchedule: ResetSchedule;
    restrictions: string;
  }>;
  exposesSubscriptionInfo: boolean;
  exposesRemainingQuotas: boolean;
  exposesMessageLimits: boolean;
  exposesTokenLimits: boolean;
  exposesModelLimits: boolean;
  exposesResetPeriods: boolean;
  exposesBillingInfo: boolean;
  exposesHistoricalUsage: boolean;
  defaultModels: string[];
  defaultPricing: ModelPricingEntry[];
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName?: string;
  onboardingCompleted: boolean;
  demoModeEnabled: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProviderConnection {
  id: string;
  ownerId: string;
  providerId: string;
  category: ProviderCategory;
  status: ConnectionStatus;
  authMethod: string;
  health: 'healthy' | 'degraded' | 'error' | 'unknown';
  lastSyncAt?: string;
  errorMessage?: string;
  isDemo?: boolean;
}

export interface SubscriptionRecord {
  id: string;
  ownerId: string;
  providerId: string;
  subscriptionName: string;
  plan: string;
  price: number;
  currency: string;
  billingCycle: 'monthly' | 'yearly' | 'weekly' | 'custom';
  startDate?: string;
  renewalDate?: string;
  measurementType: MeasurementType;
  usageQuota?: number;
  consumedQuota?: number;
  quotaSupported: boolean;
  usageRestrictions?: string;
  resetSchedule: ResetSchedule;
  nextResetAt?: string;
  resetSource: 'official' | 'manual' | 'unavailable';
  status: 'active' | 'paused' | 'cancelled' | 'stale';
  dataSource: string;
  verificationStatus: VerificationStatus;
  lastUpdatedIso?: string;
  isDemo?: boolean;
}

export interface SubscriptionUsageRecord {
  id: string;
  ownerId: string;
  subscriptionId: string;
  providerId: string;
  model?: string;
  amount: number;
  measurementType: MeasurementType;
  recordedAtIso: string;
  dataSource: string;
  verificationStatus: VerificationStatus;
  isDemo?: boolean;
}

export interface ApiAccountRecord {
  id: string;
  ownerId: string;
  providerId: string;
  accountName: string;
  credentialId: string;
  maskedKey: string;
  keyType: KeyType;
  orgOrProjectId?: string;
  credentialStatus: 'valid' | 'invalid' | 'revoked' | 'insufficient_scope' | 'unverified';
  syncFrequency: SyncFrequency;
  lastValidatedIso?: string;
  lastSyncIso?: string;
  lastSyncStatus?: string;
  balanceAmount?: number;
  balanceCurrency?: string;
  isDemo?: boolean;
}

export interface ApiUsageRecord {
  id: string;
  ownerId: string;
  accountId: string;
  providerId: string;
  model: string;
  sourceRecordId: string;
  reportingPeriod: string;
  dateIso: string;
  requests: number;
  failedRequests?: number;
  inputTokens: number;
  outputTokens: number;
  cachedTokens?: number;
  reasoningTokens?: number;
  totalTokens: number;
  avgLatencyMs?: number;
  costUsd: number;
  costType: 'actual_billed' | 'estimated_token_cost' | 'unavailable';
  dataSource: string;
  verificationStatus: VerificationStatus;
  retrievedAtIso: string;
  isDemo?: boolean;
}

export interface ApiRequestLogRecord {
  id: string;
  ownerId: string;
  accountId: string;
  providerId: string;
  model: string;
  timestampIso: string;
  inputTokens: number;
  outputTokens: number;
  cachedTokens?: number;
  totalTokens: number;
  durationMs: number;
  status: 'success' | 'error';
  costUsd: number;
  errorMessage?: string;
  detailedLogged: boolean;
  isDemo?: boolean;
}

export interface UsageSnapshotRecord {
  id: string;
  ownerId: string;
  providerId: string;
  accountId?: string;
  endpoint: string;
  retrievedAtIso: string;
  summaryJson: string;
  isDemo?: boolean;
}

export interface CostRecord {
  id: string;
  ownerId: string;
  providerId: string;
  category: 'subscription' | 'api';
  model?: string;
  amount: number;
  currency: string;
  dateIso: string;
  costType: 'actual_billed' | 'estimated_token_cost' | 'manual_payment';
  sourceRecordId?: string;
  verificationStatus: VerificationStatus;
  isDemo?: boolean;
}

export interface PricingConfigRecord {
  id: string;
  ownerId: string;
  providerId: string;
  model: string;
  inputPricePerMillion: number;
  outputPricePerMillion: number;
  cachedPricePerMillion?: number;
  currency: string;
}

export interface SyncJobRecord {
  id: string;
  ownerId: string;
  accountId: string;
  providerId: string;
  frequency: SyncFrequency;
  enabled: boolean;
  nextRunIso?: string;
  lastRunIso?: string;
  isDemo?: boolean;
}

export interface SyncHistoryRecord {
  id: string;
  ownerId: string;
  providerId: string;
  accountId?: string;
  startedAtIso: string;
  durationMs: number;
  recordsRetrieved: number;
  result: 'success' | 'partial' | 'unsupported' | 'failed';
  errorMessage?: string;
  nextSyncIso?: string;
  isDemo?: boolean;
}

export interface NotificationRecord {
  id: string;
  ownerId: string;
  type:
    | 'quota_threshold'
    | 'quota_exhausted'
    | 'budget_alert'
    | 'api_spike'
    | 'renewal_upcoming'
    | 'auth_failure'
    | 'sync_failed'
    | 'credential_revoked';
  severity: 'info' | 'warning' | 'critical';
  title: string;
  message: string;
  providerId?: string;
  read: boolean;
  timestampIso: string;
  isDemo?: boolean;
}

export interface BudgetConfigRecord {
  id: string;
  ownerId: string;
  monthlyApiBudget: number;
  monthlySubscriptionBudget: number;
  combinedMonthlyBudget: number;
  currency: string;
  alertAt70: boolean;
  alertAt80: boolean;
  alertAt90: boolean;
  alertAt100: boolean;
}

export interface UserSettingsRecord {
  id: string;
  ownerId: string;
  currency: string;
  timezone: string;
  theme: 'dark' | 'light';
  dateFormat: 'MMM d, yyyy' | 'yyyy-MM-dd' | 'dd/MM/yyyy' | 'MM/dd/yyyy';
  defaultSyncFrequency: SyncFrequency;
  proxyEnabled: boolean;
  detailedProxyLogging: boolean;
  quotaAlertThresholdPct: number;
  renewalReminderDays: number;
  accessProtectionEnabled: boolean;
}
