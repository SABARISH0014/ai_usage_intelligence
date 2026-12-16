import { PROVIDER_MAP } from '../src/shared/providerRegistry';
import type { ApiRequestLogRecord } from '../src/shared/types';
import { isSafeExternalUrl, redactSecrets } from './security';
import { getDecryptedCredentialForServer } from './vault';

export interface ProxyChatRequest {
  ownerUid: string;
  credentialId: string;
  accountId: string;
  model: string;
  prompt: string;
  detailedLogging?: boolean;
  customPricing?: { inputPerM: number; outputPerM: number; cachedPerM?: number };
}

export interface ProxyChatResponse {
  ok: boolean;
  replyText?: string;
  log: Omit<ApiRequestLogRecord, 'id'>;
  error?: string;
}

function estimateCost(
  providerId: string,
  model: string,
  inputTokens: number,
  outputTokens: number,
  cachedTokens: number,
  customPricing?: { inputPerM: number; outputPerM: number; cachedPerM?: number }
): number {
  const provider = PROVIDER_MAP[providerId];
  const matched = provider?.defaultPricing.find((p) => p.model === model) ?? provider?.defaultPricing[0];
  const inPrice = customPricing?.inputPerM ?? matched?.inputPricePerMillion ?? 1.0;
  const outPrice = customPricing?.outputPerM ?? matched?.outputPricePerMillion ?? 3.0;
  const cachedPrice = customPricing?.cachedPerM ?? matched?.cachedPricePerMillion ?? inPrice * 0.5;
  const uncachedIn = Math.max(0, inputTokens - cachedTokens);
  const usd = (uncachedIn * inPrice + cachedTokens * cachedPrice + outputTokens * outPrice) / 1_000_000;
  return Number(usd.toFixed(6));
}

export async function executeUniversalProxyRequest(req: ProxyChatRequest): Promise<ProxyChatResponse> {
  const startedAt = Date.now();
  const timestampIso = new Date(startedAt).toISOString();
  const vaulted = await getDecryptedCredentialForServer(req.ownerUid, req.credentialId);

  if (!vaulted) {
    return {
      ok: false,
      error: 'Credential not found or revoked in server vault.',
      log: {
        ownerId: req.ownerUid,
        accountId: req.accountId,
        providerId: 'unknown',
        model: req.model,
        timestampIso,
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        durationMs: Date.now() - startedAt,
        status: 'error',
        costUsd: 0,
        errorMessage: 'Credential not found or revoked.',
        detailedLogged: Boolean(req.detailedLogging),
      },
    };
  }

  const { entry, secret } = vaulted;
  const providerId = entry.providerId;

  try {
    let inputTokens = 0;
    let outputTokens = 0;
    let cachedTokens = 0;
    let replyText = '';

    if (providerId === 'anthropic_api') {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'x-api-key': secret,
          'anthropic-version': '2023-06-01',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: req.model,
          max_tokens: 512,
          messages: [{ role: 'user', content: req.prompt }],
        }),
        signal: AbortSignal.timeout(30000),
      });
      const json = (await res.json()) as {
        content?: Array<{ text?: string }>;
        usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number };
        error?: { message?: string };
      };
      if (!res.ok) throw new Error(json.error?.message || `Anthropic error ${res.status}`);
      replyText = json.content?.map((c) => c.text || '').join('') || '';
      inputTokens = json.usage?.input_tokens ?? 0;
      outputTokens = json.usage?.output_tokens ?? 0;
      cachedTokens = json.usage?.cache_read_input_tokens ?? 0;
    } else if (providerId === 'gemini_api') {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(req.model)}:generateContent`,
        {
          method: 'POST',
          headers: {
            'x-goog-api-key': secret,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: req.prompt }] }],
          }),
          signal: AbortSignal.timeout(30000),
        }
      );
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        usageMetadata?: {
          promptTokenCount?: number;
          candidatesTokenCount?: number;
          cachedContentTokenCount?: number;
        };
        error?: { message?: string };
      };
      if (!res.ok) throw new Error(json.error?.message || `Gemini error ${res.status}`);
      replyText = json.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
      inputTokens = json.usageMetadata?.promptTokenCount ?? 0;
      outputTokens = json.usageMetadata?.candidatesTokenCount ?? 0;
      cachedTokens = json.usageMetadata?.cachedContentTokenCount ?? 0;
    } else if (providerId === 'cohere') {
      const res = await fetch('https://api.cohere.com/v2/chat', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secret}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: req.model,
          messages: [{ role: 'user', content: req.prompt }],
        }),
        signal: AbortSignal.timeout(30000),
      });
      const json = (await res.json()) as {
        message?: { content?: Array<{ text?: string }> };
        usage?: { tokens?: { input_tokens?: number; output_tokens?: number } };
        message_error?: string;
      };
      if (!res.ok) throw new Error(json.message_error || `Cohere error ${res.status}`);
      replyText = json.message?.content?.map((c) => c.text || '').join('') || '';
      inputTokens = json.usage?.tokens?.input_tokens ?? 0;
      outputTokens = json.usage?.tokens?.output_tokens ?? 0;
    } else {
      // OpenAI-compatible chat/completions endpoints
      const baseMap: Record<string, string> = {
        openai_api: 'https://api.openai.com/v1/chat/completions',
        openrouter: 'https://openrouter.ai/api/v1/chat/completions',
        deepseek: 'https://api.deepseek.com/chat/completions',
        groq: 'https://api.groq.com/openai/v1/chat/completions',
        mistral: 'https://api.mistral.ai/v1/chat/completions',
        xai_api: 'https://api.x.ai/v1/chat/completions',
      };
      let endpoint = baseMap[providerId];
      if (providerId === 'custom_api') {
        if (!entry.customBaseUrl || !isSafeExternalUrl(entry.customBaseUrl)) {
          throw new Error('Invalid custom endpoint URL');
        }
        endpoint = `${entry.customBaseUrl.replace(/\/+$/, '')}/chat/completions`;
      }
      if (!endpoint) throw new Error(`Proxy forwarding unsupported for provider ${providerId}`);

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secret}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: req.model,
          messages: [{ role: 'user', content: req.prompt }],
        }),
        signal: AbortSignal.timeout(30000),
      });
      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: {
          prompt_tokens?: number;
          completion_tokens?: number;
          prompt_tokens_details?: { cached_tokens?: number };
        };
        error?: { message?: string };
      };
      if (!res.ok) throw new Error(json.error?.message || `Upstream error ${res.status}`);
      replyText = json.choices?.[0]?.message?.content || '';
      inputTokens = json.usage?.prompt_tokens ?? 0;
      outputTokens = json.usage?.completion_tokens ?? 0;
      cachedTokens = json.usage?.prompt_tokens_details?.cached_tokens ?? 0;
    }

    const totalTokens = inputTokens + outputTokens;
    const durationMs = Date.now() - startedAt;
    const costUsd = estimateCost(providerId, req.model, inputTokens, outputTokens, cachedTokens, req.customPricing);

    return {
      ok: true,
      replyText,
      log: {
        ownerId: req.ownerUid,
        accountId: req.accountId,
        providerId,
        model: req.model,
        timestampIso,
        inputTokens,
        outputTokens,
        cachedTokens,
        totalTokens,
        durationMs,
        status: 'success',
        costUsd,
        detailedLogged: Boolean(req.detailedLogging),
      },
    };
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    const safeMsg = redactSecrets(err instanceof Error ? err.message : 'Proxy request failed').slice(0, 380);
    return {
      ok: false,
      error: safeMsg,
      log: {
        ownerId: req.ownerUid,
        accountId: req.accountId,
        providerId,
        model: req.model,
        timestampIso,
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        durationMs,
        status: 'error',
        costUsd: 0,
        errorMessage: safeMsg,
        detailedLogged: Boolean(req.detailedLogging),
      },
    };
  }
}
