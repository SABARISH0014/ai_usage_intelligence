import fs from 'fs';
import path from 'path';
import { getApp, getApps, initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

export type StorageMode = 'redis' | 'firestore_admin' | 'local_disk' | 'ephemeral_tmp';

const IS_VERCEL = process.env.VERCEL === '1';
const LOCAL_DATA_DIR = IS_VERCEL
  ? path.join('/tmp', 'aiui_data')
  : path.resolve(process.cwd(), '.data');

function getRedisCredentials(): { url: string; token: string } | null {
  const url =
    process.env.UPSTASH_REDIS_REST_URL?.trim() ||
    process.env.KV_REST_API_URL?.trim() ||
    '';
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN?.trim() ||
    process.env.KV_REST_API_TOKEN?.trim() ||
    '';
  if (url && token) return { url: url.replace(/\/+$/, ''), token };
  return null;
}

let cachedServiceAccount: Record<string, unknown> | null | undefined;

export function getServiceAccountConfig(): Record<string, unknown> | null {
  if (cachedServiceAccount !== undefined) return cachedServiceAccount;
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) {
    cachedServiceAccount = null;
    return null;
  }
  try {
    cachedServiceAccount = JSON.parse(raw) as Record<string, unknown>;
    return cachedServiceAccount;
  } catch {
    cachedServiceAccount = null;
    return null;
  }
}

export function ensureAdminApp() {
  if (getApps().length > 0) return getApp();
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  let projectId: string | undefined;
  if (fs.existsSync(configPath)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as { projectId?: string };
      if (cfg.projectId && cfg.projectId !== 'remixed-project-id') {
        projectId = cfg.projectId;
      }
    } catch {
      // ignore
    }
  }
  const sa = getServiceAccountConfig();
  if (sa) {
    return initializeApp({
      credential: cert(sa),
      projectId: (sa.project_id as string | undefined) || projectId,
    });
  }
  if (!projectId) return null;
  return initializeApp({ projectId });
}

function getAdminFirestoreDb() {
  const sa = getServiceAccountConfig();
  if (!sa) return null;
  const app = ensureAdminApp();
  if (!app) return null;
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  let databaseId: string | undefined;
  if (fs.existsSync(configPath)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as {
        firestoreDatabaseId?: string;
      };
      if (cfg.firestoreDatabaseId && cfg.firestoreDatabaseId !== '(default)') {
        databaseId = cfg.firestoreDatabaseId;
      }
    } catch {
      // ignore
    }
  }
  return databaseId ? getFirestore(app, databaseId) : getFirestore(app);
}

export function getStorageMode(): StorageMode {
  if (getRedisCredentials()) return 'redis';
  if (getServiceAccountConfig()) return 'firestore_admin';
  return IS_VERCEL ? 'ephemeral_tmp' : 'local_disk';
}

function ensureLocalDir() {
  if (!fs.existsSync(LOCAL_DATA_DIR)) {
    fs.mkdirSync(LOCAL_DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

function safeKeyName(key: string): string {
  return key.replace(/[^a-zA-Z0-9_.\-]/g, '_');
}

export async function readStoreJson<T>(key: string, fallback: T): Promise<T> {
  const redis = getRedisCredentials();
  if (redis) {
    try {
      const res = await fetch(redis.url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${redis.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(['GET', `aiui:${key}`]),
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const data = (await res.json()) as { result?: string | null };
        if (typeof data.result === 'string' && data.result.length > 0) {
          return JSON.parse(data.result) as T;
        }
        return fallback;
      }
    } catch {
      // fallback below
    }
  }

  const fsDb = getAdminFirestoreDb();
  if (fsDb) {
    try {
      const snap = await fsDb.collection('_serverState').doc(safeKeyName(key)).get();
      if (!snap.exists) return fallback;
      const raw = snap.data()?.json;
      if (typeof raw === 'string') return JSON.parse(raw) as T;
      return fallback;
    } catch {
      return fallback;
    }
  }

  try {
    ensureLocalDir();
    const filePath = path.join(LOCAL_DATA_DIR, `${safeKeyName(key)}.json`);
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T;
  } catch {
    return fallback;
  }
}

export async function writeStoreJson<T>(key: string, value: T): Promise<void> {
  const serialized = JSON.stringify(value);
  const redis = getRedisCredentials();
  if (redis) {
    const res = await fetch(redis.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${redis.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(['SET', `aiui:${key}`, serialized]),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      throw new Error(`Redis store write failed (${res.status})`);
    }
    return;
  }

  const fsDb = getAdminFirestoreDb();
  if (fsDb) {
    await fsDb
      .collection('_serverState')
      .doc(safeKeyName(key))
      .set({
        json: serialized,
        updatedAtIso: new Date().toISOString(),
      });
    return;
  }

  ensureLocalDir();
  const filePath = path.join(LOCAL_DATA_DIR, `${safeKeyName(key)}.json`);
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2), { mode: 0o600 });
}

export async function deleteStoreKey(key: string): Promise<void> {
  const redis = getRedisCredentials();
  if (redis) {
    await fetch(redis.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${redis.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(['DEL', `aiui:${key}`]),
      signal: AbortSignal.timeout(8000),
    });
    return;
  }

  const fsDb = getAdminFirestoreDb();
  if (fsDb) {
    await fsDb.collection('_serverState').doc(safeKeyName(key)).delete();
    return;
  }

  ensureLocalDir();
  const filePath = path.join(LOCAL_DATA_DIR, `${safeKeyName(key)}.json`);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
}
