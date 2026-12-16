import type { ApiUsageRecord, CostRecord, KeyType, UsageSnapshotRecord } from '../src/shared/types';
import { isSafeExternalUrl, redactSecrets } from './security';

export interface ValidationResult {
  valid: boolean;
  status: 'valid' | 'invalid' | 'insufficient_scope';
  detectedKeyType?: KeyType;
  message: string;
  details?: Record<string, unknown>;
}

export interface SyncConnectorOutput {
  result: 'success' | 'partial' | 'unsupported' | 'failed';
  usageRecords: Omit<ApiUsageRecord, 'id'>[];
  costRecords: Omit<CostRecord, 'id'>[];
  snapshot?: Omit<UsageSnapshotRecord, 'id'>;
  balanceAmount?: number;
  balanceCurrency?: string;
  errorMessage?: string;
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  retries = 2
): Promise<Response> {
  let attempt = 0;
  let lastError: unknown;
  while (attempt <= retries) {
    try {
      const res = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(15000),
      });
      if ((res.status === 429 || res.status >= 500) && attempt < retries) {
        const delayMs = 600 * Math.pow(2, attempt);
        await new Promise((r) => setTimeout(r, delayMs));
        attempt++;
        continue;
      }
      return res;
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 600 * Math.pow(2, attempt)));
        attempt++;
        continue;
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Upstream request timed out');
}

export async function validateProviderCredential(params: {
  providerId: string;
  apiKey: string;
  keyType: KeyType;
  orgOrProjectId?: string;
  customBaseUrl?: string;
}): Promise<ValidationResult> {
  const { providerId, apiKey, keyType, orgOrProjectId, customBaseUrl } = params;
  const key = apiKey.trim();

  try {
    switch (providerId) {
      case 'openai_api': {
        if (keyType === 'admin' || key.startsWith('sk-admin-')) {
          const start = Math.floor(Date.now() / 1000) - 86400;
          const res = await fetchWithRetry(
            `https://api.openai.com/v1/organization/usage/completions?start_time=${start}&bucket_width=1d&limit=1`,
            { headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' } }
          );
          if (res.ok) {
            return {
              valid: true,
              status: 'valid',
              detectedKeyType: 'admin',
              message: 'OpenAI Organization Admin key verified with usage & costs access.',
            };
          }
          if (res.status === 401) {
            return { valid: false, status: 'invalid', message: 'Invalid OpenAI API key (401 Unauthorized).' };
          }
          if (res.status === 403) {
            return {
              valid: true,
              status: 'insufficient_scope',
              detectedKeyType: 'standard',
              message:
                'Key authenticated, but lacks Organization Admin usage scope (403). Use an Admin key for Org Usage/Costs API, or use this key with the Universal Proxy.',
            };
          }
        }
        const modelsRes = await fetchWithRetry('https://api.openai.com/v1/models', {
          headers: { Authorization: `Bearer ${key}` },
        });
        if (modelsRes.ok) {
          return {
            valid: true,
            status: keyType === 'admin' ? 'insufficient_scope' : 'valid',
            detectedKeyType: 'standard',
            message: 'OpenAI standard project key verified (Universal Proxy ready; Org Usage API requires Admin key).',
          };
        }
        return { valid: false, status: 'invalid', message: `OpenAI rejected credential (${modelsRes.status}).` };
      }

      case 'anthropic_api': {
        if (keyType === 'admin' || key.startsWith('sk-ant-admin')) {
          const since = new Date(Date.now() - 86400_000).toISOString();
          const res = await fetchWithRetry(
            `https://api.anthropic.com/v1/organizations/usage_report/messages?starting_at=${encodeURIComponent(since)}&bucket_width=1d&limit=1`,
            {
              headers: {
                'x-api-key': key,
                'anthropic-version': '2023-06-01',
              },
            }
          );
          if (res.ok) {
            return {
              valid: true,
              status: 'valid',
              detectedKeyType: 'admin',
              message: 'Anthropic Organization Admin key verified with Usage & Cost Analytics API access.',
            };
          }
          if (res.status === 403) {
            return {
              valid: true,
              status: 'insufficient_scope',
              detectedKeyType: 'standard',
              message: 'Anthropic key lacks org:admin scope (403). Org reports require an Admin key (sk-ant-admin...).',
            };
          }
          if (res.status === 401) {
            return { valid: false, status: 'invalid', message: 'Invalid Anthropic API key (401).' };
          }
        }
        const modelsRes = await fetchWithRetry('https://api.anthropic.com/v1/models', {
          headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
        });
        if (modelsRes.ok) {
          return {
            valid: true,
            status: 'valid',
            detectedKeyType: 'standard',
            message: 'Anthropic workspace key verified (Universal Proxy ready; Org Usage API requires sk-ant-admin key).',
          };
        }
        return { valid: false, status: 'invalid', message: `Anthropic rejected key (${modelsRes.status}).` };
      }

      case 'gemini_api': {
        const res = await fetchWithRetry('https://generativelanguage.googleapis.com/v1beta/models?pageSize=5', {
          headers: { 'x-goog-api-key': key },
        });
        if (res.ok) {
          return {
            valid: true,
            status: 'valid',
            detectedKeyType: 'standard',
            message: 'Gemini Developer API key verified via generativelanguage.googleapis.com.',
          };
        }
        return { valid: false, status: 'invalid', message: `Gemini API rejected key (${res.status}).` };
      }

      case 'openrouter': {
        const res = await fetchWithRetry('https://openrouter.ai/api/v1/key', {
          headers: { Authorization: `Bearer ${key}` },
        });
        if (res.ok) {
          const body = (await res.json()) as { data?: Record<string, unknown> };
          return {
            valid: true,
            status: 'valid',
            detectedKeyType: keyType,
            message: 'OpenRouter API key verified with live spend & limit telemetry.',
            details: body.data,
          };
        }
        return { valid: false, status: 'invalid', message: `OpenRouter rejected key (${res.status}).` };
      }

      case 'deepseek': {
        const res = await fetchWithRetry('https://api.deepseek.com/user/balance', {
          headers: { Authorization: `Bearer ${key}` },
        });
        if (res.ok) {
          return {
            valid: true,
            status: 'valid',
            detectedKeyType: 'standard',
            message: 'DeepSeek key verified with live /user/balance access.',
          };
        }
        return { valid: false, status: 'invalid', message: `DeepSeek rejected key (${res.status}).` };
      }

      case 'groq': {
        const res = await fetchWithRetry('https://api.groq.com/openai/v1/models', {
          headers: { Authorization: `Bearer ${key}` },
        });
        if (res.ok) {
          return {
            valid: true,
            status: 'valid',
            detectedKeyType: 'standard',
            message: 'Groq API key verified (Universal Proxy & CSV import supported).',
          };
        }
        return { valid: false, status: 'invalid', message: `Groq rejected key (${res.status}).` };
      }

      case 'mistral': {
        const res = await fetchWithRetry('https://api.mistral.ai/v1/models', {
          headers: { Authorization: `Bearer ${key}` },
        });
        if (res.ok) {
          return {
            valid: true,
            status: 'valid',
            detectedKeyType: keyType,
            message: 'Mistral API key verified.',
          };
        }
        return { valid: false, status: 'invalid', message: `Mistral rejected key (${res.status}).` };
      }

      case 'xai_api': {
        const res = await fetchWithRetry('https://api.x.ai/v1/api-key', {
          headers: { Authorization: `Bearer ${key}` },
        });
        if (res.ok) {
          return {
            valid: true,
            status: 'valid',
            detectedKeyType: keyType,
            message: 'xAI API key verified via /v1/api-key.',
          };
        }
        return { valid: false, status: 'invalid', message: `xAI rejected key (${res.status}).` };
      }

      case 'cohere': {
        const res = await fetchWithRetry('https://api.cohere.com/v1/check-api-key', {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        });
        if (res.ok) {
          const data = (await res.json()) as { valid?: boolean };
          if (data.valid) {
            return {
              valid: true,
              status: 'valid',
              detectedKeyType: 'standard',
              message: 'Cohere API key verified.',
            };
          }
        }
        return { valid: false, status: 'invalid', message: `Cohere rejected key (${res.status}).` };
      }

      case 'github_copilot': {
        const userRes = await fetchWithRetry('https://api.github.com/user', {
          headers: {
            Authorization: `Bearer ${key}`,
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
          },
        });
        if (!userRes.ok) {
          return { valid: false, status: 'invalid', message: `GitHub rejected token (${userRes.status}).` };
        }
        const userJson = (await userRes.json()) as { login?: string };
        if (orgOrProjectId) {
          const orgRes = await fetchWithRetry(
            `https://api.github.com/orgs/${encodeURIComponent(orgOrProjectId)}/copilot/billing`,
            {
              headers: {
                Authorization: `Bearer ${key}`,
                Accept: 'application/vnd.github+json',
                'X-GitHub-Api-Version': '2022-11-28',
              },
            }
          );
          if (orgRes.ok) {
            return {
              valid: true,
              status: 'valid',
              detectedKeyType: 'oauth',
              message: `GitHub token (@${userJson.login}) verified with Copilot billing/metrics access for org "${orgOrProjectId}".`,
            };
          }
          return {
            valid: true,
            status: 'insufficient_scope',
            detectedKeyType: 'oauth',
            message: `GitHub user @${userJson.login} verified, but org "${orgOrProjectId}" Copilot billing returned ${orgRes.status}.`,
          };
        }
        return {
          valid: true,
          status: 'valid',
          detectedKeyType: 'oauth',
          message: `GitHub user @${userJson.login} verified. Add an Organization slug for Copilot Business/Enterprise metrics APIs.`,
        };
      }

      case 'custom_api': {
        if (!customBaseUrl || !isSafeExternalUrl(customBaseUrl)) {
          return {
            valid: false,
            status: 'invalid',
            message: 'Invalid or unsafe custom base URL. Must be a public https:// endpoint.',
          };
        }
        const base = customBaseUrl.replace(/\/+$/, '');
        const res = await fetchWithRetry(`${base}/models`, {
          headers: { Authorization: `Bearer ${key}` },
        });
        if (res.ok) {
          return { valid: true, status: 'valid', detectedKeyType: 'standard', message: 'Custom API endpoint verified.' };
        }
        return { valid: false, status: 'invalid', message: `Custom endpoint returned ${res.status}.` };
      }

      default:
        return { valid: false, status: 'invalid', message: `Unsupported provider: ${providerId}` };
    }
  } catch (err) {
    return {
      valid: false,
      status: 'invalid',
      message: redactSecrets(err instanceof Error ? err.message : 'Network error validating credential'),
    };
  }
}

export async function syncProviderUsage(params: {
  ownerId: string;
  accountId: string;
  providerId: string;
  apiKey: string;
  keyType: KeyType;
  orgOrProjectId?: string;
  lookbackDays?: number;
}): Promise<SyncConnectorOutput> {
  const { ownerId, accountId, providerId, apiKey, keyType, orgOrProjectId, lookbackDays = 30 } = params;
  const key = apiKey.trim();
  const nowIso = new Date().toISOString();

  try {
    // ================= OPENAI ORG USAGE & COSTS =================
    if (providerId === 'openai_api') {
      if (keyType !== 'admin' && !key.startsWith('sk-admin-')) {
        return {
          result: 'unsupported',
          usageRecords: [],
          costRecords: [],
          errorMessage:
            'Standard project keys cannot access /v1/organization/usage or /v1/organization/costs. Configure an OpenAI Admin key or route calls through the Universal AI Proxy.',
        };
      }

      const endTime = Math.floor(Date.now() / 1000);
      const startTime = endTime - lookbackDays * 86400;
      const usageBuckets: Array<{
        start_time: number;
        results?: Array<{
          model?: string;
          num_model_requests?: number;
          input_tokens?: number;
          output_tokens?: number;
          input_cached_tokens?: number;
        }>;
      }> = [];

      let nextPage: string | undefined;
      for (let pageIdx = 0; pageIdx < 5; pageIdx++) {
        const url = new URL('https://api.openai.com/v1/organization/usage/completions');
        url.searchParams.set('start_time', String(startTime));
        url.searchParams.set('end_time', String(endTime));
        url.searchParams.set('bucket_width', '1d');
        url.searchParams.append('group_by[]', 'model');
        url.searchParams.set('limit', '31');
        if (nextPage) url.searchParams.set('page', nextPage);

        const res = await fetchWithRetry(url.toString(), {
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        });
        if (!res.ok) {
          const text = redactSecrets(await res.text());
          return {
            result: 'failed',
            usageRecords: [],
            costRecords: [],
            errorMessage: `OpenAI Usage API error (${res.status}): ${text.slice(0, 220)}`,
          };
        }
        const json = (await res.json()) as { data?: typeof usageBuckets; next_page?: string };
        if (Array.isArray(json.data)) usageBuckets.push(...json.data);
        if (!json.next_page) break;
        nextPage = json.next_page;
      }

      // Fetch organization costs
      const costsByDay = new Map<string, number>();
      let costNext: string | undefined;
      for (let p = 0; p < 5; p++) {
        const cUrl = new URL('https://api.openai.com/v1/organization/costs');
        cUrl.searchParams.set('start_time', String(startTime));
        cUrl.searchParams.set('end_time', String(endTime));
        cUrl.searchParams.set('bucket_width', '1d');
        cUrl.searchParams.set('limit', '31');
        if (costNext) cUrl.searchParams.set('page', costNext);
        const cRes = await fetchWithRetry(cUrl.toString(), {
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        });
        if (!cRes.ok) break;
        const cJson = (await cRes.json()) as {
          data?: Array<{ start_time: number; results?: Array<{ amount?: { value?: number } }> }>;
          next_page?: string;
        };
        for (const bucket of cJson.data ?? []) {
          const day = new Date(bucket.start_time * 1000).toISOString().slice(0, 10);
          const sum = (bucket.results ?? []).reduce((acc, r) => acc + (r.amount?.value ?? 0), 0);
          costsByDay.set(day, (costsByDay.get(day) ?? 0) + sum);
        }
        if (!cJson.next_page) break;
        costNext = cJson.next_page;
      }

      const usageRecords: Omit<ApiUsageRecord, 'id'>[] = [];
      const costRecords: Omit<CostRecord, 'id'>[] = [];

      for (const bucket of usageBuckets) {
        const dateIso = new Date(bucket.start_time * 1000).toISOString();
        const dayStr = dateIso.slice(0, 10);
        for (const row of bucket.results ?? []) {
          const model = row.model || 'unknown';
          const inputTokens = row.input_tokens ?? 0;
          const outputTokens = row.output_tokens ?? 0;
          const cachedTokens = row.input_cached_tokens ?? 0;
          const requests = row.num_model_requests ?? 0;
          if (requests === 0 && inputTokens === 0 && outputTokens === 0) continue;

          usageRecords.push({
            ownerId,
            accountId,
            providerId: 'openai_api',
            model,
            sourceRecordId: `openai_${accountId}_${dayStr}_${model}`,
            reportingPeriod: dayStr,
            dateIso,
            requests,
            inputTokens,
            outputTokens,
            cachedTokens,
            totalTokens: inputTokens + outputTokens,
            costUsd: 0,
            costType: costsByDay.has(dayStr) ? 'actual_billed' : 'unavailable',
            dataSource: 'OpenAI Organization Usage API',
            verificationStatus: 'official_provider_data',
            retrievedAtIso: nowIso,
          });
        }
      }

      for (const [dayStr, amount] of costsByDay.entries()) {
        if (amount <= 0) continue;
        costRecords.push({
          ownerId,
          providerId: 'openai_api',
          category: 'api',
          amount: Number(amount.toFixed(6)),
          currency: 'USD',
          dateIso: `${dayStr}T12:00:00.000Z`,
          costType: 'actual_billed',
          sourceRecordId: `openai_cost_${accountId}_${dayStr}`,
          verificationStatus: 'official_provider_data',
        });
      }

      return {
        result: 'success',
        usageRecords,
        costRecords,
        snapshot: {
          ownerId,
          providerId: 'openai_api',
          accountId,
          endpoint: '/v1/organization/usage/completions + /v1/organization/costs',
          retrievedAtIso: nowIso,
          summaryJson: JSON.stringify({ buckets: usageBuckets.length, records: usageRecords.length, costDays: costsByDay.size }),
        },
      };
    }

    // ================= ANTHROPIC ORG USAGE & COSTS =================
    if (providerId === 'anthropic_api') {
      if (keyType !== 'admin' && !key.startsWith('sk-ant-admin')) {
        return {
          result: 'unsupported',
          usageRecords: [],
          costRecords: [],
          errorMessage:
            'Anthropic Usage & Cost API requires an Admin API Key (sk-ant-admin...). Standard workspace keys track usage via the Universal AI Proxy.',
        };
      }

      const endAt = new Date().toISOString();
      const startAt = new Date(Date.now() - lookbackDays * 86400_000).toISOString();
      const usageRecords: Omit<ApiUsageRecord, 'id'>[] = [];
      const costRecords: Omit<CostRecord, 'id'>[] = [];

      let nextPage: string | undefined;
      for (let p = 0; p < 5; p++) {
        const url = new URL('https://api.anthropic.com/v1/organizations/usage_report/messages');
        url.searchParams.set('starting_at', startAt);
        url.searchParams.set('ending_at', endAt);
        url.searchParams.set('bucket_width', '1d');
        url.searchParams.append('group_by[]', 'model');
        url.searchParams.set('limit', '31');
        if (nextPage) url.searchParams.set('page', nextPage);

        const res = await fetchWithRetry(url.toString(), {
          headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
        });
        if (!res.ok) {
          const text = redactSecrets(await res.text());
          return {
            result: 'failed',
            usageRecords: [],
            costRecords: [],
            errorMessage: `Anthropic Usage API error (${res.status}): ${text.slice(0, 220)}`,
          };
        }
        const json = (await res.json()) as {
          data?: Array<{
            starting_at: string;
            results?: Array<{
              model?: string;
              uncached_input_tokens?: number;
              output_tokens?: number;
              cache_read_input_tokens?: number;
              cache_creation?: { ephemeral_1h_input_tokens?: number; ephemeral_5m_input_tokens?: number };
            }>;
          }>;
          next_page?: string;
        };
        for (const bucket of json.data ?? []) {
          const dayStr = bucket.starting_at.slice(0, 10);
          for (const row of bucket.results ?? []) {
            const model = row.model || 'claude-unknown';
            const inputTokens = row.uncached_input_tokens ?? 0;
            const outputTokens = row.output_tokens ?? 0;
            const cachedTokens =
              (row.cache_read_input_tokens ?? 0) +
              (row.cache_creation?.ephemeral_1h_input_tokens ?? 0) +
              (row.cache_creation?.ephemeral_5m_input_tokens ?? 0);
            if (inputTokens === 0 && outputTokens === 0 && cachedTokens === 0) continue;

            usageRecords.push({
              ownerId,
              accountId,
              providerId: 'anthropic_api',
              model,
              sourceRecordId: `anthropic_${accountId}_${dayStr}_${model}`,
              reportingPeriod: dayStr,
              dateIso: bucket.starting_at,
              requests: 1,
              inputTokens,
              outputTokens,
              cachedTokens,
              totalTokens: inputTokens + outputTokens,
              costUsd: 0,
              costType: 'actual_billed',
              dataSource: 'Anthropic Organization Usage API',
              verificationStatus: 'official_provider_data',
              retrievedAtIso: nowIso,
            });
          }
        }
        if (!json.next_page) break;
        nextPage = json.next_page;
      }

      // Anthropic Cost Report
      const costUrl = new URL('https://api.anthropic.com/v1/organizations/cost_report');
      costUrl.searchParams.set('starting_at', startAt);
      costUrl.searchParams.set('ending_at', endAt);
      costUrl.searchParams.set('bucket_width', '1d');
      costUrl.searchParams.set('limit', '31');
      const cRes = await fetchWithRetry(costUrl.toString(), {
        headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      });
      if (cRes.ok) {
        const cJson = (await cRes.json()) as {
          data?: Array<{ starting_at: string; results?: Array<{ amount?: string; currency?: string; description?: string }> }>;
        };
        for (const bucket of cJson.data ?? []) {
          const dayStr = bucket.starting_at.slice(0, 10);
          const dayUsd = (bucket.results ?? []).reduce((sum, r) => sum + (Number(r.amount || 0) / 100), 0);
          if (dayUsd > 0) {
            costRecords.push({
              ownerId,
              providerId: 'anthropic_api',
              category: 'api',
              amount: Number(dayUsd.toFixed(6)),
              currency: 'USD',
              dateIso: `${dayStr}T12:00:00.000Z`,
              costType: 'actual_billed',
              sourceRecordId: `anthropic_cost_${accountId}_${dayStr}`,
              verificationStatus: 'official_provider_data',
            });
          }
        }
      }

      return {
        result: 'success',
        usageRecords,
        costRecords,
        snapshot: {
          ownerId,
          providerId: 'anthropic_api',
          accountId,
          endpoint: '/v1/organizations/usage_report/messages + /v1/organizations/cost_report',
          retrievedAtIso: nowIso,
          summaryJson: JSON.stringify({ records: usageRecords.length, costDays: costRecords.length }),
        },
      };
    }

    // ================= OPENROUTER =================
    if (providerId === 'openrouter') {
      const keyRes = await fetchWithRetry('https://openrouter.ai/api/v1/key', {
        headers: { Authorization: `Bearer ${key}` },
      });
      if (!keyRes.ok) {
        return {
          result: 'failed',
          usageRecords: [],
          costRecords: [],
          errorMessage: `OpenRouter /api/v1/key returned ${keyRes.status}`,
        };
      }
      const keyJson = (await keyRes.json()) as {
        data?: {
          label?: string;
          usage?: number;
          usage_daily?: number;
          usage_weekly?: number;
          usage_monthly?: number;
          limit?: number | null;
          limit_remaining?: number | null;
        };
      };

      let totalCreditsBalance: number | undefined = keyJson.data?.limit_remaining ?? undefined;
      const creditsRes = await fetchWithRetry('https://openrouter.ai/api/v1/credits', {
        headers: { Authorization: `Bearer ${key}` },
      });
      if (creditsRes.ok) {
        const cJson = (await creditsRes.json()) as { data?: { total_credits?: number; total_usage?: number } };
        if (cJson.data?.total_credits !== undefined && cJson.data?.total_usage !== undefined) {
          totalCreditsBalance = Number((cJson.data.total_credits - cJson.data.total_usage).toFixed(4));
        }
      }

      const monthlySpend = keyJson.data?.usage_monthly ?? 0;
      const dayStr = nowIso.slice(0, 10);
      const costRecords: Omit<CostRecord, 'id'>[] =
        monthlySpend > 0
          ? [
              {
                ownerId,
                providerId: 'openrouter',
                category: 'api',
                amount: Number(monthlySpend.toFixed(6)),
                currency: 'USD',
                dateIso: nowIso,
                costType: 'actual_billed',
                sourceRecordId: `openrouter_monthly_${accountId}_${dayStr.slice(0, 7)}`,
                verificationStatus: 'official_provider_data',
              },
            ]
          : [];

      return {
        result: 'success',
        usageRecords: [],
        costRecords,
        balanceAmount: totalCreditsBalance,
        balanceCurrency: 'USD',
        snapshot: {
          ownerId,
          providerId: 'openrouter',
          accountId,
          endpoint: '/api/v1/key + /api/v1/credits',
          retrievedAtIso: nowIso,
          summaryJson: JSON.stringify(keyJson.data ?? {}),
        },
      };
    }

    // ================= DEEPSEEK =================
    if (providerId === 'deepseek') {
      const res = await fetchWithRetry('https://api.deepseek.com/user/balance', {
        headers: { Authorization: `Bearer ${key}` },
      });
      if (!res.ok) {
        return {
          result: 'failed',
          usageRecords: [],
          costRecords: [],
          errorMessage: `DeepSeek /user/balance returned ${res.status}`,
        };
      }
      const json = (await res.json()) as {
        is_available?: boolean;
        balance_infos?: Array<{ currency: string; total_balance: string; granted_balance: string; topped_up_balance: string }>;
      };
      const primary = json.balance_infos?.[0];
      return {
        result: 'partial',
        usageRecords: [],
        costRecords: [],
        balanceAmount: primary ? Number(primary.total_balance) : undefined,
        balanceCurrency: primary?.currency || 'USD',
        errorMessage: 'Balance synced from DeepSeek. Token history is tracked via Universal AI Proxy or CSV import.',
        snapshot: {
          ownerId,
          providerId: 'deepseek',
          accountId,
          endpoint: '/user/balance',
          retrievedAtIso: nowIso,
          summaryJson: JSON.stringify(json),
        },
      };
    }

    // ================= XAI =================
    if (providerId === 'xai_api') {
      if (keyType === 'management' && orgOrProjectId) {
        const res = await fetchWithRetry(
          `https://management-api.x.ai/v1/billing/teams/${encodeURIComponent(orgOrProjectId)}/prepaid/balance`,
          { headers: { Authorization: `Bearer ${key}` } }
        );
        if (res.ok) {
          const json = (await res.json()) as { total?: { val?: string }; changes?: unknown[] };
          return {
            result: 'partial',
            usageRecords: [],
            costRecords: [],
            balanceAmount: json.total?.val ? Number(json.total.val) / 100 : undefined,
            balanceCurrency: 'USD',
            snapshot: {
              ownerId,
              providerId: 'xai_api',
              accountId,
              endpoint: `/v1/billing/teams/${orgOrProjectId}/prepaid/balance`,
              retrievedAtIso: nowIso,
              summaryJson: JSON.stringify(json),
            },
          };
        }
      }
      return {
        result: 'unsupported',
        usageRecords: [],
        costRecords: [],
        errorMessage: 'Standard xAI keys do not expose historical usage REST endpoints. Use Universal Proxy or Management key + Team ID.',
      };
    }

    // ================= GITHUB COPILOT ORG =================
    if (providerId === 'github_copilot') {
      if (!orgOrProjectId) {
        return {
          result: 'unsupported',
          usageRecords: [],
          costRecords: [],
          errorMessage: 'Individual Copilot accounts have no public REST usage API. Enter an Organization slug for Org Metrics API.',
        };
      }
      const day = new Date(Date.now() - 2 * 86400_000).toISOString().slice(0, 10);
      const res = await fetchWithRetry(
        `https://api.github.com/orgs/${encodeURIComponent(orgOrProjectId)}/copilot/metrics/reports/organization-1-day?day=${day}`,
        {
          headers: {
            Authorization: `Bearer ${key}`,
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
          },
        }
      );
      if (!res.ok) {
        return {
          result: res.status === 403 || res.status === 404 ? 'unsupported' : 'failed',
          usageRecords: [],
          costRecords: [],
          errorMessage: `GitHub Copilot Org Metrics API returned ${res.status}. Requires Copilot Business/Enterprise & View Metrics permission.`,
        };
      }
      const json = (await res.json()) as { download_links?: string[] };
      return {
        result: 'success',
        usageRecords: [],
        costRecords: [],
        snapshot: {
          ownerId,
          providerId: 'github_copilot',
          accountId,
          endpoint: `/orgs/${orgOrProjectId}/copilot/metrics/reports/organization-1-day`,
          retrievedAtIso: nowIso,
          summaryJson: JSON.stringify({ day, downloadLinksCount: json.download_links?.length ?? 0 }),
        },
      };
    }

    // ================= MISTRAL ENTERPRISE =================
    if (providerId === 'mistral' && keyType === 'admin') {
      const start = new Date(Date.now() - lookbackDays * 86400_000).toISOString();
      const end = new Date().toISOString();
      const res = await fetchWithRetry('https://api.mistral.ai/v1/admin/usage/query', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ start, end }),
      });
      if (res.ok) {
        const json = await res.json();
        return {
          result: 'success',
          usageRecords: [],
          costRecords: [],
          snapshot: {
            ownerId,
            providerId: 'mistral',
            accountId,
            endpoint: '/v1/admin/usage/query',
            retrievedAtIso: nowIso,
            summaryJson: JSON.stringify(json).slice(0, 7500),
          },
        };
      }
    }

    // ================= GEMINI / GROQ / COHERE / CUSTOM =================
    return {
      result: 'unsupported',
      usageRecords: [],
      costRecords: [],
      errorMessage: `${providerId} does not expose a historical usage/billing REST endpoint on standard API keys. Use the Universal AI Proxy or CSV import.`,
    };
  } catch (err) {
    return {
      result: 'failed',
      usageRecords: [],
      costRecords: [],
      errorMessage: redactSecrets(err instanceof Error ? err.message : 'Synchronization failed'),
    };
  }
}
