import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { KeyType } from '../src/shared/types';
import { readStoreJson, writeStoreJson } from './store';

const VAULT_STORE_KEY = 'vault.enc';
const LEGACY_MASTER_KEY_FILE = path.resolve(process.cwd(), '.data', '.vault_master');

export interface VaultEntry {
  id: string;
  ownerUid: string;
  providerId: string;
  accountName: string;
  keyType: KeyType;
  orgOrProjectId?: string;
  customBaseUrl?: string;
  maskedKey: string;
  encryptedKey: string;
  iv: string;
  authTag: string;
  status: 'valid' | 'invalid' | 'revoked' | 'insufficient_scope' | 'unverified';
  lastValidatedIso?: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface MaskedVaultEntry {
  id: string;
  providerId: string;
  accountName: string;
  keyType: KeyType;
  orgOrProjectId?: string;
  customBaseUrl?: string;
  maskedKey: string;
  status: VaultEntry['status'];
  lastValidatedIso?: string;
  createdAtIso: string;
  updatedAtIso: string;
}

async function getMasterKey(): Promise<Buffer> {
  const envKey = process.env.CREDENTIALS_ENCRYPTION_KEY;
  if (envKey && envKey.trim().length >= 16) {
    return crypto.scryptSync(envKey.trim(), 'ai-usage-intelligence-vault-v1', 32);
  }
  const stored = await readStoreJson<{ hex?: string } | null>('vault_master', null);
  if (stored?.hex) {
    return Buffer.from(stored.hex, 'hex');
  }
  if (fs.existsSync(LEGACY_MASTER_KEY_FILE)) {
    const raw = fs.readFileSync(LEGACY_MASTER_KEY_FILE, 'utf-8').trim();
    if (raw) return Buffer.from(raw, 'hex');
  }
  const generated = crypto.randomBytes(32);
  await writeStoreJson('vault_master', { hex: generated.toString('hex') });
  return generated;
}

async function encryptSecret(
  plaintext: string
): Promise<{ encryptedKey: string; iv: string; authTag: string }> {
  const key = await getMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    encryptedKey: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
  };
}

async function decryptSecret(entry: VaultEntry): Promise<string> {
  const key = await getMasterKey();
  const iv = Buffer.from(entry.iv, 'base64');
  const authTag = Buffer.from(entry.authTag, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(entry.encryptedKey, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function maskApiKey(secret: string): string {
  const trimmed = secret.trim();
  if (trimmed.length <= 8) return '****' + trimmed.slice(-2);
  const prefix = trimmed.slice(
    0,
    Math.min(7, trimmed.indexOf('-') > 0 ? trimmed.indexOf('-') + 4 : 4)
  );
  const suffix = trimmed.slice(-4);
  return `${prefix}...${suffix}`;
}

async function loadVault(): Promise<VaultEntry[]> {
  return readStoreJson<VaultEntry[]>(VAULT_STORE_KEY, []);
}

async function saveVault(entries: VaultEntry[]): Promise<void> {
  await writeStoreJson(VAULT_STORE_KEY, entries);
}

function toMasked(entry: VaultEntry): MaskedVaultEntry {
  return {
    id: entry.id,
    providerId: entry.providerId,
    accountName: entry.accountName,
    keyType: entry.keyType,
    orgOrProjectId: entry.orgOrProjectId,
    customBaseUrl: entry.customBaseUrl,
    maskedKey: entry.maskedKey,
    status: entry.status,
    lastValidatedIso: entry.lastValidatedIso,
    createdAtIso: entry.createdAtIso,
    updatedAtIso: entry.updatedAtIso,
  };
}

export async function listMaskedCredentials(ownerUid: string): Promise<MaskedVaultEntry[]> {
  const entries = await loadVault();
  return entries.filter((e) => e.ownerUid === ownerUid).map(toMasked);
}

export async function createCredential(params: {
  ownerUid: string;
  providerId: string;
  accountName: string;
  apiKey: string;
  keyType: KeyType;
  orgOrProjectId?: string;
  customBaseUrl?: string;
  status: VaultEntry['status'];
  lastValidatedIso?: string;
}): Promise<MaskedVaultEntry> {
  const entries = await loadVault();
  const now = new Date().toISOString();
  const id = `cred_${crypto.randomBytes(8).toString('hex')}`;
  const { encryptedKey, iv, authTag } = await encryptSecret(params.apiKey.trim());
  const entry: VaultEntry = {
    id,
    ownerUid: params.ownerUid,
    providerId: params.providerId,
    accountName: params.accountName.trim(),
    keyType: params.keyType,
    orgOrProjectId: params.orgOrProjectId?.trim() || undefined,
    customBaseUrl: params.customBaseUrl?.trim() || undefined,
    maskedKey: maskApiKey(params.apiKey),
    encryptedKey,
    iv,
    authTag,
    status: params.status,
    lastValidatedIso: params.lastValidatedIso,
    createdAtIso: now,
    updatedAtIso: now,
  };
  entries.push(entry);
  await saveVault(entries);
  return toMasked(entry);
}

export async function updateCredential(
  ownerUid: string,
  credentialId: string,
  patch: {
    accountName?: string;
    apiKey?: string;
    keyType?: KeyType;
    orgOrProjectId?: string;
    customBaseUrl?: string;
    status?: VaultEntry['status'];
    lastValidatedIso?: string;
  }
): Promise<MaskedVaultEntry | null> {
  const entries = await loadVault();
  const idx = entries.findIndex((e) => e.id === credentialId && e.ownerUid === ownerUid);
  if (idx === -1) return null;
  const current = entries[idx];
  const now = new Date().toISOString();

  if (patch.apiKey && patch.apiKey.trim()) {
    const enc = await encryptSecret(patch.apiKey.trim());
    current.encryptedKey = enc.encryptedKey;
    current.iv = enc.iv;
    current.authTag = enc.authTag;
    current.maskedKey = maskApiKey(patch.apiKey);
  }
  if (patch.accountName !== undefined) current.accountName = patch.accountName.trim();
  if (patch.keyType !== undefined) current.keyType = patch.keyType;
  if (patch.orgOrProjectId !== undefined)
    current.orgOrProjectId = patch.orgOrProjectId.trim() || undefined;
  if (patch.customBaseUrl !== undefined)
    current.customBaseUrl = patch.customBaseUrl.trim() || undefined;
  if (patch.status !== undefined) current.status = patch.status;
  if (patch.lastValidatedIso !== undefined) current.lastValidatedIso = patch.lastValidatedIso;
  current.updatedAtIso = now;

  entries[idx] = current;
  await saveVault(entries);
  return toMasked(current);
}

export async function deleteCredential(ownerUid: string, credentialId: string): Promise<boolean> {
  const entries = await loadVault();
  const next = entries.filter((e) => !(e.id === credentialId && e.ownerUid === ownerUid));
  if (next.length === entries.length) return false;
  await saveVault(next);
  return true;
}

export async function getDecryptedCredentialForServer(
  ownerUid: string,
  credentialId: string
): Promise<{ entry: MaskedVaultEntry; secret: string } | null> {
  const entries = await loadVault();
  const found = entries.find((e) => e.id === credentialId && e.ownerUid === ownerUid);
  if (!found || found.status === 'revoked') return null;
  return {
    entry: toMasked(found),
    secret: await decryptSecret(found),
  };
}

export async function listAllActiveVaultEntriesForScheduler(): Promise<
  Array<{ ownerUid: string; entry: MaskedVaultEntry; secret: string }>
> {
  const entries = await loadVault();
  const out: Array<{ ownerUid: string; entry: MaskedVaultEntry; secret: string }> = [];
  for (const e of entries) {
    if (e.status === 'revoked' || e.status === 'invalid') continue;
    try {
      out.push({ ownerUid: e.ownerUid, entry: toMasked(e), secret: await decryptSecret(e) });
    } catch {
      // Skip corrupted entry without crashing scheduler
    }
  }
  return out;
}
