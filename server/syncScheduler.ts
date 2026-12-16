import crypto from 'crypto';
import type {
  ApiUsageRecord,
  CostRecord,
  SyncFrequency,
  SyncHistoryRecord,
  UsageSnapshotRecord,
} from '../src/shared/types';
import { syncProviderUsage } from './connectors';
import { readStoreJson, writeStoreJson } from './store';
import { listAllActiveVaultEntriesForScheduler } from './vault';

const JOBS_STORE_KEY = 'sync_jobs';
const PENDING_STORE_KEY = 'sync_pending';

export interface ServerSyncJob {
  ownerUid: string;
  accountId: string;
  credentialId: string;
  providerId: string;
  frequency: SyncFrequency;
  enabled: boolean;
  lastRunIso?: string;
  nextRunIso?: string;
}

interface PendingSyncBundle {
  ownerUid: string;
  usageRecords: ApiUsageRecord[];
  costRecords: CostRecord[];
  snapshots: UsageSnapshotRecord[];
  history: SyncHistoryRecord[];
  accountBalances: Array<{
    credentialId: string;
    balanceAmount?: number;
    balanceCurrency?: string;
    lastSyncIso: string;
    lastSyncStatus: string;
  }>;
}

export function computeNextRunIso(frequency: SyncFrequency, fromMs = Date.now()): string | undefined {
  const mins: Record<SyncFrequency, number | null> = {
    '15m': 15,
    '30m': 30,
    '1h': 60,
    '6h': 360,
    daily: 1440,
    manual: null,
  };
  const m = mins[frequency];
  if (!m) return undefined;
  return new Date(fromMs + m * 60_000).toISOString();
}

export async function loadJobs(): Promise<ServerSyncJob[]> {
  return readStoreJson<ServerSyncJob[]>(JOBS_STORE_KEY, []);
}

async function saveJobs(jobs: ServerSyncJob[]): Promise<void> {
  await writeStoreJson(JOBS_STORE_KEY, jobs);
}

export async function upsertServerSyncJob(job: ServerSyncJob): Promise<void> {
  const jobs = await loadJobs();
  const idx = jobs.findIndex(
    (j) => j.ownerUid === job.ownerUid && j.credentialId === job.credentialId
  );
  const nextRunIso = job.enabled ? job.nextRunIso ?? computeNextRunIso(job.frequency) : undefined;
  const updated: ServerSyncJob = { ...job, nextRunIso };
  if (idx >= 0) jobs[idx] = updated;
  else jobs.push(updated);
  await saveJobs(jobs);
}

export async function removeServerSyncJob(ownerUid: string, credentialId: string): Promise<void> {
  const jobs = (await loadJobs()).filter(
    (j) => !(j.ownerUid === ownerUid && j.credentialId === credentialId)
  );
  await saveJobs(jobs);
}

async function loadPendingAll(): Promise<Record<string, PendingSyncBundle>> {
  return readStoreJson<Record<string, PendingSyncBundle>>(PENDING_STORE_KEY, {});
}

async function savePendingAll(all: Record<string, PendingSyncBundle>): Promise<void> {
  await writeStoreJson(PENDING_STORE_KEY, all);
}

export async function appendPendingResults(
  ownerUid: string,
  bundle: Partial<PendingSyncBundle>
): Promise<void> {
  const all = await loadPendingAll();
  const current: PendingSyncBundle = all[ownerUid] ?? {
    ownerUid,
    usageRecords: [],
    costRecords: [],
    snapshots: [],
    history: [],
    accountBalances: [],
  };

  if (bundle.usageRecords) {
    const existingIds = new Set(current.usageRecords.map((r) => r.sourceRecordId));
    for (const r of bundle.usageRecords) {
      if (!existingIds.has(r.sourceRecordId)) {
        current.usageRecords.push(r);
        existingIds.add(r.sourceRecordId);
      }
    }
  }
  if (bundle.costRecords) {
    const existingCostIds = new Set(current.costRecords.map((r) => r.sourceRecordId).filter(Boolean));
    for (const c of bundle.costRecords) {
      if (!c.sourceRecordId || !existingCostIds.has(c.sourceRecordId)) {
        current.costRecords.push(c);
        if (c.sourceRecordId) existingCostIds.add(c.sourceRecordId);
      }
    }
  }
  if (bundle.snapshots) current.snapshots.push(...bundle.snapshots.slice(-30));
  if (bundle.history) current.history.push(...bundle.history.slice(-50));
  if (bundle.accountBalances) current.accountBalances.push(...bundle.accountBalances);

  all[ownerUid] = current;
  await savePendingAll(all);
}

export async function drainPendingResults(ownerUid: string): Promise<PendingSyncBundle> {
  const all = await loadPendingAll();
  const bundle = all[ownerUid] ?? {
    ownerUid,
    usageRecords: [],
    costRecords: [],
    snapshots: [],
    history: [],
    accountBalances: [],
  };
  if (all[ownerUid]) {
    delete all[ownerUid];
    await savePendingAll(all);
  }
  return bundle;
}

export async function runSyncForCredential(params: {
  ownerUid: string;
  accountId: string;
  credentialId: string;
  providerId: string;
  apiKey: string;
  keyType: 'admin' | 'standard' | 'management' | 'oauth';
  orgOrProjectId?: string;
  frequency: SyncFrequency;
  lookbackDays?: number;
}) {
  const startedMs = Date.now();
  const startedAtIso = new Date(startedMs).toISOString();
  const out = await syncProviderUsage({
    ownerId: params.ownerUid,
    accountId: params.accountId,
    providerId: params.providerId,
    apiKey: params.apiKey,
    keyType: params.keyType,
    orgOrProjectId: params.orgOrProjectId,
    lookbackDays: params.lookbackDays ?? 30,
  });

  const durationMs = Date.now() - startedMs;
  const nextSyncIso = computeNextRunIso(params.frequency);

  const usageRecords: ApiUsageRecord[] = out.usageRecords.map((u) => ({
    ...u,
    id: `sync_${crypto.randomBytes(6).toString('hex')}`,
  }));
  const costRecords: CostRecord[] = out.costRecords.map((c) => ({
    ...c,
    id: `cost_${crypto.randomBytes(6).toString('hex')}`,
  }));
  const snapshots: UsageSnapshotRecord[] = out.snapshot
    ? [{ ...out.snapshot, id: `snap_${crypto.randomBytes(6).toString('hex')}` }]
    : [];

  const historyRecord: SyncHistoryRecord = {
    id: `hist_${crypto.randomBytes(6).toString('hex')}`,
    ownerId: params.ownerUid,
    providerId: params.providerId,
    accountId: params.accountId,
    startedAtIso,
    durationMs,
    recordsRetrieved: usageRecords.length + costRecords.length,
    result: out.result,
    errorMessage: out.errorMessage,
    nextSyncIso,
  };

  // Update server job metadata
  const jobs = await loadJobs();
  const jobIdx = jobs.findIndex(
    (j) => j.ownerUid === params.ownerUid && j.credentialId === params.credentialId
  );
  if (jobIdx >= 0) {
    jobs[jobIdx].lastRunIso = startedAtIso;
    jobs[jobIdx].nextRunIso = nextSyncIso;
    await saveJobs(jobs);
  }

  return {
    historyRecord,
    usageRecords,
    costRecords,
    snapshots,
    balanceAmount: out.balanceAmount,
    balanceCurrency: out.balanceCurrency,
    result: out.result,
    errorMessage: out.errorMessage,
  };
}

export async function runDueBackgroundSyncJobs(): Promise<{ checked: number; ran: number }> {
  const jobs = await loadJobs();
  const now = Date.now();
  const activeEntries = await listAllActiveVaultEntriesForScheduler();
  const entryByCred = new Map(activeEntries.map((a) => [a.entry.id, a]));
  let ran = 0;

  for (const job of jobs) {
    if (!job.enabled || job.frequency === 'manual' || !job.nextRunIso) continue;
    if (new Date(job.nextRunIso).getTime() > now) continue;

    const vaulted = entryByCred.get(job.credentialId);
    if (!vaulted) continue;

    const runResult = await runSyncForCredential({
      ownerUid: job.ownerUid,
      accountId: job.accountId,
      credentialId: job.credentialId,
      providerId: job.providerId,
      apiKey: vaulted.secret,
      keyType: vaulted.entry.keyType,
      orgOrProjectId: vaulted.entry.orgOrProjectId,
      frequency: job.frequency,
      lookbackDays: 7,
    });

    await appendPendingResults(job.ownerUid, {
      usageRecords: runResult.usageRecords,
      costRecords: runResult.costRecords,
      snapshots: runResult.snapshots,
      history: [runResult.historyRecord],
      accountBalances: [
        {
          credentialId: job.credentialId,
          balanceAmount: runResult.balanceAmount,
          balanceCurrency: runResult.balanceCurrency,
          lastSyncIso: runResult.historyRecord.startedAtIso,
          lastSyncStatus: runResult.result,
        },
      ],
    });
    ran++;
  }

  return { checked: jobs.length, ran };
}

let schedulerStarted = false;

export function startBackgroundSyncScheduler() {
  if (schedulerStarted || process.env.VERCEL === '1') return;
  schedulerStarted = true;

  setInterval(async () => {
    try {
      await runDueBackgroundSyncJobs();
    } catch (err) {
      console.error('Background sync tick error:', err instanceof Error ? err.message : String(err));
    }
  }, 60_000);
}
