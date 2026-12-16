import React, { useState } from 'react';
import { CheckCircle2, KeyRound, Lock, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import { getProviderDisplay } from '../shared/providerRegistry';
import { SUPPORTED_CURRENCIES } from '../lib/formatters';
import type { SyncFrequency, UserSettingsRecord } from '../shared/types';

export function SettingsPage({ onOpenAddCredential }: { onOpenAddCredential: () => void }) {
  const {
    user,
    apiAccounts,
    settings,
    budget,
    demoMode,
    updateSettings,
    updateBudgetConfig,
    validateApiCredential,
    rotateApiCredential,
    deleteApiCredential,
    configureAccessLock,
    exportAllDataJson,
    exportUsageCsv,
    disableAndRemoveDemoData,
    enableDemoMode,
  } = useAppData();

  const [currency, setCurrency] = useState(settings.currency);
  const [timezone, setTimezone] = useState(settings.timezone);
  const [dateFormat, setDateFormat] = useState<UserSettingsRecord['dateFormat']>(settings.dateFormat);
  const [defaultSync, setDefaultSync] = useState<SyncFrequency>(settings.defaultSyncFrequency);
  const [proxyEnabled, setProxyEnabled] = useState(settings.proxyEnabled);
  const [detailedProxyLogging, setDetailedProxyLogging] = useState(settings.detailedProxyLogging);
  const [quotaThreshold, setQuotaThreshold] = useState(settings.quotaAlertThresholdPct);
  const [renewalDays, setRenewalDays] = useState(settings.renewalReminderDays);

  const [apiBudget, setApiBudget] = useState(budget.monthlyApiBudget);
  const [subBudget, setSubBudget] = useState(budget.monthlySubscriptionBudget);
  const [alert70, setAlert70] = useState(budget.alertAt70);
  const [alert80, setAlert80] = useState(budget.alertAt80);
  const [alert90, setAlert90] = useState(budget.alertAt90);
  const [alert100, setAlert100] = useState(budget.alertAt100);

  const [passcode, setPasscode] = useState('');
  const [lockMsg, setLockMsg] = useState<string | null>(null);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [rotateTargetId, setRotateTargetId] = useState<string | null>(null);
  const [rotateKeyVal, setRotateKeyVal] = useState('');
  const [credStatusMsg, setCredStatusMsg] = useState<string | null>(null);

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveMsg(null);
    await updateSettings({
      currency,
      timezone,
      dateFormat,
      defaultSyncFrequency: defaultSync,
      proxyEnabled,
      detailedProxyLogging,
      quotaAlertThresholdPct: Number(quotaThreshold) || 80,
      renewalReminderDays: Number(renewalDays) || 7,
    });
    await updateBudgetConfig({
      currency,
      monthlyApiBudget: Number(apiBudget) || 0,
      monthlySubscriptionBudget: Number(subBudget) || 0,
      combinedMonthlyBudget: (Number(apiBudget) || 0) + (Number(subBudget) || 0),
      alertAt70: alert70,
      alertAt80: alert80,
      alertAt90: alert90,
      alertAt100: alert100,
    });
    setSaveMsg('Preferences and budget thresholds saved.');
  };

  const handleLockToggle = async (enable: boolean) => {
    setLockMsg(null);
    try {
      await configureAccessLock(enable, passcode);
      setPasscode('');
      setLockMsg(enable ? 'Workspace passcode lock enabled.' : 'Workspace passcode lock disabled.');
    } catch (err) {
      setLockMsg(err instanceof Error ? err.message : 'Failed to update access lock.');
    }
  };

  const handleValidate = async (accountId: string, credentialId: string) => {
    setCredStatusMsg(null);
    const msg = await validateApiCredential(accountId, credentialId);
    setCredStatusMsg(msg);
  };

  const handleRotate = async (accountId: string, credentialId: string) => {
    if (!rotateKeyVal.trim()) return;
    await rotateApiCredential({ accountId, credentialId, apiKey: rotateKeyVal.trim() });
    setRotateTargetId(null);
    setRotateKeyVal('');
    setCredStatusMsg('Credential rotated and re-encrypted in vault.');
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-zinc-100">
          Settings & Security Vault
        </h2>
        <p className="text-xs text-slate-500 dark:text-zinc-400">
          Manage owner profile ({user?.email || 'Not signed in'}), encrypted credentials, budgets, currency, proxy privacy, and app-level passcode protection.
        </p>
      </div>

      {/* Preferences & Budget Form */}
      <form
        onSubmit={handleSavePreferences}
        className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-5 space-y-5"
      >
        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
          Workspace Preferences & Budget Limits
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">Currency</label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs"
            >
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">Timezone</label>
            <input
              type="text"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">Date Format</label>
            <select
              value={dateFormat}
              onChange={(e) => setDateFormat(e.target.value as UserSettingsRecord['dateFormat'])}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs"
            >
              <option value="MMM d, yyyy">MMM d, yyyy</option>
              <option value="yyyy-MM-dd">yyyy-MM-dd</option>
              <option value="dd/MM/yyyy">dd/MM/yyyy</option>
              <option value="MM/dd/yyyy">MM/dd/yyyy</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">
              Default Sync Frequency
            </label>
            <select
              value={defaultSync}
              onChange={(e) => setDefaultSync(e.target.value as SyncFrequency)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs"
            >
              <option value="15m">Every 15m</option>
              <option value="30m">Every 30m</option>
              <option value="1h">Every 1h</option>
              <option value="6h">Every 6h</option>
              <option value="daily">Daily</option>
              <option value="manual">Manual</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">
              Monthly API Budget ({currency})
            </label>
            <input
              type="number"
              min={0}
              value={apiBudget}
              onChange={(e) => setApiBudget(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">
              Monthly Subscriptions Budget ({currency})
            </label>
            <input
              type="number"
              min={0}
              value={subBudget}
              onChange={(e) => setSubBudget(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">
              Quota Alert Threshold (%)
            </label>
            <input
              type="number"
              min={10}
              max={100}
              value={quotaThreshold}
              onChange={(e) => setQuotaThreshold(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 dark:text-zinc-400 mb-1">
              Renewal Reminder (Days)
            </label>
            <input
              type="number"
              min={1}
              max={30}
              value={renewalDays}
              onChange={(e) => setRenewalDays(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs font-mono"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs text-slate-600 dark:text-zinc-300">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={alert70} onChange={(e) => setAlert70(e.target.checked)} />
            <span>Alert at 70% budget</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={alert80} onChange={(e) => setAlert80(e.target.checked)} />
            <span>80%</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={alert90} onChange={(e) => setAlert90(e.target.checked)} />
            <span>90%</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={alert100} onChange={(e) => setAlert100(e.target.checked)} />
            <span>100%</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={proxyEnabled}
              onChange={(e) => setProxyEnabled(e.target.checked)}
            />
            <span>Enable Universal Proxy</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={detailedProxyLogging}
              onChange={(e) => setDetailedProxyLogging(e.target.checked)}
            />
            <span>Opt-in Detailed Proxy Prompt Logging</span>
          </label>
        </div>

        {saveMsg && (
          <div className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="w-4 h-4" />
            <span>{saveMsg}</span>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            className="px-4 py-2 rounded-lg text-xs font-medium bg-violet-600 text-white hover:bg-violet-500"
          >
            Save Settings & Budgets
          </button>
        </div>
      </form>

      {/* Credential Vault Management */}
      <section className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-zinc-800/80 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-violet-500" />
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
              Encrypted Credential Vault
            </h3>
          </div>
          <button
            onClick={onOpenAddCredential}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-violet-600 text-white hover:bg-violet-500"
          >
            Add Credential
          </button>
        </div>

        {credStatusMsg && (
          <div className="px-5 py-2.5 bg-cyan-500/10 text-xs text-cyan-700 dark:text-cyan-300 border-b border-cyan-500/20">
            {credStatusMsg}
          </div>
        )}

        <div className="divide-y divide-slate-100 dark:divide-zinc-800/70">
          {apiAccounts.length === 0 ? (
            <div className="p-6 text-xs text-slate-500 dark:text-zinc-400">
              No API keys vaulted yet.
            </div>
          ) : (
            apiAccounts.map((acc) => (
              <div key={acc.id} className="p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-zinc-100">
                      {acc.accountName} · {getProviderDisplay(acc.providerId).displayName}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                      {acc.maskedKey} · {acc.keyType} · Status: {acc.credentialStatus}
                    </div>
                  </div>
                  {!demoMode && (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleValidate(acc.id, acc.credentialId)}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-900"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Validate</span>
                      </button>
                      <button
                        onClick={() =>
                          setRotateTargetId(rotateTargetId === acc.id ? null : acc.id)
                        }
                        className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-900"
                      >
                        Rotate Key
                      </button>
                      <button
                        onClick={() => deleteApiCredential(acc.id, acc.credentialId)}
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-500"
                        title="Revoke & Delete"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {rotateTargetId === acc.id && (
                  <div className="flex items-center gap-2">
                    <input
                      type="password"
                      placeholder="Paste new API key"
                      value={rotateKeyVal}
                      onChange={(e) => setRotateKeyVal(e.target.value)}
                      className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs font-mono"
                    />
                    <button
                      onClick={() => handleRotate(acc.id, acc.credentialId)}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-violet-600 text-white"
                    >
                      Save New Key
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </section>

      {/* Access Protection & Data Management */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-cyan-500" />
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
              Application-Level Access Passcode
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            Adds a secondary scrypt-hashed passcode lock protecting server vault routes in addition to Google owner authentication.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="password"
              placeholder="New passcode (min 6 chars)"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              className="flex-1 min-w-[180px] px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs"
            />
            <button
              type="button"
              onClick={() => handleLockToggle(true)}
              className="px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-900 dark:bg-zinc-800 text-white"
            >
              Enable / Update Lock
            </button>
            {settings.accessProtectionEnabled && (
              <button
                type="button"
                onClick={() => handleLockToggle(false)}
                className="px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-zinc-800"
              >
                Disable Lock
              </button>
            )}
          </div>
          {lockMsg && <div className="text-xs text-cyan-600 dark:text-cyan-400">{lockMsg}</div>}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#111115] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
              Data Backup & Demo Isolation
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            Export your entire workspace as JSON or CSV, or toggle isolated sample Demo Mode.
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={exportAllDataJson}
              className="px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-900"
            >
              Export Backup JSON
            </button>
            <button
              onClick={exportUsageCsv}
              className="px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-900"
            >
              Export Usage CSV
            </button>
            {demoMode ? (
              <button
                onClick={disableAndRemoveDemoData}
                className="px-3.5 py-2 rounded-lg text-xs font-medium border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
              >
                Remove Demo Data
              </button>
            ) : (
              <button
                onClick={enableDemoMode}
                className="px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-900"
              >
                Preview Demo Mode
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
