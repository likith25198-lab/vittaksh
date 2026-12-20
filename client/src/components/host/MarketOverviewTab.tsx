import React, { useState } from 'react';
import {
  ArrowRight,
  Clock,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Snowflake,
  Sparkles,
  Square,
  Timer,
  TrendingDown,
  TrendingUp,
  Zap,
} from 'lucide-react';
import type { HostState, StockSymbol } from '../../types';
import {
  DIRECTION_LABELS,
  formatINR,
  formatSignedINR,
  formatSignedPct,
  formatTimer,
} from '../../lib/format';
import { StockLogo } from '../StockLogo';
import { CombinedPriceChart } from '../CombinedPriceChart';
import { ConfirmModal } from '../ConfirmModal';

interface MarketOverviewTabProps {
  hostState: HostState;
  onAction: (fn: () => Promise<void>, successMsg?: string) => Promise<void>;
  api: {
    sessionOpen: () => Promise<void>;
    sessionPause: () => Promise<void>;
    sessionResume: () => Promise<void>;
    sessionFreeze: (frozen: boolean) => Promise<void>;
    sessionClose: () => Promise<void>;
    sessionReset: () => Promise<void>;
    adjustTimer: (deltaSec: number) => Promise<void>;
    quickAdjust: (symbol: StockSymbol, method: 'percent' | 'fixed', value: number) => Promise<void>;
    toggleFreezeStock: (symbol: StockSymbol, frozen: boolean) => Promise<void>;
    cancelScenario: () => Promise<void>;
    triggerIntro: (action: 'play' | 'skip') => Promise<void>;
    openNextRound: () => Promise<void>;
  };
  onNavigate: (tab: string) => void;
}

export const MarketOverviewTab: React.FC<MarketOverviewTabProps> = ({
  hostState,
  onAction,
  api,
  onNavigate,
}) => {
  const { session, stocks, history } = hostState;
  const [confirmType, setConfirmType] = useState<'close' | 'reset' | null>(null);
  const [customTimerDelta, setCustomTimerDelta] = useState(60);

  const publicStocks = stocks.map((s) => {
    const change = s.currentPrice - s.openingPrice;
    return {
      symbol: s.symbol,
      name: s.name,
      shortName: s.shortName,
      sector: s.sector,
      color: s.color,
      order: s.order,
      openingPrice: s.openingPrice,
      currentPrice: s.currentPrice,
      previousPrice: s.previousPrice,
      change,
      percentChange: s.openingPrice > 0 ? (change / s.openingPrice) * 100 : 0,
      sessionHigh: s.sessionHigh,
      sessionLow: s.sessionLow,
      lastTickDelta: s.currentPrice - s.previousPrice,
      frozen: s.frozen,
    };
  });

  const activeTargetsCount = stocks.filter((s) => s.activeTarget !== null).length;
  const scheduledNewsCount = hostState.news.filter((n) => n.status === 'scheduled').length;

  return (
    <div className="space-y-4">
      {/* Primary Session Command Bar */}
      <div className="rounded-xl border border-slate-800 bg-navy-900 p-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Active Round
              </p>
              <h2 className="text-lg font-bold text-white">{session.name}</h2>
            </div>
            <div className="h-9 w-px bg-slate-800" />
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Countdown
              </p>
              <p className="font-mono text-2xl font-bold text-amber-400 tabular-nums leading-none mt-0.5">
                {formatTimer(session.remainingSec)}
              </p>
            </div>
            <div className="h-9 w-px bg-slate-800 hidden sm:block" />
            <div className="hidden sm:block">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Status
              </p>
              <div className="mt-1 flex items-center gap-1.5">
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold uppercase ${
                    session.status === 'open'
                      ? session.pricesFrozen
                        ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-300'
                        : 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                      : session.status === 'paused'
                        ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                        : session.status === 'closed'
                          ? 'border-red-500/50 bg-red-500/15 text-red-300'
                          : 'border-slate-600 bg-slate-800 text-slate-300'
                  }`}
                >
                  {session.status === 'open' && session.pricesFrozen ? 'Prices Frozen' : session.status}
                </span>
                {session.activeScenarioName && (
                  <button
                    type="button"
                    onClick={() => onAction(api.cancelScenario, 'Active scenario cancelled')}
                    className="inline-flex items-center gap-1 rounded-full border border-purple-500/40 bg-purple-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-purple-300 hover:bg-purple-500/25"
                    title="Click to cancel active scenario"
                  >
                    <Zap className="h-3 w-3" />
                    {session.activeScenarioName} ×
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {session.status === 'ready' && (
              <button
                type="button"
                onClick={() => onAction(api.sessionOpen, 'Market opened!')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 transition-colors"
              >
                <Play className="h-4 w-4" />
                Open Market
              </button>
            )}
            {session.status === 'open' && (
              <button
                type="button"
                onClick={() => onAction(api.sessionPause, 'Market paused')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-amber-500 transition-colors"
              >
                <Pause className="h-4 w-4" />
                Pause
              </button>
            )}
            {session.status === 'paused' && (
              <button
                type="button"
                onClick={() => onAction(api.sessionResume, 'Market resumed')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-500 transition-colors"
              >
                <Play className="h-4 w-4" />
                Resume
              </button>
            )}

            {(session.status === 'open' || session.status === 'paused') && (
              <button
                type="button"
                onClick={() =>
                  onAction(
                    () => api.sessionFreeze(!session.pricesFrozen),
                    session.pricesFrozen ? 'Prices unfrozen' : 'Prices frozen (timer running)'
                  )
                }
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-semibold transition-colors ${
                  session.pricesFrozen
                    ? 'border-cyan-500 bg-cyan-500/20 text-cyan-200'
                    : 'border-slate-700 bg-navy-850 text-slate-200 hover:border-cyan-500/50'
                }`}
              >
                <Snowflake className="h-4 w-4" />
                {session.pricesFrozen ? 'Unfreeze Prices' : 'Freeze Prices'}
              </button>
            )}

            {session.status === 'closed' && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    onAction(api.openNextRound, 'Opening next round!')
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-500 transition-colors"
                >
                  <ArrowRight className="h-4 w-4" />
                  Open Next Round
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('sessions')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-sm font-semibold text-amber-300 hover:bg-amber-500/25 transition-colors"
                >
                  New Custom Round
                </button>
              </>
            )}

            {session.status !== 'closed' && (
              <button
                type="button"
                onClick={() => setConfirmType('close')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/15 px-3 py-2 text-sm font-semibold text-red-300 hover:bg-red-500/25 transition-colors"
              >
                <Square className="h-3.5 w-3.5" />
                Close Market
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                onAction(
                  () => api.triggerIntro('play'),
                  'Opening intro launched on projector!'
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/50 bg-amber-500/15 px-3 py-2 text-sm font-semibold text-amber-300 hover:bg-amber-500/25 transition-colors"
              title="Trigger Infinity War opening animation + sound on all connected projector displays"
            >
              <Sparkles className="h-4 w-4" />
              Play Intro
            </button>

            <button
              type="button"
              onClick={() => setConfirmType('reset')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-navy-850 px-3 py-2 text-sm font-medium text-slate-300 hover:border-slate-500 hover:text-white transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          </div>
        </div>

        {/* Inline Quick Timer Extension Row */}
        {session.status !== 'closed' && (
          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-3">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Timer className="h-3.5 w-3.5 text-amber-400" />
              <span>Adjust Round Timer:</span>
              {[-120, -60, 60, 120, 300].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() =>
                    onAction(
                      () => api.adjustTimer(sec),
                      `Timer ${sec > 0 ? '+' : ''}${sec / 60} min`
                    )
                  }
                  className="rounded-md border border-slate-700 bg-navy-950 px-2 py-1 font-mono text-[11px] font-semibold text-slate-200 hover:border-amber-500/50 hover:text-amber-300"
                >
                  {sec > 0 ? `+${sec / 60}m` : `${sec / 60}m`}
                </button>
              ))}
              <div className="flex items-center gap-1 ml-1">
                <input
                  type="number"
                  value={customTimerDelta}
                  onChange={(e) => setCustomTimerDelta(Number(e.target.value))}
                  className="w-16 rounded-md border border-slate-700 bg-navy-950 px-2 py-1 font-mono text-[11px] text-white"
                  placeholder="sec"
                />
                <button
                  type="button"
                  onClick={() => onAction(() => api.adjustTimer(customTimerDelta), 'Timer updated')}
                  className="rounded-md bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
                >
                  Apply sec
                </button>
              </div>
            </div>

            <div className="flex items-center gap-4 text-xs text-slate-400">
              <span>
                Active Targets:{' '}
                <strong className="text-amber-300 font-mono">{activeTargetsCount}</strong>
              </span>
              <span>
                Scheduled News:{' '}
                <strong className="text-cyan-300 font-mono">{scheduledNewsCount}</strong>
              </span>
              <span>
                History Points:{' '}
                <strong className="text-slate-200 font-mono">{history.length}</strong>
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Live Quick-Control Table for all 5 Stocks */}
      <div className="rounded-xl border border-slate-800 bg-navy-900 overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div>
            <h3 className="text-sm font-semibold text-white">Live Stock Board & Quick Overrides</h3>
            <p className="text-xs text-slate-400">Instant one-click nudges or jump to Stock Controls for full target adjustments.</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('stocks')}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/20"
          >
            Full Stock Controls
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-navy-950/80 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-2.5 text-left">Stock</th>
                <th className="px-3 py-2.5 text-right">Current Price</th>
                <th className="px-3 py-2.5 text-right">vs Open</th>
                <th className="px-3 py-2.5 text-left">Engine Mode</th>
                <th className="px-3 py-2.5 text-left">Active Target</th>
                <th className="px-4 py-2.5 text-right">Quick Nudge</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {stocks.map((s) => {
                const diff = s.currentPrice - s.openingPrice;
                const pct = s.openingPrice > 0 ? (diff / s.openingPrice) * 100 : 0;
                const tgt = s.activeTarget;
                const progress = tgt
                  ? Math.min(100, Math.round((tgt.elapsedSec / Math.max(1, tgt.totalDurationSec)) * 100))
                  : 0;
                return (
                  <tr key={s.symbol} className="hover:bg-slate-800/30">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <StockLogo symbol={s.symbol} size={28} />
                        <div>
                          <div className="font-bold text-white flex items-center gap-1.5">
                            {s.symbol}
                            {s.frozen && <Lock className="h-3 w-3 text-cyan-400" />}
                          </div>
                          <div className="text-[11px] text-slate-400">{s.name}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold text-white tabular-nums">
                      {formatINR(s.currentPrice)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums">
                      <div className={diff >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                        {formatSignedINR(diff)}
                      </div>
                      <div className="text-[11px] text-slate-400">{formatSignedPct(pct)}</div>
                    </td>
                    <td className="px-3 py-2.5 text-xs">
                      <span
                        className={`inline-block rounded px-2 py-0.5 font-semibold capitalize ${
                          s.mode === 'manual'
                            ? 'bg-slate-800 text-slate-300'
                            : s.mode === 'target'
                              ? 'bg-purple-500/20 text-purple-300'
                              : 'bg-blue-500/20 text-blue-300'
                        }`}
                      >
                        {s.mode}
                      </span>
                      {s.mode === 'auto' && (
                        <div className="mt-0.5 text-[11px] text-slate-400">
                          {DIRECTION_LABELS[s.direction]} • {s.volatility}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-xs">
                      {tgt ? (
                        <div className="w-40">
                          <div className="flex items-center justify-between font-mono text-[11px]">
                            <span className="text-amber-300 font-semibold">
                              → {formatINR(tgt.targetPrice)}
                            </span>
                            <span className="text-slate-400">
                              {tgt.delayRemainingSec > 0 ? `Delay ${tgt.delayRemainingSec}s` : `${progress}%`}
                            </span>
                          </div>
                          <div className="mt-1 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                            <div
                              className="h-full bg-amber-500 transition-all"
                              style={{ width: `${progress}%` }}
                            />
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onAction(() => api.quickAdjust(s.symbol, 'percent', -5), `${s.symbol} -5%`)}
                          className="rounded border border-red-500/30 bg-red-500/10 px-2 py-1 font-mono text-[11px] font-semibold text-red-300 hover:bg-red-500/25"
                        >
                          -5%
                        </button>
                        <button
                          type="button"
                          onClick={() => onAction(() => api.quickAdjust(s.symbol, 'percent', -1), `${s.symbol} -1%`)}
                          className="rounded border border-red-500/25 bg-red-500/10 px-2 py-1 font-mono text-[11px] text-red-300 hover:bg-red-500/20"
                        >
                          <TrendingDown className="h-3 w-3 inline mr-0.5" />1%
                        </button>
                        <button
                          type="button"
                          onClick={() => onAction(() => api.quickAdjust(s.symbol, 'percent', 1), `${s.symbol} +1%`)}
                          className="rounded border border-emerald-500/25 bg-emerald-500/10 px-2 py-1 font-mono text-[11px] text-emerald-300 hover:bg-emerald-500/20"
                        >
                          <TrendingUp className="h-3 w-3 inline mr-0.5" />1%
                        </button>
                        <button
                          type="button"
                          onClick={() => onAction(() => api.quickAdjust(s.symbol, 'percent', 5), `${s.symbol} +5%`)}
                          className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 font-mono text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25"
                        >
                          +5%
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onAction(
                              () => api.toggleFreezeStock(s.symbol, !s.frozen),
                              `${s.symbol} ${s.frozen ? 'resumed' : 'frozen'}`
                            )
                          }
                          className={`ml-1 rounded border p-1 ${
                            s.frozen
                              ? 'border-cyan-500 bg-cyan-500/20 text-cyan-200'
                              : 'border-slate-700 bg-navy-950 text-slate-400 hover:text-cyan-300'
                          }`}
                          title={s.frozen ? 'Resume stock' : 'Freeze stock'}
                        >
                          <Snowflake className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Host Live Chart Mirror */}
      <div className="h-[340px]">
        <CombinedPriceChart stocks={publicStocks} history={history} compact />
      </div>

      <ConfirmModal
        open={confirmType === 'close'}
        title="Close Trading Session?"
        description="Closing the market permanently stops all automated movements and locks the final stock prices for this round. Participants will immediately see the final summary."
        confirmLabel="Close Market"
        onCancel={() => setConfirmType(null)}
        onConfirm={() => {
          setConfirmType(null);
          void onAction(api.sessionClose, 'Market closed');
        }}
      />
      <ConfirmModal
        open={confirmType === 'reset'}
        title="Reset Market & Clear Chart?"
        description="This restores all five stocks to their configured opening prices, clears the active price trajectory graph, and resets the countdown timer to the full duration."
        confirmLabel="Reset Market"
        onCancel={() => setConfirmType(null)}
        onConfirm={() => {
          setConfirmType(null);
          void onAction(api.sessionReset, 'Market reset to opening prices');
        }}
      />
    </div>
  );
};
