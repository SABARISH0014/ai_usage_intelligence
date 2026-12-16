import crypto from 'crypto';
import type { Request, Response } from 'express';
import { PROVIDER_MAP } from '../src/shared/providerRegistry';
import type { ApiUsageRecord, CostRecord } from '../src/shared/types';
import { redactSecrets } from './security';
import { readStoreJson, writeStoreJson } from './store';
import { appendPendingResults } from './syncScheduler';

const TOKENS_STORE_KEY = 'otel_tokens';
const CURSORS_STORE_KEY = 'otel_cursors';

interface StoredOtelToken {
  ownerUid: string;
  tokenId: string;
  prefix: string;
  sha256Hash: string;
  createdAtIso: string;
  lastUsedIso?: string;
  eventsReceived: number;
}

interface OtelCursorMap {
  [key: string]: number;
}

export interface OtelTokenMeta {
  configured: boolean;
  prefix: string | null;
  createdAtIso: string | null;
  lastUsedIso: string | null;
  eventsReceived: number;
}

function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
}

async function loadTokens(): Promise<StoredOtelToken[]> {
  return readStoreJson<StoredOtelToken[]>(TOKENS_STORE_KEY, []);
}

async function saveTokens(tokens: StoredOtelToken[]): Promise<void> {
  await writeStoreJson(TOKENS_STORE_KEY, tokens);
}

async function loadCursors(): Promise<OtelCursorMap> {
  return readStoreJson<OtelCursorMap>(CURSORS_STORE_KEY, {});
}

async function saveCursors(cursors: OtelCursorMap): Promise<void> {
  await writeStoreJson(CURSORS_STORE_KEY, cursors);
}

export async function getOtelTokenMeta(ownerUid: string): Promise<OtelTokenMeta> {
  const found = (await loadTokens()).find((t) => t.ownerUid === ownerUid);
  if (!found) {
    return {
      configured: false,
      prefix: null,
      createdAtIso: null,
      lastUsedIso: null,
      eventsReceived: 0,
    };
  }
  return {
    configured: true,
    prefix: found.prefix,
    createdAtIso: found.createdAtIso,
    lastUsedIso: found.lastUsedIso ?? null,
    eventsReceived: found.eventsReceived ?? 0,
  };
}

export async function issueOtelIngestToken(ownerUid: string): Promise<{
  token: string;
  meta: OtelTokenMeta;
}> {
  const rawToken = `aiui_otel_${crypto.randomBytes(24).toString('hex')}`;
  const prefix = `${rawToken.slice(0, 14)}...${rawToken.slice(-4)}`;
  const nowIso = new Date().toISOString();

  const tokens = (await loadTokens()).filter((t) => t.ownerUid !== ownerUid);
  const record: StoredOtelToken = {
    ownerUid,
    tokenId: `otel_${crypto.randomBytes(6).toString('hex')}`,
    prefix,
    sha256Hash: hashToken(rawToken),
    createdAtIso: nowIso,
    eventsReceived: 0,
  };
  tokens.push(record);
  await saveTokens(tokens);

  return {
    token: rawToken,
    meta: await getOtelTokenMeta(ownerUid),
  };
}

export async function revokeOtelIngestToken(ownerUid: string): Promise<boolean> {
  const tokens = await loadTokens();
  const next = tokens.filter((t) => t.ownerUid !== ownerUid);
  if (next.length === tokens.length) return false;
  await saveTokens(next);
  return true;
}

export async function authenticateOtelIngestRequest(req: Request): Promise<string | null> {
  const customHeader = req.headers['x-aiui-ingest-token'];
  const authHeader = req.headers.authorization || '';
  const bearerMatch = typeof authHeader === 'string' ? authHeader.match(/^Bearer\s+(.+)$/i) : null;
  const xApiKey = req.headers['x-api-key'];

  const candidate =
    (typeof customHeader === 'string' && customHeader.trim()) ||
    (bearerMatch && bearerMatch[1].trim()) ||
    (typeof xApiKey === 'string' && xApiKey.trim()) ||
    '';

  if (!candidate || !candidate.startsWith('aiui_otel_')) return null;

  const candidateBuf = Buffer.from(hashToken(candidate), 'hex');
  const tokens = await loadTokens();
  for (const t of tokens) {
    const storedBuf = Buffer.from(t.sha256Hash, 'hex');
    if (
      candidateBuf.length === storedBuf.length &&
      crypto.timingSafeEqual(candidateBuf, storedBuf)
    ) {
      return t.ownerUid;
    }
  }
  return null;
}

async function touchTokenUsage(ownerUid: string, addedEvents: number): Promise<void> {
  const tokens = await loadTokens();
  const idx = tokens.findIndex((t) => t.ownerUid === ownerUid);
  if (idx >= 0) {
    tokens[idx].lastUsedIso = new Date().toISOString();
    tokens[idx].eventsReceived = (tokens[idx].eventsReceived ?? 0) + Math.max(1, addedEvents);
    await saveTokens(tokens);
  }
}

function estimateTokenCostUsd(params: {
  providerId: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
}): number {
  const cap = PROVIDER_MAP[params.providerId];
  const entry =
    cap?.defaultPricing.find((p) => p.model === params.model) ||
    cap?.defaultPricing.find((p) => params.model.includes(p.model) || p.model.includes(params.model)) ||
    cap?.defaultPricing[0];
  if (!entry) return 0;
  const uncachedInput = Math.max(0, params.inputTokens);
  const inputCost = (uncachedInput / 1_000_000) * entry.inputPricePerMillion;
  const outputCost = (params.outputTokens / 1_000_000) * entry.outputPricePerMillion;
  const cachedCost =
    (params.cachedTokens / 1_000_000) * (entry.cachedPricePerMillion ?? entry.inputPricePerMillion * 0.25);
  return Number((inputCost + outputCost + cachedCost).toFixed(6));
}

// Helpers to extract OTLP attribute maps
interface OtlpAttribute {
  key?: string;
  value?: {
    stringValue?: string;
    intValue?: string | number;
    doubleValue?: number;
    boolValue?: boolean;
  };
}

function attrsToMap(attrs?: OtlpAttribute[]): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  if (!Array.isArray(attrs)) return out;
  for (const a of attrs) {
    if (!a?.key || !a.value) continue;
    if (typeof a.value.stringValue === 'string') out[a.key] = a.value.stringValue;
    else if (a.value.intValue !== undefined) out[a.key] = Number(a.value.intValue);
    else if (typeof a.value.doubleValue === 'number') out[a.key] = a.value.doubleValue;
    else if (typeof a.value.boolValue === 'boolean') out[a.key] = a.value.boolValue;
  }
  return out;
}

function nanoToIso(ns?: string | number): string {
  if (!ns) return new Date().toISOString();
  const n = Number(ns);
  if (!Number.isFinite(n) || n <= 0) return new Date().toISOString();
  const ms = n > 1e14 ? Math.floor(n / 1_000_000) : n > 1e11 ? n : n * 1000;
  return new Date(ms).toISOString();
}

function detectToolSource(metricOrService: string): {
  providerId: string;
  accountId: string;
  dataSource: string;
  defaultModel: string;
} {
  const low = metricOrService.toLowerCase();
  if (low.includes('codex') || low.includes('openai')) {
    return {
      providerId: 'openai_api',
      accountId: 'otel_codex_cli',
      dataSource: 'Codex CLI (Live OTel)',
      defaultModel: 'gpt-5',
    };
  }
  return {
    providerId: 'anthropic_api',
    accountId: 'otel_claude_code',
    dataSource: 'Claude Code (Live OTel)',
    defaultModel: 'claude-sonnet-4-5',
  };
}

export async function ingestOtlpMetricsPayload(ownerUid: string, body: unknown): Promise<number> {
  const payload = body as {
    resourceMetrics?: Array<{
      resource?: { attributes?: OtlpAttribute[] };
      scopeMetrics?: Array<{
        metrics?: Array<{
          name?: string;
          sum?: {
            aggregationTemporality?: number;
            dataPoints?: Array<{
              attributes?: OtlpAttribute[];
              timeUnixNano?: string | number;
              asInt?: string | number;
              asDouble?: number;
            }>;
          };
        }>;
      }>;
    }>;
  };

  if (!Array.isArray(payload?.resourceMetrics)) return 0;

  const cursors = await loadCursors();
  let cursorsDirty = false;
  const usageRecords: ApiUsageRecord[] = [];
  const costRecords: CostRecord[] = [];

  interface Bucket {
    providerId: string;
    accountId: string;
    dataSource: string;
    model: string;
    dateIso: string;
    inputTokens: number;
    outputTokens: number;
    cachedTokens: number;
    reasoningTokens: number;
    costUsd: number;
    requests: number;
  }
  const buckets = new Map<string, Bucket>();

  for (const rm of payload.resourceMetrics) {
    const resAttrs = attrsToMap(rm.resource?.attributes);
    const serviceName = String(resAttrs['service.name'] || '');

    for (const sm of rm.scopeMetrics ?? []) {
      for (const m of sm.metrics ?? []) {
        const metricName = String(m.name || '');
        const isTokenMetric =
          metricName.includes('token') || metricName.includes('gen_ai.client.token.usage');
        const isCostMetric = metricName.includes('cost');
        if (!isTokenMetric && !isCostMetric) continue;

        const isCumulative = m.sum?.aggregationTemporality === 2;
        const tool = detectToolSource(`${serviceName} ${metricName}`);

        for (const dp of m.sum?.dataPoints ?? []) {
          const dpAttrs = attrsToMap(dp.attributes);
          const rawVal =
            dp.asDouble !== undefined
              ? Number(dp.asDouble)
              : dp.asInt !== undefined
                ? Number(dp.asInt)
                : 0;
          if (!Number.isFinite(rawVal) || rawVal <= 0) continue;

          const model = String(
            dpAttrs['model'] ||
              dpAttrs['gen_ai.request.model'] ||
              dpAttrs['gen_ai.response.model'] ||
              tool.defaultModel
          ).slice(0, 120);
          const tokenType = String(
            dpAttrs['type'] || dpAttrs['token.type'] || dpAttrs['gen_ai.token.type'] || 'input'
          ).toLowerCase();
          const sessionId = String(dpAttrs['session.id'] || dpAttrs['conversation.id'] || 'default');

          let delta = rawVal;
          if (isCumulative) {
            const cursorKey = `${ownerUid}:${tool.accountId}:${metricName}:${sessionId}:${model}:${tokenType}`;
            const prev = cursors[cursorKey] ?? 0;
            delta = rawVal >= prev ? rawVal - prev : rawVal;
            cursors[cursorKey] = rawVal;
            cursorsDirty = true;
          }
          if (delta <= 0) continue;

          const dateIso = nanoToIso(dp.timeUnixNano);
          const bucketKey = `${tool.accountId}:${model}:${dateIso.slice(0, 16)}`;
          const b = buckets.get(bucketKey) ?? {
            providerId: tool.providerId,
            accountId: tool.accountId,
            dataSource: tool.dataSource,
            model,
            dateIso,
            inputTokens: 0,
            outputTokens: 0,
            cachedTokens: 0,
            reasoningTokens: 0,
            costUsd: 0,
            requests: 1,
          };

          if (isCostMetric) {
            b.costUsd += delta;
          } else {
            if (tokenType.includes('output')) {
              b.outputTokens += Math.round(delta);
            } else if (tokenType.includes('cache') || tokenType.includes('cached')) {
              b.cachedTokens += Math.round(delta);
            } else if (tokenType.includes('reason')) {
              b.reasoningTokens += Math.round(delta);
            } else {
              b.inputTokens += Math.round(delta);
            }
          }
          buckets.set(bucketKey, b);
        }
      }
    }
  }

  if (cursorsDirty) await saveCursors(cursors);

  const nowIso = new Date().toISOString();
  for (const b of buckets.values()) {
    const totalTokens = b.inputTokens + b.outputTokens + b.cachedTokens + b.reasoningTokens;
    if (totalTokens <= 0 && b.costUsd <= 0) continue;
    const computedCost =
      b.costUsd > 0
        ? Number(b.costUsd.toFixed(6))
        : estimateTokenCostUsd({
            providerId: b.providerId,
            model: b.model,
            inputTokens: b.inputTokens,
            outputTokens: b.outputTokens,
            cachedTokens: b.cachedTokens,
          });
    const uidHex = crypto.randomBytes(6).toString('hex');
    const sourceRecordId = `otel_${b.accountId}_${Date.now()}_${uidHex}`;

    usageRecords.push({
      id: `u_${sourceRecordId}`,
      ownerId: ownerUid,
      accountId: b.accountId,
      providerId: b.providerId,
      model: b.model,
      sourceRecordId,
      reportingPeriod: b.dateIso.slice(0, 10),
      dateIso: b.dateIso,
      requests: b.requests,
      inputTokens: b.inputTokens,
      outputTokens: b.outputTokens,
      cachedTokens: b.cachedTokens || undefined,
      reasoningTokens: b.reasoningTokens || undefined,
      totalTokens,
      costUsd: computedCost,
      costType: 'estimated_token_cost',
      dataSource: b.dataSource,
      verificationStatus: 'locally_calculated',
      retrievedAtIso: nowIso,
    });

    if (computedCost > 0) {
      costRecords.push({
        id: `c_${sourceRecordId}`,
        ownerId: ownerUid,
        providerId: b.providerId,
        category: 'api',
        model: b.model,
        amount: computedCost,
        currency: 'USD',
        dateIso: b.dateIso,
        costType: 'estimated_token_cost',
        sourceRecordId,
        verificationStatus: 'locally_calculated',
      });
    }
  }

  if (usageRecords.length > 0) {
    await appendPendingResults(ownerUid, { usageRecords, costRecords });
    await touchTokenUsage(ownerUid, usageRecords.length);
  }
  return usageRecords.length;
}

export async function ingestOtlpLogsPayload(ownerUid: string, body: unknown): Promise<number> {
  const payload = body as {
    resourceLogs?: Array<{
      resource?: { attributes?: OtlpAttribute[] };
      scopeLogs?: Array<{
        logRecords?: Array<{
          timeUnixNano?: string | number;
          attributes?: OtlpAttribute[];
          body?: { stringValue?: string };
        }>;
      }>;
    }>;
  };
  if (!Array.isArray(payload?.resourceLogs)) return 0;

  const usageRecords: ApiUsageRecord[] = [];
  const costRecords: CostRecord[] = [];
  const nowIso = new Date().toISOString();

  for (const rl of payload.resourceLogs) {
    const resAttrs = attrsToMap(rl.resource?.attributes);
    const serviceName = String(resAttrs['service.name'] || '');

    for (const sl of rl.scopeLogs ?? []) {
      for (const lr of sl.logRecords ?? []) {
        const attrs = attrsToMap(lr.attributes);
        const eventName = String(attrs['event.name'] || lr.body?.stringValue || '');
        const inputTokens = Number(attrs['input_tokens'] || attrs['gen_ai.usage.input_tokens'] || 0);
        const outputTokens = Number(attrs['output_tokens'] || attrs['gen_ai.usage.output_tokens'] || 0);
        const cachedTokens = Number(
          attrs['cache_read_tokens'] || attrs['cached_input_tokens'] || attrs['cached_tokens'] || 0
        );
        const reasoningTokens = Number(attrs['reasoning_tokens'] || 0);
        const totalTokens = inputTokens + outputTokens + cachedTokens + reasoningTokens;
        if (totalTokens <= 0) continue;

        const tool = detectToolSource(`${serviceName} ${eventName}`);
        const model = String(attrs['model'] || tool.defaultModel).slice(0, 120);
        const explicitCost = Number(attrs['cost_usd'] || 0);
        const costUsd =
          explicitCost > 0
            ? explicitCost
            : estimateTokenCostUsd({
                providerId: tool.providerId,
                model,
                inputTokens,
                outputTokens,
                cachedTokens,
              });
        const durationMs = Number(attrs['duration_ms'] || 0) || undefined;
        const dateIso = nanoToIso(lr.timeUnixNano);
        const sourceRecordId = `otellog_${tool.accountId}_${Date.now()}_${crypto.randomBytes(5).toString('hex')}`;

        usageRecords.push({
          id: `u_${sourceRecordId}`,
          ownerId: ownerUid,
          accountId: tool.accountId,
          providerId: tool.providerId,
          model,
          sourceRecordId,
          reportingPeriod: dateIso.slice(0, 10),
          dateIso,
          requests: 1,
          inputTokens,
          outputTokens,
          cachedTokens: cachedTokens || undefined,
          reasoningTokens: reasoningTokens || undefined,
          totalTokens,
          avgLatencyMs: durationMs,
          costUsd,
          costType: 'estimated_token_cost',
          dataSource: tool.dataSource,
          verificationStatus: 'locally_calculated',
          retrievedAtIso: nowIso,
        });

        if (costUsd > 0) {
          costRecords.push({
            id: `c_${sourceRecordId}`,
            ownerId: ownerUid,
            providerId: tool.providerId,
            category: 'api',
            model,
            amount: costUsd,
            currency: 'USD',
            dateIso,
            costType: 'estimated_token_cost',
            sourceRecordId,
            verificationStatus: 'locally_calculated',
          });
        }
      }
    }
  }

  if (usageRecords.length > 0) {
    await appendPendingResults(ownerUid, { usageRecords, costRecords });
    await touchTokenUsage(ownerUid, usageRecords.length);
  }
  return usageRecords.length;
}

// Live Gateway Proxy for OPENAI_BASE_URL and ANTHROPIC_BASE_URL (uses caller's API key header + X-AIUI-Ingest-Token)
export async function handleLiveCliGatewayProxy(
  req: Request,
  res: Response,
  vendor: 'openai' | 'anthropic',
  ownerUid: string
) {
  const subPath = req.params[0] || '';
  const base = vendor === 'openai' ? 'https://api.openai.com' : 'https://api.anthropic.com';
  const normalizedPath = subPath.startsWith('/') ? subPath : `/${subPath}`;
  const qIdx = req.originalUrl.indexOf('?');
  const search = qIdx >= 0 ? req.originalUrl.slice(qIdx) : '';
  const parsedTarget = new URL(`${base}${normalizedPath}${search}`);
  if (parsedTarget.origin !== base) {
    res.status(400).json({ error: 'Invalid upstream gateway path.' });
    return;
  }
  const targetUrl = parsedTarget.toString();

  const forwardHeaders: Record<string, string> = {
    'content-type': 'application/json',
  };
  if (typeof req.headers.authorization === 'string' && !req.headers.authorization.includes('aiui_otel_')) {
    forwardHeaders.authorization = req.headers.authorization;
  }
  if (typeof req.headers['x-api-key'] === 'string') {
    forwardHeaders['x-api-key'] = req.headers['x-api-key'];
  }
  if (typeof req.headers['anthropic-version'] === 'string') {
    forwardHeaders['anthropic-version'] = req.headers['anthropic-version'];
  }
  if (typeof req.headers['anthropic-beta'] === 'string') {
    forwardHeaders['anthropic-beta'] = req.headers['anthropic-beta'];
  }

  const startedAt = Date.now();
  try {
    const upstream = await fetch(targetUrl, {
      method: req.method,
      headers: forwardHeaders,
      body:
        req.method !== 'GET' && req.method !== 'HEAD' ? JSON.stringify(req.body ?? {}) : undefined,
      signal: AbortSignal.timeout(120_000),
    });

    const contentType = upstream.headers.get('content-type') || 'application/json';
    res.status(upstream.status);
    res.setHeader('content-type', contentType);

    const requestModel = String(
      (req.body as { model?: string })?.model || (vendor === 'openai' ? 'gpt-5' : 'claude-sonnet-4-5')
    );
    const providerId = vendor === 'openai' ? 'openai_api' : 'anthropic_api';
    const accountId = vendor === 'openai' ? 'gateway_codex_cli' : 'gateway_claude_code';
    const dataSource = vendor === 'openai' ? 'Codex / OpenAI Gateway' : 'Claude Code / Anthropic Gateway';

    if (contentType.includes('text/event-stream') && upstream.body) {
      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let inputTokens = 0;
      let outputTokens = 0;
      let cachedTokens = 0;
      let reasoningTokens = 0;
      let responseModel = requestModel;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(value);
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr || jsonStr === '[DONE]') continue;
          try {
            const ev = JSON.parse(jsonStr) as Record<string, unknown>;
            if (typeof ev.model === 'string') responseModel = ev.model;
            const usage =
              (ev.usage as Record<string, unknown> | undefined) ||
              ((ev.response as Record<string, unknown> | undefined)?.usage as Record<string, unknown> | undefined) ||
              ((ev.message as Record<string, unknown> | undefined)?.usage as Record<string, unknown> | undefined);
            if (usage) {
              inputTokens = Math.max(inputTokens, Number(usage.input_tokens || usage.prompt_tokens || 0));
              outputTokens = Math.max(outputTokens, Number(usage.output_tokens || usage.completion_tokens || 0));
              cachedTokens = Math.max(
                cachedTokens,
                Number(
                  usage.cache_read_input_tokens ||
                    (usage.input_tokens_details as { cached_tokens?: number } | undefined)?.cached_tokens ||
                    (usage.prompt_tokens_details as { cached_tokens?: number } | undefined)?.cached_tokens ||
                    0
                )
              );
              reasoningTokens = Math.max(
                reasoningTokens,
                Number(
                  (usage.output_tokens_details as { reasoning_tokens?: number } | undefined)?.reasoning_tokens ||
                    (usage.completion_tokens_details as { reasoning_tokens?: number } | undefined)?.reasoning_tokens ||
                    0
                )
              );
            }
          } catch {
            // ignore non-JSON SSE chunks
          }
        }
      }
      res.end();

      const totalTokens = inputTokens + outputTokens + cachedTokens + reasoningTokens;
      if (totalTokens > 0) {
        await recordGatewayUsage({
          ownerUid,
          providerId,
          accountId,
          dataSource,
          model: responseModel,
          inputTokens,
          outputTokens,
          cachedTokens,
          reasoningTokens,
          durationMs: Date.now() - startedAt,
        });
      }
      return;
    }

    const text = await upstream.text();
    res.send(text);

    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const usage = parsed.usage as Record<string, unknown> | undefined;
      if (usage) {
        const inputTokens = Number(usage.input_tokens || usage.prompt_tokens || 0);
        const outputTokens = Number(usage.output_tokens || usage.completion_tokens || 0);
        const cachedTokens = Number(
          usage.cache_read_input_tokens ||
            (usage.input_tokens_details as { cached_tokens?: number } | undefined)?.cached_tokens ||
            0
        );
        const reasoningTokens = Number(
          (usage.output_tokens_details as { reasoning_tokens?: number } | undefined)?.reasoning_tokens || 0
        );
        const totalTokens = inputTokens + outputTokens + cachedTokens + reasoningTokens;
        if (totalTokens > 0) {
          await recordGatewayUsage({
            ownerUid,
            providerId,
            accountId,
            dataSource,
            model: typeof parsed.model === 'string' ? parsed.model : requestModel,
            inputTokens,
            outputTokens,
            cachedTokens,
            reasoningTokens,
            durationMs: Date.now() - startedAt,
          });
        }
      }
    } catch {
      // non-JSON response
    }
  } catch (err) {
    res.status(502).json({
      error: redactSecrets(err instanceof Error ? err.message : 'Upstream gateway request failed'),
    });
  }
}

async function recordGatewayUsage(params: {
  ownerUid: string;
  providerId: string;
  accountId: string;
  dataSource: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  reasoningTokens: number;
  durationMs: number;
}): Promise<void> {
  const nowIso = new Date().toISOString();
  const totalTokens =
    params.inputTokens + params.outputTokens + params.cachedTokens + params.reasoningTokens;
  const costUsd = estimateTokenCostUsd({
    providerId: params.providerId,
    model: params.model,
    inputTokens: params.inputTokens,
    outputTokens: params.outputTokens,
    cachedTokens: params.cachedTokens,
  });
  const sourceRecordId = `gw_${params.accountId}_${Date.now()}_${crypto.randomBytes(5).toString('hex')}`;

  await appendPendingResults(params.ownerUid, {
    usageRecords: [
      {
        id: `u_${sourceRecordId}`,
        ownerId: params.ownerUid,
        accountId: params.accountId,
        providerId: params.providerId,
        model: params.model.slice(0, 120),
        sourceRecordId,
        reportingPeriod: nowIso.slice(0, 10),
        dateIso: nowIso,
        requests: 1,
        inputTokens: params.inputTokens,
        outputTokens: params.outputTokens,
        cachedTokens: params.cachedTokens || undefined,
        reasoningTokens: params.reasoningTokens || undefined,
        totalTokens,
        avgLatencyMs: params.durationMs,
        costUsd,
        costType: 'estimated_token_cost',
        dataSource: params.dataSource,
        verificationStatus: 'locally_calculated',
        retrievedAtIso: nowIso,
      },
    ],
    costRecords:
      costUsd > 0
        ? [
            {
              id: `c_${sourceRecordId}`,
              ownerId: params.ownerUid,
              providerId: params.providerId,
              category: 'api',
              model: params.model.slice(0, 120),
              amount: costUsd,
              currency: 'USD',
              dateIso: nowIso,
              costType: 'estimated_token_cost',
              sourceRecordId,
              verificationStatus: 'locally_calculated',
            },
          ]
        : [],
  });
  await touchTokenUsage(params.ownerUid, 1);
}
