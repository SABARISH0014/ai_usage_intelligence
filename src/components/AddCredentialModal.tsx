import React, { useState } from 'react';
import { CheckCircle2, KeyRound, ShieldAlert, X } from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import { PROVIDER_REGISTRY } from '../shared/providerRegistry';
import type { KeyType, SyncFrequency } from '../shared/types';

interface AddCredentialModalProps {
  open: boolean;
  defaultProviderId?: string;
  onClose: () => void;
}

export function AddCredentialModal({
  open,
  defaultProviderId = 'openai_api',
  onClose,
}: AddCredentialModalProps) {
  const { addApiCredential, demoMode } = useAppData();
  const apiProviders = PROVIDER_REGISTRY.filter(
    (p) => p.category === 'api' || p.category === 'both'
  );

  const [providerId, setProviderId] = useState(defaultProviderId);
  const [accountName, setAccountName] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [keyType, setKeyType] = useState<KeyType>('admin');
  const [orgOrProjectId, setOrgOrProjectId] = useState('');
  const [customBaseUrl, setCustomBaseUrl] = useState('');
  const [syncFrequency, setSyncFrequency] = useState<SyncFrequency>('1h');
  const [validateNow, setValidateNow] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  if (!open) return null;

  const selectedProvider = apiProviders.find((p) => p.id === providerId) || apiProviders[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await addApiCredential({
        providerId,
        accountName: accountName.trim() || `${selectedProvider.shortName} Account`,
        apiKey,
        keyType,
        orgOrProjectId: orgOrProjectId || undefined,
        customBaseUrl: customBaseUrl || undefined,
        syncFrequency,
        validateNow,
      });
      setFeedback({ type: 'ok', text: res.validationMessage });
      setApiKey('');
      setTimeout(() => {
        onClose();
        setFeedback(null);
      }, 1200);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save credential.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-xl rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-zinc-800">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-4 h-4 text-violet-500" />
            <h2 className="font-display font-semibold text-base text-slate-900 dark:text-zinc-100">
              Connect Encrypted API Credential
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          {demoMode && (
            <div className="p-3 rounded-lg border border-amber-500/30 bg-amber-500/10 text-xs text-amber-700 dark:text-amber-300">
              You are currently in Demo Mode. Remove Demo Data from the top bar before connecting live credentials.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                API Provider
              </label>
              <select
                value={providerId}
                onChange={(e) => setProviderId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-sm text-slate-900 dark:text-zinc-100"
              >
                {apiProviders.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.displayName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                Account Label
              </label>
              <input
                type="text"
                required
                placeholder={`e.g. Personal ${selectedProvider.shortName}`}
                value={accountName}
                onChange={(e) => setAccountName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-sm text-slate-900 dark:text-zinc-100"
              />
            </div>
          </div>

          <div className="p-3 rounded-lg bg-slate-100 dark:bg-zinc-900/90 border border-slate-200 dark:border-zinc-800 text-xs text-slate-600 dark:text-zinc-400 space-y-1">
            <div className="font-medium text-slate-800 dark:text-zinc-200">
              Capability & Auth Scope: {selectedProvider.authMethod}
            </div>
            <p>{selectedProvider.limitationNote}</p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
              API Key / Token (Encrypted with AES-256-GCM on Server)
            </label>
            <input
              type="password"
              required
              autoComplete="off"
              placeholder={selectedProvider.keyHint || 'Paste official API key'}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-sm font-mono text-slate-900 dark:text-zinc-100"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                Credential Tier
              </label>
              <select
                value={keyType}
                onChange={(e) => setKeyType(e.target.value as KeyType)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-sm text-slate-900 dark:text-zinc-100"
              >
                <option value="admin">Organization Admin Key (Usage & Costs)</option>
                <option value="standard">Standard Project / Inference Key (Proxy)</option>
                <option value="management">Management / Billing Key</option>
                <option value="oauth">Personal Access / OAuth Token</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                Sync Frequency
              </label>
              <select
                value={syncFrequency}
                onChange={(e) => setSyncFrequency(e.target.value as SyncFrequency)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-sm text-slate-900 dark:text-zinc-100"
              >
                <option value="15m">Every 15 minutes</option>
                <option value="30m">Every 30 minutes</option>
                <option value="1h">Every hour</option>
                <option value="6h">Every 6 hours</option>
                <option value="daily">Daily</option>
                <option value="manual">Manual only</option>
              </select>
            </div>
          </div>

          {(providerId === 'github_copilot' ||
            providerId === 'xai_api' ||
            providerId === 'gemini_api' ||
            providerId === 'openai_api') && (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                {providerId === 'github_copilot'
                  ? 'GitHub Organization Slug (Optional, required for Copilot Org Metrics)'
                  : providerId === 'xai_api'
                    ? 'xAI Team ID (Required for Management Prepaid Balance)'
                    : 'Organization / Cloud Project ID (Optional)'}
              </label>
              <input
                type="text"
                placeholder="Optional identifier"
                value={orgOrProjectId}
                onChange={(e) => setOrgOrProjectId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-sm text-slate-900 dark:text-zinc-100"
              />
            </div>
          )}

          {providerId === 'custom_api' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                Custom Base URL (OpenAI-compatible)
              </label>
              <input
                type="url"
                required
                placeholder="https://api.example.com/v1"
                value={customBaseUrl}
                onChange={(e) => setCustomBaseUrl(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-sm text-slate-900 dark:text-zinc-100"
              />
            </div>
          )}

          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={validateNow}
              onChange={(e) => setValidateNow(e.target.checked)}
              className="rounded border-slate-300 dark:border-zinc-700"
            />
            <span>Validate credential live against official provider endpoint before saving</span>
          </label>

          {feedback && (
            <div
              className={`flex items-start gap-2 p-3 rounded-lg text-xs ${
                feedback.type === 'ok'
                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25'
                  : 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/25'
              }`}
            >
              {feedback.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-900"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || demoMode}
              className="px-4 py-2 rounded-lg text-xs font-medium bg-violet-600 text-white hover:bg-violet-500 disabled:opacity-50"
            >
              {submitting ? 'Encrypting & Validating...' : 'Save Credential'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
