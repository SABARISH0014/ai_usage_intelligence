import React, { useState } from 'react';
import { Activity, Lock, ShieldAlert, Sparkles } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppDataProvider, OWNER_EMAIL, useAppData } from './context/AppDataContext';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { OnboardingModal } from './components/OnboardingModal';
import { AddCredentialModal } from './components/AddCredentialModal';
import { OverviewPage } from './pages/OverviewPage';
import { SubscriptionsPage } from './pages/SubscriptionsPage';
import { ApiUsagePage } from './pages/ApiUsagePage';
import { ConnectionsPage } from './pages/ConnectionsPage';
import { TokenAnalyticsPage } from './pages/TokenAnalyticsPage';
import { CostAnalyticsPage } from './pages/CostAnalyticsPage';
import { UsageHistoryPage } from './pages/UsageHistoryPage';
import { PredictionsPage } from './pages/PredictionsPage';
import { AlertsPage } from './pages/AlertsPage';
import { ReportsPage } from './pages/ReportsPage';
import { IntegrationsPage } from './pages/IntegrationsPage';
import { SettingsPage } from './pages/SettingsPage';
import type { NavPageId } from './shared/types';

function WorkspaceContent() {
  const {
    user,
    authReady,
    isAuthorizedOwner,
    loadingData,
    dataError,
    accessLocked,
    unlockError,
    demoMode,
    signInWithGoogle,
    logout,
    unlockApp,
    enableDemoMode,
  } = useAppData();

  const [activePage, setActivePage] = useState<NavPageId>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [credentialModalOpen, setCredentialModalOpen] = useState(false);
  const [credentialDefaultProvider, setCredentialDefaultProvider] = useState('openai_api');
  const [passcodeInput, setPasscodeInput] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authErr, setAuthErr] = useState<string | null>(null);

  const openAddCredential = (providerId?: string) => {
    if (providerId) setCredentialDefaultProvider(providerId);
    setCredentialModalOpen(true);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#09090b] text-slate-600 dark:text-zinc-400 text-sm">
        Initializing AI Usage Intelligence...
      </div>
    );
  }

  // Sign-In & Owner Restriction Gate (Demo Mode remains accessible safely in-memory if requested)
  if (!isAuthorizedOwner && !demoMode) {
    const wrongAccount = Boolean(user && !isAuthorizedOwner);
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#09090b] p-6">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-7 space-y-6 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-600 via-blue-600 to-cyan-500 flex items-center justify-center">
              <Activity className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="font-display text-lg font-semibold text-slate-900 dark:text-zinc-100">
                AI Usage Intelligence
              </h1>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                All Your AI Accounts. One Intelligent Dashboard.
              </p>
            </div>
          </div>

          {wrongAccount ? (
            <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300 space-y-2">
              <div className="flex items-center gap-2 font-semibold">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>Restricted Personal Workspace</span>
              </div>
              <p>
                Signed in as <span className="font-mono">{user?.email}</span>, which is not authorized for this personal workspace (restricted to{' '}
                <span className="font-mono">{OWNER_EMAIL}</span>).
              </p>
              <button
                onClick={logout}
                className="mt-1 px-3 py-1.5 rounded-lg bg-rose-600 text-white font-medium hover:bg-rose-500"
              >
                Sign out and switch account
              </button>
            </div>
          ) : (
            <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">
              Sign in with your verified owner Google account (<span className="font-mono text-xs">{OWNER_EMAIL}</span>) to access your encrypted API vault, consumer subscriptions, and Firestore analytics.
            </p>
          )}

          {authErr && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-600 dark:text-rose-300">
              {authErr}
            </div>
          )}

          <div className="space-y-2.5">
            {!wrongAccount && (
              <button
                disabled={authBusy}
                onClick={async () => {
                  setAuthErr(null);
                  setAuthBusy(true);
                  try {
                    await signInWithGoogle();
                  } catch (err) {
                    setAuthErr(err instanceof Error ? err.message : 'Google Sign-In failed.');
                  } finally {
                    setAuthBusy(false);
                  }
                }}
                className="w-full py-2.5 px-4 rounded-xl text-sm font-medium bg-gradient-to-r from-violet-600 to-blue-600 text-white hover:from-violet-500 hover:to-blue-500 disabled:opacity-50 transition-all"
              >
                {authBusy ? 'Signing in...' : 'Sign in with Google'}
              </button>
            )}

            <button
              onClick={enableDemoMode}
              className="w-full py-2.5 px-4 rounded-xl text-xs font-medium border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-900 flex items-center justify-center gap-2"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              <span>Preview Interactive Demo Mode</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Secondary App-Level Passcode Lock Gate
  if (accessLocked && !demoMode) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#09090b] p-6">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await unlockApp(passcodeInput);
            if (ok) setPasscodeInput('');
          }}
          className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-6 space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <Lock className="w-5 h-5 text-violet-500" />
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-zinc-100">
              Workspace Locked
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            Enter your application access passcode to unlock encrypted API vault operations.
          </p>
          <input
            type="password"
            required
            autoFocus
            placeholder="Enter workspace passcode"
            value={passcodeInput}
            onChange={(e) => setPasscodeInput(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-sm"
          />
          {unlockError && (
            <div className="text-xs text-rose-500">{unlockError}</div>
          )}
          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={logout}
              className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-zinc-200"
            >
              Sign out
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-xs font-medium bg-violet-600 text-white hover:bg-violet-500"
            >
              Unlock Workspace
            </button>
          </div>
        </form>
      </div>
    );
  }

  const renderPage = () => {
    switch (activePage) {
      case 'overview':
        return (
          <OverviewPage
            onNavigate={setActivePage}
            onOpenAddCredential={() => openAddCredential()}
          />
        );
      case 'subscriptions':
        return <SubscriptionsPage />;
      case 'api-usage':
        return <ApiUsagePage onOpenAddCredential={() => openAddCredential()} />;
      case 'connections':
        return (
          <ConnectionsPage
            onOpenAddCredential={openAddCredential}
            onNavigate={setActivePage}
          />
        );
      case 'token-analytics':
        return <TokenAnalyticsPage />;
      case 'cost-analytics':
        return <CostAnalyticsPage />;
      case 'history':
        return <UsageHistoryPage />;
      case 'predictions':
        return <PredictionsPage />;
      case 'alerts':
        return <AlertsPage onNavigate={setActivePage} />;
      case 'reports':
        return <ReportsPage />;
      case 'integrations':
        return <IntegrationsPage />;
      case 'settings':
        return <SettingsPage onOpenAddCredential={() => openAddCredential()} />;
    }
  };

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#09090b] text-slate-900 dark:text-zinc-100">
      <Sidebar
        activePage={activePage}
        onSelectPage={setActivePage}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          activePage={activePage}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenAddCredential={() => openAddCredential()}
        />

        <main className="flex-1 px-4 sm:px-6 py-6 max-w-[1440px] w-full mx-auto">
          {dataError && (
            <div className="mb-4 px-4 py-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
              {dataError}
            </div>
          )}
          {loadingData ? (
            <div className="py-12 text-center text-xs text-slate-500 dark:text-zinc-400">
              Loading encrypted workspace & Firestore records...
            </div>
          ) : (
            renderPage()
          )}
        </main>
      </div>

      <OnboardingModal onOpenAddCredential={() => openAddCredential()} />
      {credentialModalOpen && (
        <AddCredentialModal
          key={credentialDefaultProvider}
          open={credentialModalOpen}
          defaultProviderId={credentialDefaultProvider}
          onClose={() => setCredentialModalOpen(false)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppDataProvider>
        <WorkspaceContent />
      </AppDataProvider>
    </ErrorBoundary>
  );
}
