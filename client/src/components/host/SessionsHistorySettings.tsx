import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileJson,
  FileSpreadsheet,
  KeyRound,
  Plus,
  RefreshCw,
  Settings,
} from 'lucide-react';
import {
  STOCK_SYMBOLS,
  type ActivityLog,
  type HostState,
  type StockSymbol,
  type TradingSessionRecord,
} from '../../types';
import { apiRequest, downloadAuthedFile } from '../../lib/api';
import { formatDateTime, formatINR, formatSignedPct, formatTimer } from '../../lib/format';

// ========================
// TRADING SESSIONS TAB
// ========================

interface TradingSessionsTabProps {
  hostState: HostState;
  onAction: (fn: () => Promise<void>, successMsg?: string) => Promise<void>;
  api: {
    createSession: (payload: Record<string, unknown>) => Promise<void>;
    activateSession: (id: string) => Promise<void>;
    updateCurrentSession: (payload: Record<string, unknown>) => Promise<void>;
  };
}

export const TradingSessionsTab: React.FC<TradingSessionsTabProps> = ({
  hostState,
  onAction,
  api,
}) => {
  const [sessions, setSessions] = useState<TradingSessionRecord[]>([]);
  const [name, setName] = useState(`Round ${hostState.session.roundNumber + 1}`);
  const [durationMin, setDurationMin] = useState(15);
  const [openPrices, setOpenPrices] = useState<Record<StockSymbol, number>>({
    GOOGLE: 1750,
    FEDERALBNK: 1550,
    NVDA: 1950,
    NTPC: 1650,
    TATAMOTORS: 1850,
  });

  const [editRoundName, setEditRoundName] = useState(hostState.session.name);
  const [editRoundMin, setEditRoundMin] = useState(Math.round(hostState.session.durationSec / 60));

  const loadSessions = async () => {
    try {
      const data = await apiRequest<{ sessions: TradingSessionRecord[] }>('/api/host/sessions', {
        auth: true,
      });
      setSessions(data.sessions);
    } catch {
      // handled elsewhere
    }
  };

  useEffect(() => {
    void loadSessions();
  }, [hostState.session.id, hostState.session.status]);

  useEffect(() => {
    setEditRoundName(hostState.session.name);
    setEditRoundMin(Math.round(hostState.session.durationSec / 60));
  }, [hostState.session.id, hostState.session.name, hostState.session.durationSec]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await onAction(async () => {
      await api.createSession({
        name,
        durationSec: durationMin * 60,
        openingPrices: openPrices,
        makeCurrent: true,
      });
      await loadSessions();
    }, `Created & activated "${name}"`);
  };

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      {/* Create New Round */}
      <form
        onSubmit={handleCreate}
        className="xl:col-span-5 rounded-xl border border-slate-800 bg-navy-900 p-5 space-y-4"
      >
        <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
          <Plus className="h-4 w-4 text-amber-400" />
          <h2 className="text-base font-bold text-white">Create New Trading Round</h2>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-300">Round Name</label>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-300">
            Duration (minutes)
          </label>
          <input
            type="number"
            min={1}
            max={240}
            value={durationMin}
            onChange={(e) => setDurationMin(Number(e.target.value))}
            className="w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-sm text-white"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-300">
            Opening Prices (₹1,500 – ₹2,000)
          </label>
          <div className="space-y-2">
            {STOCK_SYMBOLS.map((sym) => (
              <div key={sym} className="flex items-center justify-between gap-3">
                <span className="text-xs font-bold text-slate-200">{sym}</span>
                <input
                  type="number"
                  min={1500}
                  max={2000}
                  value={openPrices[sym]}
                  onChange={(e) =>
                    setOpenPrices((prev) => ({ ...prev, [sym]: Number(e.target.value) }))
                  }
                  className="w-32 rounded border border-slate-700 bg-navy-950 px-2.5 py-1.5 font-mono text-sm text-white text-right"
                />
              </div>
            ))}
          </div>
        </div>

        <button
          type="submit"
          className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-bold text-navy-950 hover:bg-amber-400"
        >
          <Plus className="h-4 w-4" />
          Create & Switch to Round
        </button>
      </form>

      {/* Current Round Edit + Round List */}
      <div className="xl:col-span-7 space-y-4">
        <div className="rounded-xl border border-slate-800 bg-navy-900 p-5 space-y-3">
          <h3 className="text-sm font-bold text-white">Configure Current Round</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              value={editRoundName}
              onChange={(e) => setEditRoundName(e.target.value)}
              className="sm:col-span-2 rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white"
            />
            <input
              type="number"
              min={1}
              max={240}
              disabled={hostState.session.status !== 'ready'}
              value={editRoundMin}
              onChange={(e) => setEditRoundMin(Number(e.target.value))}
              className="rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-sm text-white disabled:opacity-50"
              title="Duration can be changed before market opens"
            />
          </div>
          <button
            type="button"
            onClick={() =>
              onAction(
                () =>
                  api.updateCurrentSession({
                    name: editRoundName,
                    ...(hostState.session.status === 'ready'
                      ? { durationSec: editRoundMin * 60 }
                      : {}),
                  }),
                'Current round updated'
              )
            }
            className="rounded-lg bg-slate-800 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
          >
            Save Changes
          </button>
        </div>

        <div className="rounded-xl border border-slate-800 bg-navy-900 p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-white">All Trading Rounds</h3>
            <button
              type="button"
              onClick={() => void loadSessions()}
              className="text-xs text-slate-400 hover:text-white inline-flex items-center gap-1"
            >
              <RefreshCw className="h-3 w-3" /> Refresh
            </button>
          </div>
          <div className="space-y-2">
            {sessions.map((s) => (
              <div
                key={s.id}
                className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 ${
                  s.id === hostState.session.id
                    ? 'border-amber-500/60 bg-amber-500/10'
                    : 'border-slate-800 bg-navy-950'
                }`}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-white">{s.name}</span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-300">
                      {s.status}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                    Duration: {formatTimer(s.durationSec)} • Left: {formatTimer(s.remainingSec)} • Created:{' '}
                    {formatDateTime(s.createdAt)}
                  </p>
                </div>
                {s.id === hostState.session.id ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-300">
                    <CheckCircle2 className="h-4 w-4" /> Active
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      onAction(() => api.activateSession(s.id), `Switched to "${s.name}"`)
                    }
                    className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
                  >
                    Switch Here
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

// ========================
// SESSION HISTORY & EXPORTS TAB
// ========================

interface SessionHistoryTabProps {
  hostState: HostState;
}

export const SessionHistoryTab: React.FC<SessionHistoryTabProps> = ({ hostState }) => {
  const [sessions, setSessions] = useState<TradingSessionRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string>(hostState.session.id);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const res = await apiRequest<{ sessions: TradingSessionRecord[] }>('/api/host/sessions', {
          auth: true,
        });
        setSessions(res.sessions);
      } catch {
        // ignore
      }
    })();
  }, [hostState.session.id, hostState.session.status]);

  useEffect(() => {
    void (async () => {
      try {
        const res = await apiRequest<{ logs: ActivityLog[] }>(
          `/api/host/logs?sessionId=${encodeURIComponent(selectedId)}`,
          { auth: true }
        );
        setLogs(res.logs);
      } catch {
        // ignore
      }
    })();
  }, [selectedId, hostState.history.length]);

  const selectedSession = sessions.find((s) => s.id === selectedId) ?? hostState.session;

  const doExport = async (type: 'prices' | 'final' | 'news' | 'summary') => {
    setExportError(null);
    try {
      const ext = type === 'summary' ? 'json' : 'csv';
      const path = `/api/host/export/${selectedSession.id}/${type}.${ext}`;
      await downloadAuthedFile(path, `vittaksh-round-${selectedSession.roundNumber}-${type}.${ext}`);
    } catch (err) {
      setExportError((err as Error).message);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-navy-900 p-4">
        <div className="flex items-center gap-3">
          <Clock className="h-4 w-4 text-amber-400" />
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="rounded-lg border border-slate-700 bg-navy-950 px-3 py-1.5 text-sm font-semibold text-white"
          >
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.status.toUpperCase()})
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void doExport('prices')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-navy-950 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-500/50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-400" />
            Price History CSV
          </button>
          <button
            type="button"
            onClick={() => void doExport('final')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-navy-950 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-500/50"
          >
            <Download className="h-3.5 w-3.5 text-blue-400" />
            Final Prices CSV
          </button>
          <button
            type="button"
            onClick={() => void doExport('news')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-navy-950 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-500/50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-amber-400" />
            News History CSV
          </button>
          <button
            type="button"
            onClick={() => void doExport('summary')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-navy-950 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-500/50"
          >
            <FileJson className="h-3.5 w-3.5 text-purple-400" />
            Session Summary JSON
          </button>
        </div>
      </div>

      {exportError && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300">
          {exportError}
        </div>
      )}

      {/* Final Summary Table if available */}
      {selectedSession.finalSummary && (
        <div className="rounded-xl border border-amber-500/40 bg-navy-900 p-4">
          <h3 className="text-sm font-bold text-amber-300 mb-3">
            Round Final Summary (No Participant Portfolio Calculations)
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs font-mono tabular-nums">
              <thead className="bg-navy-950 text-slate-400 uppercase font-sans">
                <tr>
                  <th className="px-3 py-2 text-left">Symbol</th>
                  <th className="px-3 py-2 text-right">Opening</th>
                  <th className="px-3 py-2 text-right">Closing</th>
                  <th className="px-3 py-2 text-right">High</th>
                  <th className="px-3 py-2 text-right">Low</th>
                  <th className="px-3 py-2 text-right">Return</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {selectedSession.finalSummary.stocks.map((st) => (
                  <tr key={st.symbol}>
                    <td className="px-3 py-2 font-sans font-bold text-white">{st.symbol}</td>
                    <td className="px-3 py-2 text-right text-slate-300">{formatINR(st.openingPrice)}</td>
                    <td className="px-3 py-2 text-right font-bold text-white">{formatINR(st.closingPrice)}</td>
                    <td className="px-3 py-2 text-right text-emerald-400">{formatINR(st.sessionHigh)}</td>
                    <td className="px-3 py-2 text-right text-red-400">{formatINR(st.sessionLow)}</td>
                    <td className={`px-3 py-2 text-right font-bold ${st.percentChange >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                      {formatSignedPct(st.percentChange)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Host Activity Audit Log */}
      <div className="rounded-xl border border-slate-800 bg-navy-900 p-4">
        <h3 className="text-sm font-bold text-white mb-3">Host Activity & Event Log ({logs.length})</h3>
        <div className="overflow-y-auto max-h-[460px] divide-y divide-slate-800/70">
          {logs.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No activity logged yet for this round.</p>
          ) : (
            logs.map((l) => (
              <div key={l.id} className="py-2.5 flex flex-wrap items-start justify-between gap-2 text-xs">
                <div>
                  <span className="inline-block rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-300 mr-2">
                    {l.category}
                  </span>
                  <span className="font-semibold text-white">{l.action}</span>
                  <p className="text-slate-400 mt-0.5">{l.details}</p>
                </div>
                <div className="text-right font-mono text-[11px] text-slate-500 shrink-0">
                  <div>{formatDateTime(l.timestamp)}</div>
                  <div>by {l.actor}</div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

// ========================
// SETTINGS TAB
// ========================

interface SettingsTabProps {
  hostState: HostState;
  onAction: (fn: () => Promise<void>, successMsg?: string) => Promise<void>;
  api: {
    updateSettings: (payload: Record<string, unknown>) => Promise<void>;
  };
}

export const SettingsTab: React.FC<SettingsTabProps> = ({ hostState, onAction, api }) => {
  const [brandTitle, setBrandTitle] = useState(hostState.settings.brandTitle);
  const [eventSubtitle, setEventSubtitle] = useState(hostState.settings.eventSubtitle);
  const [exchangeTitle, setExchangeTitle] = useState(hostState.settings.exchangeTitle);
  const [simulationNotice, setSimulationNotice] = useState(hostState.settings.simulationNotice);
  const [autoCloseAtZero, setAutoCloseAtZero] = useState(hostState.settings.autoCloseAtZero);

  const [curPassword, setCurPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [lanUrls, setLanUrls] = useState<string[]>([]);

  useEffect(() => {
    void (async () => {
      try {
        const res = await apiRequest<{ port: number; lanAddresses: string[]; displayPath: string }>(
          '/api/host/network-info',
          { auth: true }
        );
        const originPort = window.location.port || String(res.port);
        setLanUrls(res.lanAddresses.map((ip) => `http://${ip}:${originPort}${res.displayPath}`));
      } catch {
        // ignore
      }
    })();
  }, []);

  const localDisplayUrl = `${window.location.origin}/display`;

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void onAction(
            () =>
              api.updateSettings({
                brandTitle,
                eventSubtitle,
                exchangeTitle,
                simulationNotice,
                autoCloseAtZero,
              }),
            'Display & branding settings saved'
          );
        }}
        className="xl:col-span-7 rounded-xl border border-slate-800 bg-navy-900 p-5 space-y-4"
      >
        <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
          <Settings className="h-4 w-4 text-amber-400" />
          <h2 className="text-base font-bold text-white">Branding & Simulation Settings</h2>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Header Brand</label>
            <input
              value={brandTitle}
              onChange={(e) => setBrandTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Theme Subtitle</label>
            <input
              value={eventSubtitle}
              onChange={(e) => setEventSubtitle(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-300">Exchange Title</label>
          <input
            value={exchangeTitle}
            onChange={(e) => setExchangeTitle(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-300">
            Simulation Disclaimer Notice
          </label>
          <textarea
            rows={2}
            value={simulationNotice}
            onChange={(e) => setSimulationNotice(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-xs text-white"
          />
        </div>

        <label className="flex items-center gap-2 text-xs font-semibold text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={autoCloseAtZero}
            onChange={(e) => setAutoCloseAtZero(e.target.checked)}
            className="accent-amber-500"
          />
          Automatically close market when countdown timer reaches 00:00
        </label>

        <button
          type="submit"
          className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-bold text-navy-950 hover:bg-amber-400"
        >
          Save Settings
        </button>
      </form>

      <div className="xl:col-span-5 space-y-4">
        {/* Projector Shareable URLs */}
        <div className="rounded-xl border border-slate-800 bg-navy-900 p-5 space-y-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <ExternalLink className="h-4 w-4 text-amber-400" />
            Projector Display URLs (Read-Only)
          </h3>
          <div className="rounded-lg border border-slate-700 bg-navy-950 p-2.5 flex items-center justify-between gap-2">
            <code className="text-xs text-emerald-300 truncate">{localDisplayUrl}</code>
            <button
              type="button"
              onClick={() => void navigator.clipboard.writeText(localDisplayUrl)}
              className="rounded bg-slate-800 px-2 py-1 text-[11px] font-semibold text-white hover:bg-slate-700 shrink-0"
            >
              Copy
            </button>
          </div>
          {lanUrls.map((url) => (
            <div
              key={url}
              className="rounded-lg border border-slate-700 bg-navy-950 p-2.5 flex items-center justify-between gap-2"
            >
              <code className="text-xs text-cyan-300 truncate">{url}</code>
              <button
                type="button"
                onClick={() => void navigator.clipboard.writeText(url)}
                className="rounded bg-slate-800 px-2 py-1 text-[11px] font-semibold text-white hover:bg-slate-700 shrink-0"
              >
                Copy LAN
              </button>
            </div>
          ))}
          <p className="text-[11px] text-slate-500">
            Open the LAN URL on the projector device connected to the same Wi-Fi/hotspot. Display URLs never grant access to host controls.
          </p>
        </div>

        {/* Storage Backend Info */}
        <div className="rounded-xl border border-slate-800 bg-navy-900 p-4 text-xs">
          <span className="font-bold uppercase tracking-wider text-slate-400">Persistence Engine</span>
          <p className="mt-1 font-mono text-emerald-300">{hostState.dbConnectionDetail}</p>
        </div>

        {/* Password Change */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void onAction(async () => {
              await apiRequest('/api/auth/change-password', {
                method: 'POST',
                auth: true,
                body: JSON.stringify({ currentPassword: curPassword, newPassword }),
              });
              setCurPassword('');
              setNewPassword('');
            }, 'Host password updated');
          }}
          className="rounded-xl border border-slate-800 bg-navy-900 p-5 space-y-3"
        >
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-amber-400" />
            Change Host Password
          </h3>
          <input
            type="password"
            required
            placeholder="Current Password"
            value={curPassword}
            onChange={(e) => setCurPassword(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white"
          />
          <input
            type="password"
            required
            minLength={6}
            placeholder="New Password (min 6 chars)"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white"
          />
          <button
            type="submit"
            className="rounded-lg bg-slate-800 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700"
          >
            Update Password
          </button>
        </form>
      </div>
    </div>
  );
};
