import type { ConnectionStatus, ResetSchedule, VerificationStatus } from '../shared/types';

const FX_RATES_FROM_USD: Record<string, number> = {
  USD: 1,
  EUR: 0.92,
  GBP: 0.79,
  INR: 84.5,
  JPY: 153.0,
  CAD: 1.39,
  AUD: 1.53,
};

export const SUPPORTED_CURRENCIES = Object.keys(FX_RATES_FROM_USD);

export function convertCurrency(amount: number, fromCurrency: string, toCurrency: string): number {
  const fromRate = FX_RATES_FROM_USD[fromCurrency.toUpperCase()] ?? 1;
  const toRate = FX_RATES_FROM_USD[toCurrency.toUpperCase()] ?? 1;
  const usd = amount / fromRate;
  return usd * toRate;
}

export function formatMoney(
  amount: number | undefined | null,
  currency = 'USD',
  fromCurrency = 'USD',
  decimals = 2
): string {
  if (amount === undefined || amount === null || Number.isNaN(amount)) return 'Unavailable';
  const converted = fromCurrency === currency ? amount : convertCurrency(amount, fromCurrency, currency);
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency.toUpperCase(),
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(converted);
  } catch {
    return `${currency} ${converted.toFixed(decimals)}`;
  }
}

export function formatTokens(n: number | undefined | null): string {
  if (n === undefined || n === null || Number.isNaN(n)) return 'Unavailable';
  if (n === 0) return '0';
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString('en-US');
}

export function formatNumber(n: number | undefined | null): string {
  if (n === undefined || n === null || Number.isNaN(n)) return 'Unavailable';
  return n.toLocaleString('en-US');
}

export function formatDateTime(
  iso: string | undefined | null,
  dateFormat: 'MMM d, yyyy' | 'yyyy-MM-dd' | 'dd/MM/yyyy' | 'MM/dd/yyyy' = 'MMM d, yyyy',
  includeTime = false
): string {
  if (!iso) return 'Unavailable';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;

  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  let datePart = '';
  if (dateFormat === 'yyyy-MM-dd') datePart = `${yyyy}-${mm}-${dd}`;
  else if (dateFormat === 'dd/MM/yyyy') datePart = `${dd}/${mm}/${yyyy}`;
  else if (dateFormat === 'MM/dd/yyyy') datePart = `${mm}/${dd}/${yyyy}`;
  else {
    datePart = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }
  if (!includeTime) return datePart;
  const timePart = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  return `${datePart} ${timePart}`;
}

export function formatCountdown(targetIso: string | undefined | null): string {
  if (!targetIso) return 'Not configured';
  const target = new Date(targetIso).getTime();
  if (Number.isNaN(target)) return 'Not configured';
  const diffMs = target - Date.now();
  if (diffMs <= 0) return 'Reset due';
  const mins = Math.floor(diffMs / 60_000);
  const days = Math.floor(mins / 1440);
  const hours = Math.floor((mins % 1440) / 60);
  const remMins = mins % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${remMins}m`;
  return `${remMins}m`;
}

export function formatResetSchedule(schedule: ResetSchedule): string {
  const map: Record<ResetSchedule, string> = {
    rolling_3h: 'Rolling 3-hour window',
    rolling_5h: 'Rolling 5-hour window',
    daily: 'Daily reset',
    weekly: 'Weekly reset',
    monthly: 'Monthly reset',
    custom: 'Custom schedule',
    unknown: 'Not exposed',
  };
  return map[schedule] || schedule;
}

export function formatVerificationStatus(status: VerificationStatus): {
  label: string;
  tone: 'emerald' | 'cyan' | 'amber' | 'violet' | 'zinc';
} {
  switch (status) {
    case 'official_provider_data':
      return { label: 'Official Provider Data', tone: 'emerald' };
    case 'locally_calculated':
      return { label: 'Universal Proxy / Local', tone: 'cyan' };
    case 'manually_entered':
      return { label: 'Manually Entered', tone: 'amber' };
    case 'estimated':
      return { label: 'Estimated', tone: 'violet' };
    default:
      return { label: 'Unavailable', tone: 'zinc' };
  }
}

export function formatConnectionStatus(status: ConnectionStatus): {
  label: string;
  tone: 'emerald' | 'amber' | 'red' | 'zinc';
} {
  switch (status) {
    case 'connected':
      return { label: 'Connected', tone: 'emerald' };
    case 'unsupported_usage_endpoint':
      return { label: 'Unsupported Usage Endpoint', tone: 'amber' };
    case 'permission_insufficient':
      return { label: 'Permission Insufficient', tone: 'amber' };
    case 'auth_required':
      return { label: 'Auth Required', tone: 'amber' };
    case 'sync_failed':
      return { label: 'Sync Failed', tone: 'red' };
    case 'temporarily_unavailable':
      return { label: 'Temporarily Unavailable', tone: 'red' };
    default:
      return { label: 'Not Connected', tone: 'zinc' };
  }
}

export function downloadTextFile(filename: string, content: string, mimeType = 'text/csv;charset=utf-8;') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
