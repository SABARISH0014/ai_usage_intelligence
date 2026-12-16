import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { buildDemoDataset } from '../shared/demoData';
import type {
  ApiAccountRecord,
  ApiRequestLogRecord,
  ApiUsageRecord,
  BudgetConfigRecord,
  CostRecord,
  DateRangePreset,
  KeyType,
  NotificationRecord,
  PricingConfigRecord,
  ProviderConnection,
  SubscriptionRecord,
  SubscriptionUsageRecord,
  SyncFrequency,
  SyncHistoryRecord,
  SyncJobRecord,
  UsageSnapshotRecord,
  UserProfile,
  UserSettingsRecord,
} from '../shared/types';
import {
  computeDashboardSummary,
  deriveAutomatedAlerts,
  getDateRangeBounds,
} from '../lib/analytics';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { downloadTextFile } from '../lib/formatters';

export const OWNER_EMAIL = 'sabarish.0014@gmail.com';

interface AppDataContextValue {
  user: User | null;
  authReady: boolean;
  isAuthorizedOwner: boolean;
  loadingData: boolean;
  dataError: string | null;
  accessLocked: boolean;
  unlockError: string | null;
  demoMode: boolean;
  showOnboarding: boolean;
  setShowOnboarding: (v: boolean) => void;
  datePreset: DateRangePreset;
  setDatePreset: (p: DateRangePreset) => void;
  customStartDate: string;
  setCustomStartDate: (s: string) => void;
  customEndDate: string;
  setCustomEndDate: (s: string) => void;

  // Data collections (real or demo depending on demoMode, never mixed)
  profile: UserProfile | null;
  connections: ProviderConnection[];
  subscriptions: SubscriptionRecord[];
  subscriptionUsage: SubscriptionUsageRecord[];
  apiAccounts: ApiAccountRecord[];
  apiUsage: ApiUsageRecord[];
  requestLogs: ApiRequestLogRecord[];
  usageSnapshots: UsageSnapshotRecord[];
  costRecords: CostRecord[];
  pricingConfigs: PricingConfigRecord[];
  syncJobs: SyncJobRecord[];
  syncHistory: SyncHistoryRecord[];
  notifications: NotificationRecord[];
  budget: BudgetConfigRecord;
  settings: UserSettingsRecord;
  summary: ReturnType<typeof computeDashboardSummary>;

  // Auth & Lock
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  unlockApp: (passcode: string) => Promise<boolean>;
  configureAccessLock: (enabled: boolean, passcode: string) => Promise<void>;

  // Demo Mode
  enableDemoMode: () => Promise<void>;
  disableAndRemoveDemoData: () => Promise<void>;

  // Subscriptions
  addSubscription: (sub: Omit<SubscriptionRecord, 'id' | 'ownerId'>) => Promise<void>;
  updateSubscription: (id: string, patch: Partial<SubscriptionRecord>) => Promise<void>;
  deleteSubscription: (id: string) => Promise<void>;
  logSubscriptionUsage: (params: {
    subscriptionId: string;
    amount: number;
    model?: string;
  }) => Promise<void>;

  // API Credentials & Sync
  addApiCredential: (params: {
    providerId: string;
    accountName: string;
    apiKey: string;
    keyType: KeyType;
    orgOrProjectId?: string;
    customBaseUrl?: string;
    syncFrequency: SyncFrequency;
    validateNow?: boolean;
  }) => Promise<{ validationMessage: string }>;
  validateApiCredential: (accountId: string, credentialId: string) => Promise<string>;
  rotateApiCredential: (params: {
    accountId: string;
    credentialId: string;
    accountName?: string;
    apiKey?: string;
    keyType?: KeyType;
    orgOrProjectId?: string;
  }) => Promise<void>;
  deleteApiCredential: (accountId: string, credentialId: string) => Promise<void>;
  syncAccountNow: (account: ApiAccountRecord) => Promise<string>;
  syncAllAccounts: () => Promise<void>;
  updateSyncSchedule: (account: ApiAccountRecord, frequency: SyncFrequency, enabled: boolean) => Promise<void>;
  disconnectProvider: (providerId: string) => Promise<void>;

  // Universal Proxy & CSV / Manual entries
  sendProxyRequest: (params: {
    account: ApiAccountRecord;
    model: string;
    prompt: string;
  }) => Promise<{ ok: boolean; replyText?: string; error?: string; tokens?: number; costUsd?: number }>;
  importUsageCsv: (csvText: string, defaultProviderId: string) => Promise<number>;
  addManualCostRecord: (record: Omit<CostRecord, 'id' | 'ownerId'>) => Promise<void>;
  upsertPricingConfig: (cfg: Omit<PricingConfigRecord, 'id' | 'ownerId'> & { id?: string }) => Promise<void>;

  // Settings, Budgets, Notifications, Onboarding, Export
  updateBudgetConfig: (patch: Partial<BudgetConfigRecord>) => Promise<void>;
  updateSettings: (patch: Partial<UserSettingsRecord>) => Promise<void>;
  toggleTheme: () => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  completeOnboarding: () => Promise<void>;
  exportAllDataJson: () => void;
  exportUsageCsv: () => void;
  refreshData: () => Promise<void>;

  // Live CLI OTel Collector & Gateway
  otelConfig: {
    configured: boolean;
    prefix: string | null;
    createdAtIso: string | null;
    lastUsedIso: string | null;
    eventsReceived: number;
  };
  refreshOtelConfig: () => Promise<void>;
  generateOtelToken: () => Promise<string>;
  revokeOtelToken: () => Promise<void>;
}

const DEFAULT_SETTINGS: UserSettingsRecord = {
  id: 'default',
  ownerId: 'local',
  currency: 'USD',
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  theme: 'dark',
  dateFormat: 'MMM d, yyyy',
  defaultSyncFrequency: '1h',
  proxyEnabled: false,
  detailedProxyLogging: false,
  quotaAlertThresholdPct: 80,
  renewalReminderDays: 7,
  accessProtectionEnabled: false,
};

const DEFAULT_BUDGET: BudgetConfigRecord = {
  id: 'default',
  ownerId: 'local',
  monthlyApiBudget: 50,
  monthlySubscriptionBudget: 100,
  combinedMonthlyBudget: 150,
  currency: 'USD',
  alertAt70: true,
  alertAt80: true,
  alertAt90: true,
  alertAt100: true,
};

const AppDataContext = createContext<AppDataContextValue | null>(null);

function makeId(prefix: string) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

export function AppDataProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [appLockToken, setAppLockToken] = useState<string>('');
  const [accessLocked, setAccessLocked] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);

  const [demoMode, setDemoMode] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);

  const [datePreset, setDatePreset] = useState<DateRangePreset>('30d');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');

  // Real Firestore collections
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [connections, setConnections] = useState<ProviderConnection[]>([]);
  const [subscriptions, setSubscriptions] = useState<SubscriptionRecord[]>([]);
  const [subscriptionUsage, setSubscriptionUsage] = useState<SubscriptionUsageRecord[]>([]);
  const [apiAccounts, setApiAccounts] = useState<ApiAccountRecord[]>([]);
  const [apiUsage, setApiUsage] = useState<ApiUsageRecord[]>([]);
  const [requestLogs, setRequestLogs] = useState<ApiRequestLogRecord[]>([]);
  const [usageSnapshots, setUsageSnapshots] = useState<UsageSnapshotRecord[]>([]);
  const [costRecords, setCostRecords] = useState<CostRecord[]>([]);
  const [pricingConfigs, setPricingConfigs] = useState<PricingConfigRecord[]>([]);
  const [syncJobs, setSyncJobs] = useState<SyncJobRecord[]>([]);
  const [syncHistory, setSyncHistory] = useState<SyncHistoryRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [budget, setBudget] = useState<BudgetConfigRecord>(DEFAULT_BUDGET);
  const [settings, setSettings] = useState<UserSettingsRecord>(DEFAULT_SETTINGS);
  const [otelConfig, setOtelConfig] = useState<{
    configured: boolean;
    prefix: string | null;
    createdAtIso: string | null;
    lastUsedIso: string | null;
    eventsReceived: number;
  }>({
    configured: false,
    prefix: null,
    createdAtIso: null,
    lastUsedIso: null,
    eventsReceived: 0,
  });

  const isAuthorizedOwner = Boolean(
    user && user.emailVerified && user.email?.toLowerCase() === OWNER_EMAIL
  );

  // Sync HTML .dark class with settings.theme
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings.theme]);

  const apiFetch = useCallback(
    async (url: string, init: RequestInit = {}) => {
      const currentUser = auth.currentUser;
      const token = currentUser ? await currentUser.getIdToken() : '';
      const headers = new Headers(init.headers || {});
      headers.set('Content-Type', 'application/json');
      if (token) headers.set('Authorization', `Bearer ${token}`);
      if (appLockToken) headers.set('X-App-Lock-Token', appLockToken);

      const res = await fetch(url, { ...init, headers });
      if (res.status === 423) {
        setAccessLocked(true);
      }
      return res;
    },
    [appLockToken]
  );

  const loadCollection = useCallback(
    async <T extends { id: string }>(uid: string, subcol: string, maxRows = 200): Promise<T[]> => {
      const colPath = `users/${uid}/${subcol}`;
      try {
        const q = query(
          collection(db, 'users', uid, subcol),
          where('ownerId', '==', uid),
          limit(maxRows)
        );
        const snap = await getDocs(q);
        return snap.docs.map((d) => ({ ...(d.data() as Omit<T, 'id'>), id: d.id } as T));
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, colPath);
      }
    },
    []
  );

  const loadAllUserData = useCallback(
    async (currentUser: User) => {
      const uid = currentUser.uid;
      setLoadingData(true);
      setDataError(null);
      try {
        // Check server lock state
        const healthRes = await fetch('/api/health');
        if (healthRes.ok) {
          const h = (await healthRes.json()) as { accessLockConfigured?: boolean };
          if (h.accessLockConfigured && !appLockToken) {
            setAccessLocked(true);
          }
        }

        // Ensure UserProfile exists
        const userRef = doc(db, 'users', uid);
        let userSnap;
        try {
          userSnap = await getDoc(userRef);
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, `users/${uid}`);
        }

        if (!userSnap.exists()) {
          const newProfile = {
            uid,
            email: currentUser.email || OWNER_EMAIL,
            displayName: currentUser.displayName || 'Workspace Owner',
            onboardingCompleted: false,
            demoModeEnabled: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          try {
            await setDoc(userRef, newProfile);
          } catch (err) {
            handleFirestoreError(err, OperationType.CREATE, `users/${uid}`);
          }
          setProfile({
            uid,
            email: newProfile.email,
            displayName: newProfile.displayName,
            onboardingCompleted: false,
            demoModeEnabled: false,
          });
          setShowOnboarding(true);
        } else {
          const pData = userSnap.data() as UserProfile;
          setProfile(pData);
          setDemoMode(Boolean(pData.demoModeEnabled));
          if (!pData.onboardingCompleted) {
            setShowOnboarding(true);
          }
        }

        // Ensure Settings & Budget docs exist
        const settingsRef = doc(db, 'users', uid, 'settings', 'default');
        const settingsSnap = await getDoc(settingsRef);
        if (!settingsSnap.exists()) {
          const initSettings = {
            ...DEFAULT_SETTINGS,
            ownerId: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          const { id: _sId, ...settingsBody } = initSettings;
          await setDoc(settingsRef, settingsBody);
          setSettings({ ...DEFAULT_SETTINGS, ownerId: uid });
        } else {
          setSettings({ ...(settingsSnap.data() as UserSettingsRecord), id: 'default' });
        }

        const budgetRef = doc(db, 'users', uid, 'budgets', 'default');
        const budgetSnap = await getDoc(budgetRef);
        if (!budgetSnap.exists()) {
          const initBudget = {
            ...DEFAULT_BUDGET,
            ownerId: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          const { id: _bId, ...budgetBody } = initBudget;
          await setDoc(budgetRef, budgetBody);
          setBudget({ ...DEFAULT_BUDGET, ownerId: uid });
        } else {
          setBudget({ ...(budgetSnap.data() as BudgetConfigRecord), id: 'default' });
        }

        const [
          conns,
          subs,
          subUsage,
          accounts,
          usage,
          logs,
          snaps,
          costs,
          pricing,
          jobs,
          hist,
          notifs,
        ] = await Promise.all([
          loadCollection<ProviderConnection>(uid, 'providerConnections', 50),
          loadCollection<SubscriptionRecord>(uid, 'subscriptions', 50),
          loadCollection<SubscriptionUsageRecord>(uid, 'subscriptionUsage', 150),
          loadCollection<ApiAccountRecord>(uid, 'apiAccounts', 50),
          loadCollection<ApiUsageRecord>(uid, 'apiUsage', 400),
          loadCollection<ApiRequestLogRecord>(uid, 'apiRequestLogs', 200),
          loadCollection<UsageSnapshotRecord>(uid, 'usageSnapshots', 50),
          loadCollection<CostRecord>(uid, 'costRecords', 400),
          loadCollection<PricingConfigRecord>(uid, 'pricingConfigurations', 100),
          loadCollection<SyncJobRecord>(uid, 'syncJobs', 50),
          loadCollection<SyncHistoryRecord>(uid, 'syncHistory', 100),
          loadCollection<NotificationRecord>(uid, 'notifications', 100),
        ]);

        // Drain any background-synced records produced by server scheduler while tab was closed
        try {
          const pendingRes = await apiFetch('/api/sync/pending');
          if (pendingRes.ok) {
            const pending = (await pendingRes.json()) as {
              usageRecords?: ApiUsageRecord[];
              costRecords?: CostRecord[];
              snapshots?: UsageSnapshotRecord[];
              history?: SyncHistoryRecord[];
            };
            const existingSourceIds = new Set(usage.map((u) => u.sourceRecordId));
            for (const u of pending.usageRecords ?? []) {
              if (!existingSourceIds.has(u.sourceRecordId)) {
                const { id, isDemo: _d, ...body } = u;
                await setDoc(doc(db, 'users', uid, 'apiUsage', id), {
                  ...stripUndefined(body),
                  ownerId: uid,
                  createdAt: serverTimestamp(),
                });
                usage.push(u);
                existingSourceIds.add(u.sourceRecordId);
              }
            }
            const existingCostIds = new Set(costs.map((c) => c.sourceRecordId).filter(Boolean));
            for (const c of pending.costRecords ?? []) {
              if (!c.sourceRecordId || !existingCostIds.has(c.sourceRecordId)) {
                const { id, isDemo: _d, ...body } = c;
                await setDoc(doc(db, 'users', uid, 'costRecords', id), {
                  ...stripUndefined(body),
                  ownerId: uid,
                  createdAt: serverTimestamp(),
                });
                costs.push(c);
                if (c.sourceRecordId) existingCostIds.add(c.sourceRecordId);
              }
            }
            for (const h of pending.history ?? []) {
              const { id, isDemo: _d, ...body } = h;
              await setDoc(doc(db, 'users', uid, 'syncHistory', id), {
                ...stripUndefined(body),
                ownerId: uid,
                createdAt: serverTimestamp(),
              });
              hist.push(h);
            }
          }
        } catch {
          // Non-fatal if background drain fails when locked
        }

        setConnections(conns);
        setSubscriptions(subs);
        setSubscriptionUsage(subUsage);
        setApiAccounts(accounts);
        setApiUsage(usage.sort((a, b) => b.dateIso.localeCompare(a.dateIso)));
        setRequestLogs(logs.sort((a, b) => b.timestampIso.localeCompare(a.timestampIso)));
        setUsageSnapshots(snaps.sort((a, b) => b.retrievedAtIso.localeCompare(a.retrievedAtIso)));
        setCostRecords(costs.sort((a, b) => b.dateIso.localeCompare(a.dateIso)));
        setPricingConfigs(pricing);
        setSyncJobs(jobs);
        setSyncHistory(hist.sort((a, b) => b.startedAtIso.localeCompare(a.startedAtIso)));
        setNotifications(notifs.sort((a, b) => b.timestampIso.localeCompare(a.timestampIso)));
      } catch (err) {
        setDataError(err instanceof Error ? err.message : 'Failed to load workspace data.');
      } finally {
        setLoadingData(false);
      }
    },
    [apiFetch, appLockToken, loadCollection]
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setUser(fbUser);
      setAuthReady(true);
      if (fbUser && fbUser.emailVerified && fbUser.email?.toLowerCase() === OWNER_EMAIL) {
        loadAllUserData(fbUser);
      }
    });
    return unsub;
  }, [loadAllUserData]);

  const refreshOtelConfig = useCallback(async () => {
    if (!auth.currentUser || accessLocked) return;
    try {
      const res = await apiFetch('/api/otel/config');
      if (res.ok) {
        const meta = (await res.json()) as typeof otelConfig;
        setOtelConfig(meta);
      }
    } catch {
      // non-fatal
    }
  }, [apiFetch, accessLocked]);

  useEffect(() => {
    if (!isAuthorizedOwner || demoMode || accessLocked) return;
    refreshOtelConfig();
    const timer = setInterval(async () => {
      const currentUser = auth.currentUser;
      if (!currentUser) return;
      try {
        const pendingRes = await apiFetch('/api/sync/pending');
        if (!pendingRes.ok) return;
        const pending = (await pendingRes.json()) as {
          usageRecords?: ApiUsageRecord[];
          costRecords?: CostRecord[];
          history?: SyncHistoryRecord[];
        };
        const uid = currentUser.uid;
        let addedUsage: ApiUsageRecord[] = [];
        let addedCosts: CostRecord[] = [];
        let addedHist: SyncHistoryRecord[] = [];

        if ((pending.usageRecords?.length ?? 0) > 0) {
          for (const u of pending.usageRecords ?? []) {
            const { id, isDemo: _d, ...body } = u;
            await setDoc(doc(db, 'users', uid, 'apiUsage', id), {
              ...stripUndefined(body),
              ownerId: uid,
              createdAt: serverTimestamp(),
            });
            addedUsage.push(u);
          }
        }
        if ((pending.costRecords?.length ?? 0) > 0) {
          for (const c of pending.costRecords ?? []) {
            const { id, isDemo: _d, ...body } = c;
            await setDoc(doc(db, 'users', uid, 'costRecords', id), {
              ...stripUndefined(body),
              ownerId: uid,
              createdAt: serverTimestamp(),
            });
            addedCosts.push(c);
          }
        }
        if ((pending.history?.length ?? 0) > 0) {
          for (const h of pending.history ?? []) {
            const { id, isDemo: _d, ...body } = h;
            await setDoc(doc(db, 'users', uid, 'syncHistory', id), {
              ...stripUndefined(body),
              ownerId: uid,
              createdAt: serverTimestamp(),
            });
            addedHist.push(h);
          }
        }
        if (addedUsage.length > 0) {
          setApiUsage((prev) => {
            const seen = new Set(prev.map((x) => x.sourceRecordId));
            const unique = addedUsage.filter((x) => !seen.has(x.sourceRecordId));
            return unique.length > 0
              ? [...unique, ...prev].sort((a, b) => b.dateIso.localeCompare(a.dateIso))
              : prev;
          });
          refreshOtelConfig();
        }
        if (addedCosts.length > 0) {
          setCostRecords((prev) =>
            [...addedCosts, ...prev].sort((a, b) => b.dateIso.localeCompare(a.dateIso))
          );
        }
        if (addedHist.length > 0) {
          setSyncHistory((prev) =>
            [...addedHist, ...prev].sort((a, b) => b.startedAtIso.localeCompare(a.startedAtIso))
          );
        }
      } catch {
        // non-fatal poll failure
      }
    }, 10_000);
    return () => clearInterval(timer);
  }, [isAuthorizedOwner, demoMode, accessLocked, apiFetch, refreshOtelConfig]);

  // Demo mode isolation: never mix demo records with real Firestore records
  const demoBundle = useMemo(() => {
    if (!demoMode) return null;
    return buildDemoDataset(user?.uid || 'demo_owner');
  }, [demoMode, user?.uid]);

  const activeConnections = demoBundle ? demoBundle.connections : connections;
  const activeSubscriptions = demoBundle ? demoBundle.subscriptions : subscriptions;
  const activeApiAccounts = demoBundle ? demoBundle.apiAccounts : apiAccounts;
  const activeApiUsage = demoBundle ? demoBundle.apiUsage : apiUsage;
  const activeRequestLogs = demoBundle ? demoBundle.requestLogs : requestLogs;
  const activeCostRecords = demoBundle ? demoBundle.costRecords : costRecords;
  const activeSyncJobs = demoBundle ? demoBundle.syncJobs : syncJobs;
  const activeSyncHistory = demoBundle ? demoBundle.syncHistory : syncHistory;
  const activeBudget = demoBundle ? demoBundle.budget : budget;

  const activeNotifications = useMemo(() => {
    const base = demoBundle ? demoBundle.notifications : notifications;
    // Merge dynamic threshold alerts without duplicating existing unread alerts
    const summaryNow = computeDashboardSummary({
      connections: activeConnections,
      subscriptions: activeSubscriptions,
      apiAccounts: activeApiAccounts,
      apiUsage: activeApiUsage,
      costRecords: activeCostRecords,
      bounds: getDateRangeBounds('this_month'),
      currency: settings.currency,
    });
    const auto = deriveAutomatedAlerts({
      subscriptions: activeSubscriptions,
      monthlyApiSpend: summaryNow.monthlyApiExpenditure,
      combinedMonthlySpend: summaryNow.combinedMonthlyExpenditure,
      budget: activeBudget,
      currency: settings.currency,
      quotaThresholdPct: settings.quotaAlertThresholdPct,
      renewalReminderDays: settings.renewalReminderDays,
    });
    const existingTitles = new Set(base.map((n) => n.title));
    const synthetic: NotificationRecord[] = auto
      .filter((a) => !existingTitles.has(a.title))
      .map((a, i) => ({
        ...a,
        id: `auto_alert_${i}`,
        ownerId: user?.uid || 'owner',
        isDemo: demoMode,
      }));
    return [...synthetic, ...base];
  }, [
    demoBundle,
    notifications,
    activeConnections,
    activeSubscriptions,
    activeApiAccounts,
    activeApiUsage,
    activeCostRecords,
    activeBudget,
    settings.currency,
    settings.quotaAlertThresholdPct,
    settings.renewalReminderDays,
    user?.uid,
    demoMode,
  ]);

  const bounds = useMemo(
    () => getDateRangeBounds(datePreset, customStartDate, customEndDate),
    [datePreset, customStartDate, customEndDate]
  );

  const summary = useMemo(
    () =>
      computeDashboardSummary({
        connections: activeConnections,
        subscriptions: activeSubscriptions,
        apiAccounts: activeApiAccounts,
        apiUsage: activeApiUsage,
        costRecords: activeCostRecords,
        bounds,
        currency: settings.currency,
      }),
    [
      activeConnections,
      activeSubscriptions,
      activeApiAccounts,
      activeApiUsage,
      activeCostRecords,
      bounds,
      settings.currency,
    ]
  );

  // Actions
  const signInWithGoogle = async () => {
    await signInWithPopup(auth, googleProvider);
  };

  const logout = async () => {
    setAppLockToken('');
    setAccessLocked(false);
    await signOut(auth);
  };

  const unlockApp = async (passcode: string) => {
    setUnlockError(null);
    const currentUser = auth.currentUser;
    if (!currentUser) return false;
    const token = await currentUser.getIdToken();
    const res = await fetch('/api/auth/unlock', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ passcode }),
    });
    const data = (await res.json()) as { lockToken?: string; error?: string };
    if (!res.ok || !data.lockToken) {
      setUnlockError(data.error || 'Incorrect passcode.');
      return false;
    }
    setAppLockToken(data.lockToken);
    setAccessLocked(false);
    return true;
  };

  const configureAccessLock = async (enabled: boolean, passcode: string) => {
    const res = await apiFetch('/api/auth/lock-config', {
      method: 'POST',
      body: JSON.stringify({ enabled, passcode }),
    });
    const data = (await res.json()) as { enabled?: boolean; lockToken?: string | null; error?: string };
    if (!res.ok) throw new Error(data.error || 'Failed to update access lock.');
    if (data.lockToken) setAppLockToken(data.lockToken);
    else setAppLockToken('');
    await updateSettings({ accessProtectionEnabled: enabled });
  };

  const enableDemoMode = async () => {
    setDemoMode(true);
    if (user && isAuthorizedOwner) {
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          demoModeEnabled: true,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
      }
    }
  };

  const disableAndRemoveDemoData = async () => {
    setDemoMode(false);
    if (user && isAuthorizedOwner) {
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          demoModeEnabled: false,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
      }
    }
  };

  const addSubscription = async (sub: Omit<SubscriptionRecord, 'id' | 'ownerId'>) => {
    if (demoMode) {
      throw new Error('Exit Demo Mode before adding real persistent subscriptions.');
    }
    if (!user) throw new Error('Sign in required.');
    const uid = user.uid;
    const id = makeId('sub');
    const payload = stripUndefined({
      ...sub,
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    try {
      await setDoc(doc(db, 'users', uid, 'subscriptions', id), payload);
      // Also ensure provider connection entry reflects subscription
      const connId = `conn_${sub.providerId}`;
      await setDoc(doc(db, 'users', uid, 'providerConnections', connId), {
        ownerId: uid,
        providerId: sub.providerId,
        category: 'subscription',
        status: sub.quotaSupported ? 'connected' : 'unsupported_usage_endpoint',
        authMethod: sub.dataSource,
        health: 'healthy',
        lastSyncAt: new Date().toISOString(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      // Record subscription cost entry
      const costId = makeId('cost');
      await setDoc(doc(db, 'users', uid, 'costRecords', costId), {
        ownerId: uid,
        providerId: sub.providerId,
        category: 'subscription',
        amount: sub.price,
        currency: sub.currency,
        dateIso: new Date().toISOString(),
        costType: 'manual_payment',
        sourceRecordId: id,
        verificationStatus: 'manually_entered',
        createdAt: serverTimestamp(),
      });
      await loadAllUserData(user);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}/subscriptions/${id}`);
    }
  };

  const updateSubscription = async (id: string, patch: Partial<SubscriptionRecord>) => {
    if (demoMode) throw new Error('Exit Demo Mode to modify real subscriptions.');
    if (!user) throw new Error('Sign in required.');
    const uid = user.uid;
    const { id: _id, ownerId: _o, isDemo: _d, ...rest } = patch as Record<string, unknown>;
    try {
      await updateDoc(doc(db, 'users', uid, 'subscriptions', id), {
        ...stripUndefined(rest),
        lastUpdatedIso: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });
      await loadAllUserData(user);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/subscriptions/${id}`);
    }
  };

  const deleteSubscription = async (id: string) => {
    if (demoMode) throw new Error('Exit Demo Mode to delete real subscriptions.');
    if (!user) throw new Error('Sign in required.');
    const uid = user.uid;
    try {
      await deleteDoc(doc(db, 'users', uid, 'subscriptions', id));
      setSubscriptions((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${uid}/subscriptions/${id}`);
    }
  };

  const logSubscriptionUsage = async (params: {
    subscriptionId: string;
    amount: number;
    model?: string;
  }) => {
    if (demoMode) throw new Error('Exit Demo Mode to log real subscription usage.');
    if (!user) throw new Error('Sign in required.');
    const uid = user.uid;
    const sub = subscriptions.find((s) => s.id === params.subscriptionId);
    if (!sub) return;
    const nextConsumed = (sub.consumedQuota ?? 0) + params.amount;
    const usageId = makeId('subu');
    const nowIso = new Date().toISOString();
    try {
      await setDoc(
        doc(db, 'users', uid, 'subscriptionUsage', usageId),
        stripUndefined({
          ownerId: uid,
          subscriptionId: sub.id,
          providerId: sub.providerId,
          model: params.model,
          amount: params.amount,
          measurementType: sub.measurementType,
          recordedAtIso: nowIso,
          dataSource: 'Manual Quota Log',
          verificationStatus: 'manually_entered',
          createdAt: serverTimestamp(),
        })
      );
      await updateDoc(doc(db, 'users', uid, 'subscriptions', sub.id), {
        consumedQuota: nextConsumed,
        lastUpdatedIso: nowIso,
        updatedAt: serverTimestamp(),
      });
      await loadAllUserData(user);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/subscriptionUsage/${usageId}`);
    }
  };

  const addApiCredential: AppDataContextValue['addApiCredential'] = async (params) => {
    if (demoMode) throw new Error('Exit Demo Mode before saving real API credentials.');
    if (!user) throw new Error('Sign in required.');
    const uid = user.uid;

    const res = await apiFetch('/api/credentials', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    const data = (await res.json()) as {
      credential?: {
        id: string;
        providerId: string;
        accountName: string;
        maskedKey: string;
        keyType: KeyType;
        orgOrProjectId?: string;
        status: ApiAccountRecord['credentialStatus'];
        lastValidatedIso?: string;
      };
      validationMessage?: string;
      error?: string;
    };
    if (!res.ok || !data.credential) {
      throw new Error(data.error || 'Failed to store credential securely.');
    }

    const cred = data.credential;
    const accountId = cred.id;
    try {
      await setDoc(
        doc(db, 'users', uid, 'apiAccounts', accountId),
        stripUndefined({
          ownerId: uid,
          providerId: cred.providerId,
          accountName: cred.accountName,
          credentialId: cred.id,
          maskedKey: cred.maskedKey,
          keyType: cred.keyType,
          orgOrProjectId: cred.orgOrProjectId,
          credentialStatus: cred.status,
          syncFrequency: params.syncFrequency,
          lastValidatedIso: cred.lastValidatedIso,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      await setDoc(
        doc(db, 'users', uid, 'providerConnections', `conn_${cred.providerId}`),
        stripUndefined({
          ownerId: uid,
          providerId: cred.providerId,
          category: 'api',
          status:
            cred.status === 'valid'
              ? 'connected'
              : cred.status === 'insufficient_scope'
                ? 'permission_insufficient'
                : 'auth_required',
          authMethod: `${cred.keyType} key`,
          health: cred.status === 'valid' ? 'healthy' : 'degraded',
          lastSyncAt: new Date().toISOString(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      await setDoc(
        doc(db, 'users', uid, 'syncJobs', accountId),
        stripUndefined({
          ownerId: uid,
          accountId,
          providerId: cred.providerId,
          frequency: params.syncFrequency,
          enabled: params.syncFrequency !== 'manual' && cred.status !== 'invalid',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      await loadAllUserData(user);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}/apiAccounts/${accountId}`);
    }
    return { validationMessage: data.validationMessage || 'Saved securely.' };
  };

  const validateApiCredential = async (accountId: string, credentialId: string) => {
    if (!user || demoMode) return 'Demo mode active.';
    const uid = user.uid;
    const res = await apiFetch(`/api/credentials/${encodeURIComponent(credentialId)}/validate`, {
      method: 'POST',
    });
    const data = (await res.json()) as {
      credential?: { status: ApiAccountRecord['credentialStatus']; keyType: KeyType; lastValidatedIso?: string };
      validation?: { message: string };
      error?: string;
    };
    if (!res.ok || !data.credential) throw new Error(data.error || 'Validation failed.');
    await updateDoc(doc(db, 'users', uid, 'apiAccounts', accountId), {
      credentialStatus: data.credential.status,
      keyType: data.credential.keyType,
      lastValidatedIso: data.credential.lastValidatedIso || new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
    await loadAllUserData(user);
    return data.validation?.message || 'Validated.';
  };

  const rotateApiCredential: AppDataContextValue['rotateApiCredential'] = async (params) => {
    if (!user || demoMode) return;
    const uid = user.uid;
    const res = await apiFetch(`/api/credentials/${encodeURIComponent(params.credentialId)}`, {
      method: 'PATCH',
      body: JSON.stringify(params),
    });
    const data = (await res.json()) as {
      credential?: { accountName: string; maskedKey: string; keyType: KeyType; orgOrProjectId?: string };
      error?: string;
    };
    if (!res.ok || !data.credential) throw new Error(data.error || 'Failed to rotate credential.');
    await updateDoc(
      doc(db, 'users', uid, 'apiAccounts', params.accountId),
      stripUndefined({
        accountName: data.credential.accountName,
        maskedKey: data.credential.maskedKey,
        keyType: data.credential.keyType,
        orgOrProjectId: data.credential.orgOrProjectId,
        updatedAt: serverTimestamp(),
      })
    );
    await loadAllUserData(user);
  };

  const deleteApiCredential = async (accountId: string, credentialId: string) => {
    if (!user || demoMode) return;
    const uid = user.uid;
    await apiFetch(`/api/credentials/${encodeURIComponent(credentialId)}`, { method: 'DELETE' });
    await deleteDoc(doc(db, 'users', uid, 'apiAccounts', accountId));
    try {
      await deleteDoc(doc(db, 'users', uid, 'syncJobs', accountId));
    } catch {
      // ignore if absent
    }
    await loadAllUserData(user);
  };

  const syncAccountNow = async (account: ApiAccountRecord): Promise<string> => {
    if (demoMode) return 'Demo mode: live provider sync disabled on sample accounts.';
    if (!user) throw new Error('Sign in required.');
    const uid = user.uid;

    const res = await apiFetch(`/api/sync/${encodeURIComponent(account.credentialId)}`, {
      method: 'POST',
      body: JSON.stringify({
        accountId: account.id,
        frequency: account.syncFrequency,
        lookbackDays: 30,
      }),
    });
    const data = (await res.json()) as {
      result: SyncHistoryRecord['result'];
      historyRecord: SyncHistoryRecord;
      usageRecords: ApiUsageRecord[];
      costRecords: CostRecord[];
      snapshots: UsageSnapshotRecord[];
      balanceAmount?: number;
      balanceCurrency?: string;
      errorMessage?: string;
    };
    if (!res.ok) throw new Error(data.errorMessage || 'Sync failed.');

    // Deduplicate by sourceRecordId before writing to Firestore
    const existingUsageIds = new Set(apiUsage.map((u) => u.sourceRecordId));
    for (const u of data.usageRecords ?? []) {
      if (!existingUsageIds.has(u.sourceRecordId)) {
        const { id, isDemo: _d, ...body } = u;
        await setDoc(
          doc(db, 'users', uid, 'apiUsage', id),
          stripUndefined({ ...body, ownerId: uid, createdAt: serverTimestamp() })
        );
        existingUsageIds.add(u.sourceRecordId);
      }
    }

    const existingCostIds = new Set(costRecords.map((c) => c.sourceRecordId).filter(Boolean));
    for (const c of data.costRecords ?? []) {
      if (!c.sourceRecordId || !existingCostIds.has(c.sourceRecordId)) {
        const { id, isDemo: _d, ...body } = c;
        await setDoc(
          doc(db, 'users', uid, 'costRecords', id),
          stripUndefined({ ...body, ownerId: uid, createdAt: serverTimestamp() })
        );
      }
    }

    for (const s of data.snapshots ?? []) {
      const { id, isDemo: _d, ...body } = s;
      await setDoc(
        doc(db, 'users', uid, 'usageSnapshots', id),
        stripUndefined({ ...body, ownerId: uid, createdAt: serverTimestamp() })
      );
    }

    if (data.historyRecord) {
      const { id, isDemo: _d, ...hBody } = data.historyRecord;
      await setDoc(
        doc(db, 'users', uid, 'syncHistory', id),
        stripUndefined({ ...hBody, ownerId: uid, createdAt: serverTimestamp() })
      );
    }

    await updateDoc(
      doc(db, 'users', uid, 'apiAccounts', account.id),
      stripUndefined({
        lastSyncIso: data.historyRecord?.startedAtIso || new Date().toISOString(),
        lastSyncStatus: data.result,
        balanceAmount: data.balanceAmount,
        balanceCurrency: data.balanceCurrency,
        updatedAt: serverTimestamp(),
      })
    );

    if (data.result === 'failed') {
      const notifId = makeId('notif');
      await setDoc(doc(db, 'users', uid, 'notifications', notifId), {
        ownerId: uid,
        type: 'sync_failed',
        severity: 'critical',
        title: `${account.accountName} synchronization failed`,
        message: data.errorMessage || 'Upstream provider returned an error.',
        providerId: account.providerId,
        read: false,
        timestampIso: new Date().toISOString(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await loadAllUserData(user);
    return data.errorMessage || `Synced ${data.usageRecords?.length ?? 0} usage and ${data.costRecords?.length ?? 0} cost records.`;
  };

  const syncAllAccounts = async () => {
    if (demoMode || !user) return;
    for (const acc of apiAccounts) {
      try {
        await syncAccountNow(acc);
      } catch {
        // Individual sync failure recorded inside syncAccountNow
      }
    }
  };

  const updateSyncSchedule = async (account: ApiAccountRecord, frequency: SyncFrequency, enabled: boolean) => {
    if (demoMode || !user) return;
    const uid = user.uid;
    await apiFetch('/api/sync-jobs', {
      method: 'POST',
      body: JSON.stringify({
        credentialId: account.credentialId,
        accountId: account.id,
        providerId: account.providerId,
        frequency,
        enabled,
      }),
    });
    await updateDoc(doc(db, 'users', uid, 'apiAccounts', account.id), {
      syncFrequency: frequency,
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'users', uid, 'syncJobs', account.id), {
      ownerId: uid,
      accountId: account.id,
      providerId: account.providerId,
      frequency,
      enabled,
      lastRunIso: account.lastSyncIso || '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await loadAllUserData(user);
  };

  const disconnectProvider = async (providerId: string) => {
    if (demoMode || !user) return;
    const uid = user.uid;
    const matchingAccounts = apiAccounts.filter((a) => a.providerId === providerId);
    for (const acc of matchingAccounts) {
      await deleteApiCredential(acc.id, acc.credentialId);
    }
    const matchingSubs = subscriptions.filter((s) => s.providerId === providerId);
    for (const sub of matchingSubs) {
      await deleteSubscription(sub.id);
    }
    try {
      await deleteDoc(doc(db, 'users', uid, 'providerConnections', `conn_${providerId}`));
    } catch {
      // ignore if absent
    }
    await loadAllUserData(user);
  };

  const sendProxyRequest: AppDataContextValue['sendProxyRequest'] = async ({ account, model, prompt }) => {
    if (demoMode) {
      return { ok: false, error: 'Universal Proxy requires a real connected API account (exit Demo Mode).' };
    }
    if (!user) return { ok: false, error: 'Sign in required.' };
    const uid = user.uid;
    const customPrice = pricingConfigs.find(
      (p) => p.providerId === account.providerId && p.model === model
    );

    const res = await apiFetch('/api/proxy/chat', {
      method: 'POST',
      body: JSON.stringify({
        credentialId: account.credentialId,
        accountId: account.id,
        model,
        prompt,
        detailedLogging: settings.detailedProxyLogging,
        customPricing: customPrice
          ? {
              inputPerM: customPrice.inputPricePerMillion,
              outputPerM: customPrice.outputPricePerMillion,
              cachedPerM: customPrice.cachedPricePerMillion,
            }
          : undefined,
      }),
    });

    const data = (await res.json()) as {
      ok: boolean;
      replyText?: string;
      error?: string;
      log: Omit<ApiRequestLogRecord, 'id'>;
    };

    if (data.log) {
      const logId = makeId('proxy');
      await setDoc(
        doc(db, 'users', uid, 'apiRequestLogs', logId),
        stripUndefined({ ...data.log, ownerId: uid, createdAt: serverTimestamp() })
      );
      if (data.ok && data.log.totalTokens > 0) {
        const usageId = makeId('uproxy');
        const dayStr = data.log.timestampIso.slice(0, 10);
        await setDoc(
          doc(db, 'users', uid, 'apiUsage', usageId),
          stripUndefined({
            ownerId: uid,
            accountId: account.id,
            providerId: account.providerId,
            model,
            sourceRecordId: logId,
            reportingPeriod: dayStr,
            dateIso: data.log.timestampIso,
            requests: 1,
            inputTokens: data.log.inputTokens,
            outputTokens: data.log.outputTokens,
            cachedTokens: data.log.cachedTokens ?? 0,
            totalTokens: data.log.totalTokens,
            avgLatencyMs: data.log.durationMs,
            costUsd: data.log.costUsd,
            costType: 'estimated_token_cost',
            dataSource: 'Universal AI API Proxy',
            verificationStatus: 'locally_calculated',
            retrievedAtIso: data.log.timestampIso,
            createdAt: serverTimestamp(),
          })
        );
      }
      await loadAllUserData(user);
    }

    return {
      ok: data.ok,
      replyText: data.replyText,
      error: data.error,
      tokens: data.log?.totalTokens,
      costUsd: data.log?.costUsd,
    };
  };

  const importUsageCsv = async (csvText: string, defaultProviderId: string): Promise<number> => {
    if (demoMode || !user) throw new Error('Sign in and exit Demo Mode before importing CSV records.');
    const uid = user.uid;
    const lines = csvText.trim().split(/\r?\n/).filter(Boolean);
    if (lines.length < 2) return 0;

    const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
    let imported = 0;

    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',').map((c) => c.trim());
      const get = (name: string) => {
        const idx = headers.findIndex((h) => h.includes(name));
        return idx >= 0 ? cols[idx] : '';
      };

      const dateVal = get('date') || new Date().toISOString().slice(0, 10);
      const dateIso = dateVal.includes('T') ? dateVal : `${dateVal}T12:00:00.000Z`;
      const providerId = get('provider') || defaultProviderId;
      const model = get('model') || 'imported-model';
      const inputTokens = Number(get('input') || 0) || 0;
      const outputTokens = Number(get('output') || 0) || 0;
      const requests = Number(get('request') || 1) || 1;
      const costUsd = Number(get('cost') || get('usd') || 0) || 0;
      const id = makeId('csv');

      await setDoc(doc(db, 'users', uid, 'apiUsage', id), {
        ownerId: uid,
        accountId: `csv_${providerId}`,
        providerId,
        model,
        sourceRecordId: `csv_${dateVal}_${providerId}_${model}_${i}`,
        reportingPeriod: dateVal.slice(0, 10),
        dateIso,
        requests,
        inputTokens,
        outputTokens,
        totalTokens: inputTokens + outputTokens,
        costUsd,
        costType: costUsd > 0 ? 'actual_billed' : 'unavailable',
        dataSource: 'CSV Import',
        verificationStatus: 'manually_entered',
        retrievedAtIso: new Date().toISOString(),
        createdAt: serverTimestamp(),
      });

      if (costUsd > 0) {
        await setDoc(doc(db, 'users', uid, 'costRecords', makeId('csvcost')), {
          ownerId: uid,
          providerId,
          category: 'api',
          model,
          amount: costUsd,
          currency: 'USD',
          dateIso,
          costType: 'manual_payment',
          sourceRecordId: id,
          verificationStatus: 'manually_entered',
          createdAt: serverTimestamp(),
        });
      }
      imported++;
    }
    await loadAllUserData(user);
    return imported;
  };

  const addManualCostRecord = async (record: Omit<CostRecord, 'id' | 'ownerId'>) => {
    if (demoMode || !user) throw new Error('Sign in and exit Demo Mode to record payments.');
    const uid = user.uid;
    const id = makeId('cost');
    await setDoc(
      doc(db, 'users', uid, 'costRecords', id),
      stripUndefined({ ...record, ownerId: uid, createdAt: serverTimestamp() })
    );
    await loadAllUserData(user);
  };

  const upsertPricingConfig: AppDataContextValue['upsertPricingConfig'] = async (cfg) => {
    if (demoMode || !user) return;
    const uid = user.uid;
    const id = cfg.id || makeId('price');
    await setDoc(
      doc(db, 'users', uid, 'pricingConfigurations', id),
      stripUndefined({
        ...cfg,
        ownerId: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await loadAllUserData(user);
  };

  const updateBudgetConfig = async (patch: Partial<BudgetConfigRecord>) => {
    const merged: BudgetConfigRecord = { ...budget, ...patch };
    merged.combinedMonthlyBudget =
      patch.combinedMonthlyBudget ??
      Number((merged.monthlyApiBudget + merged.monthlySubscriptionBudget).toFixed(2));
    setBudget(merged);
    if (user && isAuthorizedOwner && !demoMode) {
      const { id: _id, ...body } = merged;
      await updateDoc(doc(db, 'users', user.uid, 'budgets', 'default'), {
        ...body,
        ownerId: user.uid,
        updatedAt: serverTimestamp(),
      });
    }
  };

  const updateSettings = async (patch: Partial<UserSettingsRecord>) => {
    const merged: UserSettingsRecord = { ...settings, ...patch };
    setSettings(merged);
    if (user && isAuthorizedOwner) {
      const { id: _id, ...body } = merged;
      await updateDoc(doc(db, 'users', user.uid, 'settings', 'default'), {
        ...body,
        ownerId: user.uid,
        updatedAt: serverTimestamp(),
      });
    }
  };

  const toggleTheme = async () => {
    const nextTheme = settings.theme === 'dark' ? 'light' : 'dark';
    await updateSettings({ theme: nextTheme });
  };

  const markNotificationRead = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    if (user && !demoMode && !id.startsWith('auto_alert_')) {
      await updateDoc(doc(db, 'users', user.uid, 'notifications', id), {
        read: true,
        updatedAt: serverTimestamp(),
      });
    }
  };

  const markAllNotificationsRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    if (user && !demoMode) {
      for (const n of notifications.filter((x) => !x.read)) {
        await updateDoc(doc(db, 'users', user.uid, 'notifications', n.id), {
          read: true,
          updatedAt: serverTimestamp(),
        });
      }
    }
  };

  const completeOnboarding = async () => {
    setShowOnboarding(false);
    if (user && isAuthorizedOwner) {
      await updateDoc(doc(db, 'users', user.uid), {
        onboardingCompleted: true,
        updatedAt: serverTimestamp(),
      });
    }
  };

  const exportAllDataJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      demoMode,
      subscriptions: activeSubscriptions,
      apiAccounts: activeApiAccounts,
      apiUsage: activeApiUsage,
      costRecords: activeCostRecords,
      syncHistory: activeSyncHistory,
      budget: activeBudget,
      settings,
    };
    downloadTextFile(
      `ai-usage-intelligence-backup-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8;'
    );
  };

  const exportUsageCsv = () => {
    const header = [
      'Date',
      'Provider',
      'Model',
      'Category',
      'Requests',
      'Input Tokens',
      'Output Tokens',
      'Cached Tokens',
      'Total Tokens',
      'Cost USD',
      'Data Source',
      'Verification Status',
    ].join(',');
    const rows = activeApiUsage.map((r) =>
      [
        r.dateIso,
        r.providerId,
        `"${r.model}"`,
        'api',
        r.requests,
        r.inputTokens,
        r.outputTokens,
        r.cachedTokens ?? 0,
        r.totalTokens,
        r.costUsd,
        `"${r.dataSource}"`,
        r.verificationStatus,
      ].join(',')
    );
    downloadTextFile(
      `ai-usage-history-${new Date().toISOString().slice(0, 10)}.csv`,
      [header, ...rows].join('\n')
    );
  };

  const refreshData = async () => {
    if (user && isAuthorizedOwner) {
      await loadAllUserData(user);
      await refreshOtelConfig();
    }
  };

  const generateOtelToken = async (): Promise<string> => {
    const res = await apiFetch('/api/otel/token', { method: 'POST' });
    const data = (await res.json()) as { token?: string; meta?: typeof otelConfig; error?: string };
    if (!res.ok || !data.token) {
      throw new Error(data.error || 'Failed to generate OTel ingest token.');
    }
    if (data.meta) setOtelConfig(data.meta);
    return data.token;
  };

  const revokeOtelToken = async (): Promise<void> => {
    const res = await apiFetch('/api/otel/token', { method: 'DELETE' });
    if (!res.ok) throw new Error('Failed to revoke OTel ingest token.');
    setOtelConfig({
      configured: false,
      prefix: null,
      createdAtIso: null,
      lastUsedIso: null,
      eventsReceived: 0,
    });
  };

  const value: AppDataContextValue = {
    user,
    authReady,
    isAuthorizedOwner,
    loadingData,
    dataError,
    accessLocked,
    unlockError,
    demoMode,
    showOnboarding,
    setShowOnboarding,
    datePreset,
    setDatePreset,
    customStartDate,
    setCustomStartDate,
    customEndDate,
    setCustomEndDate,
    profile,
    connections: activeConnections,
    subscriptions: activeSubscriptions,
    subscriptionUsage,
    apiAccounts: activeApiAccounts,
    apiUsage: activeApiUsage,
    requestLogs: activeRequestLogs,
    usageSnapshots,
    costRecords: activeCostRecords,
    pricingConfigs,
    syncJobs: activeSyncJobs,
    syncHistory: activeSyncHistory,
    notifications: activeNotifications,
    budget: activeBudget,
    settings,
    summary,
    signInWithGoogle,
    logout,
    unlockApp,
    configureAccessLock,
    enableDemoMode,
    disableAndRemoveDemoData,
    addSubscription,
    updateSubscription,
    deleteSubscription,
    logSubscriptionUsage,
    addApiCredential,
    validateApiCredential,
    rotateApiCredential,
    deleteApiCredential,
    syncAccountNow,
    syncAllAccounts,
    updateSyncSchedule,
    disconnectProvider,
    sendProxyRequest,
    importUsageCsv,
    addManualCostRecord,
    upsertPricingConfig,
    updateBudgetConfig,
    updateSettings,
    toggleTheme,
    markNotificationRead,
    markAllNotificationsRead,
    completeOnboarding,
    exportAllDataJson,
    exportUsageCsv,
    refreshData,
    otelConfig,
    refreshOtelConfig,
    generateOtelToken,
    revokeOtelToken,
  };

  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
}

export function useAppData() {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error('useAppData must be used inside AppDataProvider');
  return ctx;
}
