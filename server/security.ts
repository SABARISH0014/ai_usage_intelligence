import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { getAuth } from 'firebase-admin/auth';
import { deleteStoreKey, ensureAdminApp, readStoreJson, writeStoreJson } from './store';

function getAdminAuth() {
  const app = ensureAdminApp();
  return app ? getAuth(app) : null;
}

// Ephemeral in-memory HMAC key fallback (set SESSION_SECRET in Vercel env for multi-instance persistence)
const LOCK_SIGNING_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

export const ALLOWED_OWNER_EMAIL = (process.env.OWNER_EMAIL || 'sabarish.0014@gmail.com').toLowerCase();

export interface AuthenticatedRequest extends Request {
  user?: {
    uid: string;
    email: string;
  };
}

export function redactSecrets(input: string): string {
  if (!input) return '';
  return input
    .replace(/sk-(?:proj-|admin-|ant-admin-|ant-api\d+-|or-v1-)?[a-zA-Z0-9_\-]{12,}/g, '[REDACTED_KEY]')
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_KEY]')
    .replace(/(?:ghp|github_pat|gsk|xai|aiui_otel)_[a-zA-Z0-9_]{12,}/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+[a-zA-Z0-9\-_.=]{16,}/gi, 'Bearer [REDACTED_TOKEN]');
}

export function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function requireOwnerAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      res.status(401).json({ error: 'Authentication required. Please sign in with Google.' });
      return;
    }
    const token = match[1].trim();
    const adminAuth = getAdminAuth();
    if (!adminAuth) {
      res.status(503).json({ error: 'Authentication service is not configured.' });
      return;
    }
    const decoded = await adminAuth.verifyIdToken(token);
    const email = (decoded.email || '').toLowerCase();
    if (!decoded.email_verified || email !== ALLOWED_OWNER_EMAIL) {
      res.status(403).json({ error: 'Access restricted to verified workspace owner account.' });
      return;
    }

    if (await isAccessLockConfigured()) {
      const lockToken = String(req.headers['x-app-lock-token'] || '');
      if (!verifyAppLockToken(lockToken, decoded.uid)) {
        res.status(423).json({ error: 'Application access lock is enabled. Unlock with your passcode.' });
        return;
      }
    }

    req.user = { uid: decoded.uid, email };
    next();
  } catch (err) {
    res.status(401).json({
      error: 'Invalid or expired authentication session.',
      detail: redactSecrets(err instanceof Error ? err.message : String(err)),
    });
  }
}

interface LockState {
  ownerUid: string;
  salt: string;
  hash: string;
  enabled: boolean;
  updatedAt: string;
}

const LOCK_STORE_KEY = 'access_lock';

async function readLockState(): Promise<LockState | null> {
  return readStoreJson<LockState | null>(LOCK_STORE_KEY, null);
}

export async function isAccessLockConfigured(): Promise<boolean> {
  const state = await readLockState();
  return Boolean(state && state.enabled && state.hash);
}

export async function setAccessLockPasscode(ownerUid: string, passcode: string, enabled: boolean) {
  if (!enabled) {
    await deleteStoreKey(LOCK_STORE_KEY);
    return;
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(passcode, salt, 64).toString('hex');
  const state: LockState = {
    ownerUid,
    salt,
    hash,
    enabled: true,
    updatedAt: new Date().toISOString(),
  };
  await writeStoreJson(LOCK_STORE_KEY, state);
}

export async function verifyPasscodeAndIssueToken(
  ownerUid: string,
  passcode: string
): Promise<string | null> {
  const state = await readLockState();
  if (!state || !state.enabled) return issueAppLockToken(ownerUid);
  if (state.ownerUid !== ownerUid) return null;
  const candidate = crypto.scryptSync(passcode, state.salt, 64);
  const stored = Buffer.from(state.hash, 'hex');
  if (candidate.length !== stored.length || !crypto.timingSafeEqual(candidate, stored)) {
    return null;
  }
  return issueAppLockToken(ownerUid);
}

function issueAppLockToken(uid: string): string {
  const exp = Date.now() + 12 * 3600 * 1000;
  const payload = `${uid}.${exp}`;
  const sig = crypto.createHmac('sha256', LOCK_SIGNING_SECRET).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

function verifyAppLockToken(token: string, expectedUid: string): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [uid, expStr, sig] = parts;
  if (uid !== expectedUid) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Date.now()) return false;
  const expectedSig = crypto.createHmac('sha256', LOCK_SIGNING_SECRET).update(`${uid}.${expStr}`).digest('hex');
  const sigBuf = Buffer.from(sig, 'hex');
  const expBuf = Buffer.from(expectedSig, 'hex');
  return sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);
}
