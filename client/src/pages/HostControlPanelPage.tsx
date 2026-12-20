import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  History,
  Lock,
  LogOut,
  Newspaper,
  Settings,
  Shield,
  Sliders,
  Sparkles,
  Wifi,
  WifiOff,
  XCircle,
  Zap,
} from 'lucide-react';
import { apiRequest, getHostToken, setHostToken } from '../lib/api';
import { createMarketSocket } from '../lib/socket';
import type { HostState, HostUser } from '../types';
import { InfinityControlTab } from '../components/host/InfinityControlTab';
import { StockControlsTab } from '../components/host/StockControlsTab';
import { NewsManagementTab } from '../components/host/NewsManagementTab';
import { ScenariosTab } from '../components/host/ScenariosTab';
import {
  SessionHistoryTab,
  SettingsTab,
  TradingSessionsTab,
} from '../components/host/SessionsHistorySettings';

type HostTab =
  | 'control'
  | 'stocks'
  | 'news'
  | 'scenarios'
  | 'sessions'
  | 'history'
  | 'settings';

export const HostControlPanelPage: React.FC = () => {
  const [user, setUser] = useState<HostUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [username, setUsername] = useState('organizer');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginLoading, setLoginLoading] = useState(false);

  const [hostState, setHostState] = useState<HostState | null>(null);
  const [liveInfinityShow, setLiveInfinityShow] = useState<import('../lib/infinityTypes').InfinityShowState | null>(null);
  const [liveRehearsal, setLiveRehearsal] = useState<import('../lib/infinityTypes').RehearsalState | null>(null);
  const [liveProjectors, setLiveProjectors] = useState<{ projectorCount: number; projectors: import('../lib/infinityTypes').AudioReadinessReport[] } | null>(null);
  const [connected, setConnected] = useState(false);
  const [activeTab, setActiveTab] = useState<HostTab>('control');
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const showToast = useCallback((type: 'ok' | 'err', msg: string) => {
    setToast({ type, msg });
    window.setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 3500);
  }, []);

  // Verify existing auth session
  useEffect(() => {
    void (async () => {
      try {
        const res = await apiRequest<{ user: HostUser }>('/api/auth/me', { auth: true });
        setUser(res.user);
      } catch {
        setHostToken(null);
        setUser(null);
      } finally {
        setAuthChecked(true);
      }
    })();
  }, []);

  // Load host state & connect authenticated socket
  useEffect(() => {
    if (!user) return;
    let active = true;

    const loadState = async () => {
      try {
        const data = await apiRequest<HostState>('/api/host/state', { auth: true });
        if (active) setHostState(data);
      } catch (err) {
        if ((err as { status?: number }).status === 401) {
          setHostToken(null);
          setUser(null);
        }
      }
    };

    void loadState();
    const socket = createMarketSocket(getHostToken());

    socket.on('connect', () => {
      setConnected(true);
      socket.emit('request:sync');
    });
    socket.on('disconnect', () => setConnected(false));

    socket.on('host:state', (full: HostState) => {
      if (active) {
        setHostState(full);
        if (full.infinity) {
          setLiveInfinityShow(full.infinity.show);
          setLiveRehearsal(full.infinity.rehearsal);
          setLiveProjectors({
            projectorCount: full.infinity.projectorCount,
            projectors: full.infinity.projectors,
          });
        }
      }
    });

    socket.on('infinity:state', (s: import('../lib/infinityTypes').InfinityShowState) => {
      if (active) setLiveInfinityShow(s);
    });
    socket.on('infinity:rehearsal', (r: import('../lib/infinityTypes').RehearsalState | null) => {
      if (active) setLiveRehearsal(r);
    });
    socket.on('infinity:projectors', (p: { projectorCount: number; projectors: import('../lib/infinityTypes').AudioReadinessReport[] }) => {
      if (active) setLiveProjectors(p);
    });

    socket.on(
      'market:timer',
      (t: {
        remainingSec: number;
        elapsedSec: number;
        status: HostState['session']['status'];
        pricesFrozen: boolean;
      }) => {
        setHostState((prev) =>
          prev
            ? {
                ...prev,
                session: {
                  ...prev.session,
                  remainingSec: t.remainingSec,
                  elapsedSec: t.elapsedSec,
                  status: t.status,
                  pricesFrozen: t.pricesFrozen,
                },
              }
            : prev
        );
      }
    );

    socket.on('host:tick', (payload: {
      session: {
        status: HostState['session']['status'];
        remainingSec: number;
        elapsedSec: number;
        pricesFrozen: boolean;
      };
      stocksFull: HostState['stocks'];
      point: HostState['history'][number];
      activeScenarioName?: string | null;
    }) => {
      setHostState((prev) => {
        if (!prev) return prev;
        const exists = prev.history.some((p) => p.id === payload.point.id);
        return {
          ...prev,
          session: {
            ...prev.session,
            status: payload.session.status,
            remainingSec: payload.session.remainingSec,
            elapsedSec: payload.session.elapsedSec,
            pricesFrozen: payload.session.pricesFrozen,
            activeScenarioName:
              payload.activeScenarioName !== undefined
                ? payload.activeScenarioName
                : prev.session.activeScenarioName,
          },
          stocks: payload.stocksFull,
          history: exists ? prev.history : [...prev.history, payload.point],
        };
      });
    });

    return () => {
      active = false;
      socket.disconnect();
    };
  }, [user]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoginLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: HostUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      setHostToken(res.token);
      setUser(res.user);
      setPassword('');
    } catch (err) {
      setLoginError((err as Error).message);
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST', auth: true });
    } catch {
      // ignore
    }
    setHostToken(null);
    setUser(null);
    setHostState(null);
  };

  const onAction = useCallback(
    async (fn: () => Promise<void>, successMsg?: string) => {
      try {
        await fn();
        if (successMsg) showToast('ok', successMsg);
      } catch (err) {
        showToast('err', (err as Error).message || 'Action failed');
      }
    },
    [showToast]
  );

  if (!authChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-navy-950 text-slate-300">
        <Activity className="h-6 w-6 animate-pulse text-amber-400 mr-2" />
        Verifying organizer session...
      </div>
    );
  }

  // Host Login View
  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-navy-950 p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-navy-900 p-7 shadow-2xl">
          <div className="flex items-center gap-3 mb-6">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-amber-500/45 bg-amber-500/10 text-amber-400">
              <Shield className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold text-white">Host Control Panel</h1>
              <p className="text-xs text-slate-400">Vittaksh 2026 • Organizers Only</p>
            </div>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Username</label>
              <input
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Password</label>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter organizer password"
                className="w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
              />
            </div>

            {loginError && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                {loginError}
              </div>
            )}

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-bold text-navy-950 hover:bg-amber-400 disabled:opacity-60"
            >
              <Lock className="h-4 w-4" />
              {loginLoading ? 'Signing in...' : 'Sign In to Control Panel'}
            </button>
          </form>

          <div className="mt-5 flex items-center justify-between border-t border-slate-800 pt-4 text-xs text-slate-400">
            <span>Public projector needs no login.</span>
            <a
              href="/display"
              className="font-semibold text-amber-400 hover:underline inline-flex items-center gap-1"
            >
              Open Live Dashboard
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: HostTab; label: string; icon: React.ReactNode }> = [
    { id: 'control', label: 'Event Control', icon: <Sparkles className="h-4 w-4" /> },
    { id: 'stocks', label: 'Stock Controls', icon: <Sliders className="h-4 w-4" /> },
    { id: 'news', label: 'News Management', icon: <Newspaper className="h-4 w-4" /> },
    { id: 'scenarios', label: 'Market Scenarios', icon: <Zap className="h-4 w-4" /> },
    { id: 'sessions', label: 'Trading Sessions', icon: <CalendarClock className="h-4 w-4" /> },
    { id: 'history', label: 'Session History', icon: <History className="h-4 w-4" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="h-4 w-4" /> },
  ];

  return (
    <div className="flex min-h-screen bg-navy-950 text-slate-50">
      {/* Sidebar Navigation */}
      <aside className="hidden md:flex w-60 shrink-0 flex-col border-r border-slate-800 bg-navy-900">
        <div className="flex items-center gap-2.5 border-b border-slate-800 px-4 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-amber-500/45 bg-amber-500/10 text-amber-400 font-extrabold text-base">
            V
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold text-white">Vittaksh Host</p>
            <p className="truncate text-[10px] font-semibold uppercase tracking-wider text-amber-400/90">
              Vittaksh 2026
            </p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-amber-500/15 text-amber-300 border border-amber-500/35'
                    : 'text-slate-300 hover:bg-slate-800/70 hover:text-white border border-transparent'
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            );
          })}

          <div className="pt-3 mt-3 border-t border-slate-800">
            <a
              href="/display"
              target="_blank"
              rel="noreferrer"
              className="flex w-full items-center gap-2.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
            >
              <BarChart3 className="h-4 w-4" />
              Open Live Dashboard
              <ExternalLink className="h-3 w-3 ml-auto" />
            </a>
          </div>
        </nav>

        <div className="border-t border-slate-800 p-3 space-y-2">
          <div className="flex items-center justify-between text-[11px] px-1">
            <span className="text-slate-400 truncate">{user.displayName}</span>
            <span
              className={`inline-flex items-center gap-1 font-semibold ${
                connected ? 'text-emerald-400' : 'text-red-400'
              }`}
            >
              {connected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
              {connected ? 'Live' : 'Offline'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-navy-950 px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-red-500/40 hover:text-red-300"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar for mobile + context */}
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-navy-900/90 px-4 py-3 lg:px-6">
          <div className="flex items-center gap-2">
            <h1 className="text-base font-bold text-white">
              {navItems.find((n) => n.id === activeTab)?.label}
            </h1>
            <span className="hidden sm:inline-block rounded bg-amber-500/15 border border-amber-500/35 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">
              Private Host Mode
            </span>
          </div>

          <div className="flex items-center gap-2 md:hidden">
            <select
              value={activeTab}
              onChange={(e) => setActiveTab(e.target.value as HostTab)}
              className="rounded-lg border border-slate-700 bg-navy-950 px-2 py-1 text-xs text-white"
            >
              {navItems.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.label}
                </option>
              ))}
            </select>
            <a
              href="/display"
              target="_blank"
              rel="noreferrer"
              className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white"
            >
              Live
            </a>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 lg:p-6">
          {!hostState ? (
            <div className="flex h-64 items-center justify-center text-sm text-slate-400">
              <Activity className="h-5 w-5 animate-pulse text-amber-400 mr-2" />
              Loading server-authoritative market state...
            </div>
          ) : (
            <>
              {activeTab === 'control' && (
                <InfinityControlTab
                  hostState={hostState}
                  onAction={onAction}
                  liveShow={liveInfinityShow}
                  liveRehearsal={liveRehearsal}
                  liveProjectors={liveProjectors}
                  onNavigate={(tab) => setActiveTab(tab as HostTab)}
                  api={{
                    sessionPause: () =>
                      apiRequest('/api/host/session/pause', { method: 'POST', auth: true }).then(() => undefined),
                    sessionResume: () =>
                      apiRequest('/api/host/session/resume', { method: 'POST', auth: true }).then(() => undefined),
                    sessionFreeze: (frozen) =>
                      apiRequest('/api/host/session/freeze', {
                        method: 'POST',
                        auth: true,
                        body: JSON.stringify({ frozen }),
                      }).then(() => undefined),
                    sessionClose: () =>
                      apiRequest('/api/host/session/close', { method: 'POST', auth: true }).then(() => undefined),
                    adjustTimer: (deltaSec) =>
                      apiRequest('/api/host/session/timer', {
                        method: 'POST',
                        auth: true,
                        body: JSON.stringify({ deltaSec }),
                      }).then(() => undefined),
                    quickAdjust: (symbol, method, value) =>
                      apiRequest(`/api/host/stocks/${symbol}/adjust`, {
                        method: 'POST',
                        auth: true,
                        body: JSON.stringify({ method, value }),
                      }).then(() => undefined),
                    toggleFreezeStock: (symbol, frozen) =>
                      apiRequest(`/api/host/stocks/${symbol}`, {
                        method: 'PATCH',
                        auth: true,
                        body: JSON.stringify({ frozen }),
                      }).then(() => undefined),
                    cancelScenario: () =>
                      apiRequest('/api/host/scenarios/cancel-active', {
                        method: 'POST',
                        auth: true,
                      }).then(() => undefined),
                  }}
                />
              )}

              {activeTab === 'stocks' && (
                <StockControlsTab
                  hostState={hostState}
                  onAction={onAction}
                  api={{
                    adjustStock: (symbol, payload) =>
                      apiRequest(`/api/host/stocks/${symbol}/adjust`, {
                        method: 'POST',
                        auth: true,
                        body: JSON.stringify(payload),
                      }).then(() => undefined),
                    updateStock: (symbol, patch) =>
                      apiRequest(`/api/host/stocks/${symbol}`, {
                        method: 'PATCH',
                        auth: true,
                        body: JSON.stringify(patch),
                      }).then(() => undefined),
                    bulkUpdate: (patch) =>
                      apiRequest('/api/host/stocks/bulk', {
                        method: 'POST',
                        auth: true,
                        body: JSON.stringify(patch),
                      }).then(() => undefined),
                  }}
                />
              )}

              {activeTab === 'news' && (
                <NewsManagementTab
                  hostState={hostState}
                  onAction={onAction}
                  api={{
                    saveNews: (id, payload) =>
                      apiRequest(id ? `/api/host/news/${id}` : '/api/host/news', {
                        method: id ? 'PUT' : 'POST',
                        auth: true,
                        body: JSON.stringify(payload),
                      }).then(() => undefined),
                    publishNews: (id) =>
                      apiRequest(`/api/host/news/${id}/publish`, {
                        method: 'POST',
                        auth: true,
                      }).then(() => undefined),
                    toggleNewsHidden: (id, hidden) =>
                      apiRequest(`/api/host/news/${id}/visibility`, {
                        method: 'POST',
                        auth: true,
                        body: JSON.stringify({ hidden }),
                      }).then(() => undefined),
                    deleteNews: (id) =>
                      apiRequest(`/api/host/news/${id}`, {
                        method: 'DELETE',
                        auth: true,
                      }).then(() => undefined),
                  }}
                />
              )}

              {activeTab === 'scenarios' && (
                <ScenariosTab
                  hostState={hostState}
                  onAction={onAction}
                  api={{
                    saveScenario: (id, payload) =>
                      apiRequest(id ? `/api/host/scenarios/${id}` : '/api/host/scenarios', {
                        method: id ? 'PUT' : 'POST',
                        auth: true,
                        body: JSON.stringify(payload),
                      }).then(() => undefined),
                    activateScenario: (id) =>
                      apiRequest(`/api/host/scenarios/${id}/activate`, {
                        method: 'POST',
                        auth: true,
                      }).then(() => undefined),
                    cancelActiveScenario: () =>
                      apiRequest('/api/host/scenarios/cancel-active', {
                        method: 'POST',
                        auth: true,
                      }).then(() => undefined),
                    deleteScenario: (id) =>
                      apiRequest(`/api/host/scenarios/${id}`, {
                        method: 'DELETE',
                        auth: true,
                      }).then(() => undefined),
                  }}
                />
              )}

              {activeTab === 'sessions' && (
                <TradingSessionsTab
                  hostState={hostState}
                  onAction={onAction}
                  api={{
                    createSession: (payload) =>
                      apiRequest('/api/host/sessions', {
                        method: 'POST',
                        auth: true,
                        body: JSON.stringify(payload),
                      }).then(() => undefined),
                    activateSession: (id) =>
                      apiRequest(`/api/host/sessions/${id}/activate`, {
                        method: 'POST',
                        auth: true,
                      }).then(() => undefined),
                    updateCurrentSession: (payload) =>
                      apiRequest('/api/host/session/current', {
                        method: 'PATCH',
                        auth: true,
                        body: JSON.stringify(payload),
                      }).then(() => undefined),
                  }}
                />
              )}

              {activeTab === 'history' && <SessionHistoryTab hostState={hostState} />}

              {activeTab === 'settings' && (
                <SettingsTab
                  hostState={hostState}
                  onAction={onAction}
                  api={{
                    updateSettings: (payload) =>
                      apiRequest('/api/host/settings', {
                        method: 'PUT',
                        auth: true,
                        body: JSON.stringify(payload),
                      }).then(() => undefined),
                  }}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Feedback Toast */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold shadow-2xl ${
            toast.type === 'ok'
              ? 'border-emerald-500/50 bg-navy-900 text-emerald-300'
              : 'border-red-500/50 bg-navy-900 text-red-300'
          }`}
        >
          {toast.type === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          ) : (
            <XCircle className="h-4 w-4 text-red-400" />
          )}
          {toast.msg}
        </div>
      )}
    </div>
  );
};
