import crypto from 'crypto';
import express from 'express';
import { getAuth } from 'firebase-admin/auth';
import { PROVIDER_REGISTRY } from '../src/shared/providerRegistry';
import type { KeyType, SyncFrequency } from '../src/shared/types';
import { validateProviderCredential } from './connectors';
import {
  authenticateOtelIngestRequest,
  getOtelTokenMeta,
  handleLiveCliGatewayProxy,
  ingestOtlpLogsPayload,
  ingestOtlpMetricsPayload,
  issueOtelIngestToken,
  revokeOtelIngestToken,
} from './otel';
import { executeUniversalProxyRequest } from './proxy';
import {
  type AuthenticatedRequest,
  isAccessLockConfigured,
  redactSecrets,
  requireOwnerAuth,
  setAccessLockPasscode,
  verifyPasscodeAndIssueToken,
} from './security';
import { ensureAdminApp, getStorageMode } from './store';
import {
  drainPendingResults,
  removeServerSyncJob,
  runDueBackgroundSyncJobs,
  runSyncForCredential,
  upsertServerSyncJob,
} from './syncScheduler';
import {
  createCredential,
  deleteCredential,
  getDecryptedCredentialForServer,
  listMaskedCredentials,
  updateCredential,
} from './vault';

export function createApiApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Health & non-secret capability registry
  app.get('/api/health', async (_req, res) => {
    res.json({
      ok: true,
      service: 'ai-usage-intelligence',
      storageMode: getStorageMode(),
      accessLockConfigured: await isAccessLockConfigured(),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/registry', (_req, res) => {
    res.json({ providers: PROVIDER_REGISTRY });
  });

  // Vercel Cron endpoint for scheduled background provider syncs
  const handleCronSync = async (req: express.Request, res: express.Response) => {
    const expectedSecret = process.env.CRON_SECRET?.trim();
    if (!expectedSecret) {
      res.status(503).json({ error: 'CRON_SECRET is not configured on the server.' });
      return;
    }
    const authHeader = String(req.headers.authorization || '');
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    const provided = match ? match[1].trim() : '';

    const expectedBuf = Buffer.from(expectedSecret, 'utf8');
    const providedBuf = Buffer.from(provided, 'utf8');
    if (
      !provided ||
      providedBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(providedBuf, expectedBuf)
    ) {
      res.status(401).json({ error: 'Unauthorized cron invocation.' });
      return;
    }

    try {
      const summary = await runDueBackgroundSyncJobs();
      res.json({ ok: true, ...summary, timestamp: new Date().toISOString() });
    } catch (err) {
      res.status(500).json({
        error: redactSecrets(err instanceof Error ? err.message : 'Cron sync failed'),
      });
    }
  };

  app.get('/api/cron/sync', handleCronSync);
  app.post('/api/cron/sync', handleCronSync);

  // App-level Access Protection endpoints (verify Firebase token first, without lock check on unlock route)
  app.post('/api/auth/unlock', async (req, res) => {
    try {
      const authHeader = req.headers.authorization || '';
      const match = authHeader.match(/^Bearer\s+(.+)$/i);
      if (!match) {
        res.status(401).json({ error: 'Sign in with Google first.' });
        return;
      }
      const adminApp = ensureAdminApp();
      if (!adminApp) {
        res.status(503).json({ error: 'Authentication service is not configured.' });
        return;
      }
      const decoded = await getAuth(adminApp).verifyIdToken(match[1].trim());
      const passcode = String(req.body?.passcode || '');
      const lockToken = await verifyPasscodeAndIssueToken(decoded.uid, passcode);
      if (!lockToken) {
        res.status(403).json({ error: 'Invalid access passcode.' });
        return;
      }
      res.json({ lockToken });
    } catch (err) {
      res.status(401).json({ error: redactSecrets(err instanceof Error ? err.message : 'Unlock failed') });
    }
  });

  app.post('/api/auth/lock-config', requireOwnerAuth, async (req: AuthenticatedRequest, res) => {
    const enabled = Boolean(req.body?.enabled);
    const passcode = String(req.body?.passcode || '');
    if (enabled && passcode.length < 4) {
      res.status(400).json({ error: 'Passcode must be at least 4 characters.' });
      return;
    }
    await setAccessLockPasscode(req.user!.uid, passcode, enabled);
    const lockToken = enabled ? await verifyPasscodeAndIssueToken(req.user!.uid, passcode) : null;
    res.json({ enabled, lockToken });
  });

  // Credential Vault Endpoints (encrypted at rest; never returns plaintext keys)
  app.get('/api/credentials', requireOwnerAuth, async (req: AuthenticatedRequest, res) => {
    const items = await listMaskedCredentials(req.user!.uid);
    res.json({ credentials: items });
  });

  app.post('/api/credentials', requireOwnerAuth, async (req: AuthenticatedRequest, res) => {
    const providerId = String(req.body?.providerId || '').trim();
    const accountName = String(req.body?.accountName || '').trim();
    const apiKey = String(req.body?.apiKey || '').trim();
    const keyType = (req.body?.keyType || 'standard') as KeyType;
    const orgOrProjectId = req.body?.orgOrProjectId ? String(req.body.orgOrProjectId).trim() : undefined;
    const customBaseUrl = req.body?.customBaseUrl ? String(req.body.customBaseUrl).trim() : undefined;
    const syncFrequency = (req.body?.syncFrequency || '1h') as SyncFrequency;
    const validateNow = req.body?.validateNow !== false;

    if (!providerId || !accountName || !apiKey) {
      res.status(400).json({ error: 'providerId, accountName, and apiKey are required.' });
      return;
    }

    let status: 'valid' | 'invalid' | 'insufficient_scope' | 'unverified' = 'unverified';
    let validationMessage = 'Saved without live verification.';
    let detectedKeyType = keyType;

    if (validateNow) {
      const v = await validateProviderCredential({
        providerId,
        apiKey,
        keyType,
        orgOrProjectId,
        customBaseUrl,
      });
      status = v.status;
      validationMessage = v.message;
      if (v.detectedKeyType) detectedKeyType = v.detectedKeyType;
    }

    const created = await createCredential({
      ownerUid: req.user!.uid,
      providerId,
      accountName,
      apiKey,
      keyType: detectedKeyType,
      orgOrProjectId,
      customBaseUrl,
      status,
      lastValidatedIso: validateNow ? new Date().toISOString() : undefined,
    });

    await upsertServerSyncJob({
      ownerUid: req.user!.uid,
      accountId: created.id,
      credentialId: created.id,
      providerId,
      frequency: syncFrequency,
      enabled: syncFrequency !== 'manual' && status !== 'invalid',
    });

    res.status(201).json({
      credential: created,
      validationMessage,
    });
  });

  app.patch('/api/credentials/:id', requireOwnerAuth, async (req: AuthenticatedRequest, res) => {
    const id = req.params.id;
    const updated = await updateCredential(req.user!.uid, id, {
      accountName: req.body?.accountName,
      apiKey: req.body?.apiKey,
      keyType: req.body?.keyType,
      orgOrProjectId: req.body?.orgOrProjectId,
      customBaseUrl: req.body?.customBaseUrl,
      status: req.body?.status,
    });
    if (!updated) {
      res.status(404).json({ error: 'Credential not found.' });
      return;
    }
    res.json({ credential: updated });
  });

  app.post('/api/credentials/:id/validate', requireOwnerAuth, async (req: AuthenticatedRequest, res) => {
    const id = req.params.id;
    const vaulted = await getDecryptedCredentialForServer(req.user!.uid, id);
    if (!vaulted) {
      res.status(404).json({ error: 'Credential not found or revoked.' });
      return;
    }
    const v = await validateProviderCredential({
      providerId: vaulted.entry.providerId,
      apiKey: vaulted.secret,
      keyType: vaulted.entry.keyType,
      orgOrProjectId: vaulted.entry.orgOrProjectId,
      customBaseUrl: vaulted.entry.customBaseUrl,
    });
    const updated = await updateCredential(req.user!.uid, id, {
      status: v.status,
      keyType: v.detectedKeyType ?? vaulted.entry.keyType,
      lastValidatedIso: new Date().toISOString(),
    });
    res.json({ credential: updated, validation: v });
  });

  app.delete('/api/credentials/:id', requireOwnerAuth, async (req: AuthenticatedRequest, res) => {
    const id = req.params.id;
    const removed = await deleteCredential(req.user!.uid, id);
    await removeServerSyncJob(req.user!.uid, id);
    if (!removed) {
      res.status(404).json({ error: 'Credential not found.' });
      return;
    }
    res.json({ deleted: true });
  });

  // Synchronization Engine Endpoints
  app.post('/api/sync/:credentialId', requireOwnerAuth, async (req: AuthenticatedRequest, res) => {
    const credentialId = req.params.credentialId;
    const accountId = String(req.body?.accountId || credentialId);
    const frequency = (req.body?.frequency || '1h') as SyncFrequency;
    const lookbackDays = Math.min(90, Math.max(1, Number(req.body?.lookbackDays || 30)));

    const vaulted = await getDecryptedCredentialForServer(req.user!.uid, credentialId);
    if (!vaulted) {
      res.status(404).json({ error: 'Credential not found or revoked.' });
      return;
    }

    const result = await runSyncForCredential({
      ownerUid: req.user!.uid,
      accountId,
      credentialId,
      providerId: vaulted.entry.providerId,
      apiKey: vaulted.secret,
      keyType: vaulted.entry.keyType,
      orgOrProjectId: vaulted.entry.orgOrProjectId,
      frequency,
      lookbackDays,
    });

    res.json(result);
  });

  app.post('/api/sync-jobs', requireOwnerAuth, async (req: AuthenticatedRequest, res) => {
    const credentialId = String(req.body?.credentialId || '');
    const accountId = String(req.body?.accountId || credentialId);
    const providerId = String(req.body?.providerId || '');
    const frequency = (req.body?.frequency || '1h') as SyncFrequency;
    const enabled = Boolean(req.body?.enabled);

    if (!credentialId || !providerId) {
      res.status(400).json({ error: 'credentialId and providerId are required.' });
      return;
    }
    await upsertServerSyncJob({
      ownerUid: req.user!.uid,
      accountId,
      credentialId,
      providerId,
      frequency,
      enabled,
    });
    res.json({ ok: true });
  });

  app.get('/api/sync/pending', requireOwnerAuth, async (req: AuthenticatedRequest, res) => {
    const bundle = await drainPendingResults(req.user!.uid);
    res.json(bundle);
  });

  // Universal AI API Proxy Endpoint
  app.post('/api/proxy/chat', requireOwnerAuth, async (req: AuthenticatedRequest, res) => {
    const credentialId = String(req.body?.credentialId || '');
    const accountId = String(req.body?.accountId || credentialId);
    const model = String(req.body?.model || '');
    const prompt = String(req.body?.prompt || '');
    const detailedLogging = Boolean(req.body?.detailedLogging);
    const customPricing = req.body?.customPricing;

    if (!credentialId || !model || !prompt) {
      res.status(400).json({ error: 'credentialId, model, and prompt are required.' });
      return;
    }

    const output = await executeUniversalProxyRequest({
      ownerUid: req.user!.uid,
      credentialId,
      accountId,
      model,
      prompt,
      detailedLogging,
      customPricing,
    });

    res.status(output.ok ? 200 : 502).json(output);
  });

  // Live CLI Telemetry (Claude Code & OpenAI Codex CLI OTLP/HTTP JSON + Gateway)
  app.get('/api/otel/config', requireOwnerAuth, async (req: AuthenticatedRequest, res) => {
    res.json(await getOtelTokenMeta(req.user!.uid));
  });

  app.post('/api/otel/token', requireOwnerAuth, async (req: AuthenticatedRequest, res) => {
    const issued = await issueOtelIngestToken(req.user!.uid);
    res.status(201).json(issued);
  });

  app.delete('/api/otel/token', requireOwnerAuth, async (req: AuthenticatedRequest, res) => {
    const revoked = await revokeOtelIngestToken(req.user!.uid);
    res.json({ revoked });
  });

  app.post('/api/otel/v1/metrics', async (req, res) => {
    const ownerUid = await authenticateOtelIngestRequest(req);
    if (!ownerUid) {
      res.status(401).json({ error: 'Invalid or missing OTel ingest token.' });
      return;
    }
    const contentType = String(req.headers['content-type'] || '');
    if (contentType.includes('protobuf')) {
      res.status(415).json({
        error:
          'Protobuf OTLP is not supported on this collector. Set protocol to http/json (Claude Code) or json (Codex CLI).',
      });
      return;
    }
    const ingested = await ingestOtlpMetricsPayload(ownerUid, req.body);
    res.json({ partialSuccess: {}, ingestedRecords: ingested });
  });

  app.post('/api/otel/v1/logs', async (req, res) => {
    const ownerUid = await authenticateOtelIngestRequest(req);
    if (!ownerUid) {
      res.status(401).json({ error: 'Invalid or missing OTel ingest token.' });
      return;
    }
    const ingested = await ingestOtlpLogsPayload(ownerUid, req.body);
    res.json({ partialSuccess: {}, ingestedRecords: ingested });
  });

  app.post('/api/otel/v1/traces', async (req, res) => {
    const ownerUid = await authenticateOtelIngestRequest(req);
    if (!ownerUid) {
      res.status(401).json({ error: 'Invalid or missing OTel ingest token.' });
      return;
    }
    res.json({ partialSuccess: {} });
  });

  app.all('/api/gateway/openai/*', async (req, res) => {
    const ownerUid = await authenticateOtelIngestRequest(req);
    if (!ownerUid) {
      res.status(401).json({ error: 'Missing or invalid X-AIUI-Ingest-Token header.' });
      return;
    }
    await handleLiveCliGatewayProxy(req, res, 'openai', ownerUid);
  });

  app.all('/api/gateway/anthropic/*', async (req, res) => {
    const ownerUid = await authenticateOtelIngestRequest(req);
    if (!ownerUid) {
      res.status(401).json({ error: 'Missing or invalid X-AIUI-Ingest-Token header.' });
      return;
    }
    await handleLiveCliGatewayProxy(req, res, 'anthropic', ownerUid);
  });

  return app;
}
