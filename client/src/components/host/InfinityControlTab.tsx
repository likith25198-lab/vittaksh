import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  FastForward,
  FlaskConical,
  LayoutDashboard,
  Pause,
  Play,
  RotateCcw,
  Snowflake,
  Sparkles,
  Square,
  Timer,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import type { HostState, StockSymbol } from '../../types';
import {
  INFINITY_STONES,
  STONE_BY_ID,
  type AudioReadinessReport,
  type InfinityShowState,
  type RehearsalState,
} from '../../lib/infinityTypes';
import { FacetedStone } from '../infinity/FacetedStone';
import { ConfirmModal } from '../ConfirmModal';
import { StockLogo } from '../StockLogo';
import { CombinedPriceChart } from '../CombinedPriceChart';
import {
  DIRECTION_LABELS,
  formatINR,
  formatSignedINR,
  formatSignedPct,
  formatTimer,
} from '../../lib/format';

interface EventControlTabProps {
  hostState: HostState;
  onAction: (fn: () => Promise<void>, successMsg?: string) => Promise<void>;
  liveShow?: InfinityShowState | null;
  liveRehearsal?: RehearsalState | null;
  liveProjectors?: { projectorCount: number; projectors: AudioReadinessReport[] } | null;
  api: {
    sessionPause: () => Promise<void>;
    sessionResume: () => Promise<void>;
    sessionFreeze: (frozen: boolean) => Promise<void>;
    sessionClose: () => Promise<void>;
    adjustTimer: (deltaSec: number) => Promise<void>;
    quickAdjust: (symbol: StockSymbol, method: 'percent' | 'fixed', value: number) => Promise<void>;
    toggleFreezeStock: (symbol: StockSymbol, frozen: boolean) => Promise<void>;
    cancelScenario: () => Promise<void>;
  };
  onNavigate: (tab: string) => void;
}

/**
 * Single Unified Event Control Room:
 * Merges Infinity Show Director + Market Controls into ONE simple place.
 *
 * Clean round workflow:
 * 1. Standby -> Start 3-Min Intro (or Start Round 1 now)
 * 2. Trading -> Pause/Resume, Freeze, +1m/+2m/-1m, Quick Stock Moves, Close Round N
 * 3. Intermission -> Click "Go to Round N+1" (advances WITHOUT starting the market!)
 * 4. Ready -> Click "Start Round N+1 (10:00)" (plays 7s reveal -> opens market)
 * 5. After Round 6 -> Trigger Snap Finale -> Final Results
 */
export const InfinityControlTab: React.FC<EventControlTabProps> = ({
  hostState,
  onAction,
  liveShow,
  liveRehearsal,
  liveProjectors,
  api,
  onNavigate,
}) => {
  const [info, setInfo] = useState(hostState.infinity ?? null);
  const [roundMinutes, setRoundMinutes] = useState(10);
  const [breakInput, setBreakInput] = useState(90);
  const [skipRevealOnOpen, setSkipRevealOnOpen] = useState(false);
  const [showExtras, setShowExtras] = useState(false);
  const [confirmSnap, setConfirmSnap] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmSilentStart, setConfirmSilentStart] = useState(false);
  const [derivedRem, setDerivedRem] = useState(0);

  const show = liveShow ?? info?.show ?? null;
  const rehearsal = liveRehearsal !== undefined ? liveRehearsal : info?.rehearsal ?? null;
  const projectorCount = liveProjectors?.projectorCount ?? info?.projectorCount ?? 0;
  const projectors = liveProjectors?.projectors ?? info?.projectors ?? [];
  const { session, stocks, history } = hostState;

  const refresh = async () => {
    try {
      const data = await apiRequest<NonNullable<HostState['infinity']>>('/api/host/infinity', {
        auth: true,
      });
      setInfo(data);
      setBreakInput(data.show.intermissionDefaultSec);
      setRoundMinutes(Math.max(1, Math.round((data.show.roundDurationSec ?? 600) / 60)));
    } catch {
      // handled elsewhere
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  useEffect(() => {
    if (!show) return;
    if (show.paused || !show.phaseEndsAt) {
      setDerivedRem(show.phaseRemainingSec);
      return;
    }
    const tick = () => {
      setDerivedRem(Math.max(0, (Date.parse(show.phaseEndsAt!) - Date.now()) / 1000));
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [show?.phase, show?.phaseEndsAt, show?.paused, show?.phaseRemainingSec]);

  if (!show) {
    return (
      <div className="rounded-xl border border-slate-800 bg-navy-900 p-8 text-center text-sm text-slate-400">
        Loading Event Control...
      </div>
    );
  }

  const activeStone = show.activeStoneId ? STONE_BY_ID[show.activeStoneId] : null;
  const primaryProjector = projectors[0] ?? null;
  const hasTrackWarning =
    !primaryProjector || !primaryProjector.trackLoaded || primaryProjector.shortTrackWarning;
  const nextRoundNum =
    show.stagedRound && show.stagedRound >= 1 && show.stagedRound <= 6
      ? show.stagedRound
      : show.currentRound === 0
        ? 1
        : Math.min(6, show.currentRound + 1);
  const nextStoneMeta = INFINITY_STONES[nextRoundNum - 1] ?? null;
  const isRoundStaged =
    session.status === 'ready' && Boolean(show.stagedRound) && show.phase !== 'trading';
  const configuredMin = Math.max(1, Math.round((show.roundDurationSec ?? 600) / 60));

  const post = (path: string, body?: Record<string, unknown>) =>
    apiRequest(path, {
      method: 'POST',
      auth: true,
      body: body ? JSON.stringify(body) : undefined,
    }).then(() => refresh());

  const handleStartIntroClick = () => {
    if (hasTrackWarning) {
      setConfirmSilentStart(true);
      return;
    }
    void onAction(
      () => post('/api/host/infinity/start-intro', { durationSec: 90 }),
      '1:30 intro launched!'
    );
  };

  // Status badge helper
  const statusBadge = (() => {
    if (show.phase === 'standby') {
      return { label: 'PRE-SHOW STANDBY', cls: 'border-slate-600 bg-slate-800 text-slate-200' };
    }
    if (show.phase === 'intro') {
      return {
        label: show.paused ? 'INTRO HELD' : '1:30 INTRO',
        cls: 'border-amber-500/50 bg-amber-500/15 text-amber-300',
      };
    }
    if (show.phase === 'reveal') {
      return {
        label: 'STONE REVEAL',
        cls: 'border-purple-500/50 bg-purple-500/20 text-purple-200',
      };
    }
    if (show.phase === 'trading') {
      if (session.status === 'paused' || show.paused) {
        return { label: 'PAUSED', cls: 'border-amber-500/50 bg-amber-500/15 text-amber-300' };
      }
      if (session.pricesFrozen) {
        return { label: 'PRICES FROZEN', cls: 'border-cyan-500/50 bg-cyan-500/15 text-cyan-300' };
      }
      return { label: 'MARKET OPEN', cls: 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300' };
    }
    if (show.phase === 'intermission') {
      if (isRoundStaged) {
        return {
          label: `ROUND ${nextRoundNum} READY`,
          cls: 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200',
        };
      }
      return {
        label: show.phaseEndsAt ? 'BREAK COUNTDOWN' : 'ROUND CLOSED',
        cls: 'border-amber-500/50 bg-amber-500/15 text-amber-300',
      };
    }
    if (show.phase === 'post_round_6') {
      return {
        label: 'ALL 6 COMPLETE',
        cls: 'border-purple-500/50 bg-purple-500/20 text-purple-200',
      };
    }
    if (show.phase === 'snap') {
      return {
        label: 'THE SNAP PLAYING',
        cls: 'border-red-500/50 bg-red-500/20 text-red-200',
      };
    }
    return { label: 'FINAL RESULTS', cls: 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300' };
  })();

  const displayedTimer =
    show.phase === 'intro' || show.phase === 'reveal' || show.phase === 'snap'
      ? derivedRem
      : show.phase === 'intermission' && show.phaseEndsAt
        ? derivedRem
        : session.remainingSec;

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

  return (
    <div className="space-y-4">
      {/* Compact 6-Stone Round Progress Strip */}
      <div className="rounded-xl border border-slate-800 bg-navy-900 px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {INFINITY_STONES.map((st) => {
            const lit = show.acquiredStones.includes(st.id);
            const isActive = activeStone?.id === st.id && show.phase === 'trading';
            const isStaged = isRoundStaged && nextRoundNum === st.round;
            return (
              <div
                key={st.id}
                className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 transition-colors ${
                  isActive
                    ? 'border-emerald-500/50 bg-emerald-500/10'
                    : isStaged
                      ? 'border-cyan-500/50 bg-cyan-500/10'
                      : lit
                        ? 'border-slate-700 bg-navy-950'
                        : 'border-transparent opacity-60'
                }`}
              >
                <FacetedStone stoneId={st.id} size={26} lit={lit || isActive || isStaged} pulsing={isActive} />
                <div className="leading-tight">
                  <p className={`text-[11px] font-bold uppercase ${lit || isActive || isStaged ? 'text-white' : 'text-slate-500'}`}>
                    R{st.round} · {st.name}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    {isActive ? 'Live' : isStaged ? 'Ready' : lit ? 'Done' : 'Upcoming'}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Main Single Unified Round Control Card */}
      <div className="rounded-xl border border-amber-500/40 bg-navy-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Left: Round Name, Status & Big Timer */}
          <div className="flex flex-wrap items-center gap-5">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Active Round
              </p>
              <h2 className="text-xl font-black text-white">
                {show.phase === 'standby' || show.phase === 'intro'
                  ? 'Pre-Show · Round 1 Ready'
                  : session.name}
              </h2>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase ${statusBadge.cls}`}>
                  {statusBadge.label}
                </span>
                {session.activeScenarioName && (
                  <button
                    type="button"
                    onClick={() => void onAction(api.cancelScenario, 'Active scenario cancelled')}
                    className="inline-flex items-center gap-1 rounded-full border border-purple-500/40 bg-purple-500/15 px-2 py-0.5 text-[10px] font-semibold text-purple-300 hover:bg-purple-500/25"
                  >
                    <Zap className="h-3 w-3" /> {session.activeScenarioName} ×
                  </button>
                )}
              </div>
            </div>

            <div className="h-12 w-px bg-slate-800 hidden sm:block" />

            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {show.phase === 'intermission' && show.phaseEndsAt
                  ? 'Break Left'
                  : show.phase === 'intro'
                    ? 'Intro Left'
                    : 'Round Timer'}
              </p>
              <p className="font-mono text-4xl font-black tracking-tight text-amber-400 tabular-nums leading-none mt-0.5">
                {formatTimer(displayedTimer)}
              </p>
            </div>
          </div>

          {/* Right: Projector & Audio Readiness Pill */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-navy-950 px-3 py-2 text-xs">
              {projectorCount > 0 ? (
                <Wifi className="h-4 w-4 text-emerald-400" />
              ) : (
                <WifiOff className="h-4 w-4 text-red-400" />
              )}
              <span className="font-semibold text-white">
                {projectorCount} Projector{projectorCount === 1 ? '' : 's'}
              </span>
              <span className="text-slate-600">•</span>
              <span
                className={
                  primaryProjector?.enabled && primaryProjector?.trackLoaded && !primaryProjector?.muted
                    ? 'font-semibold text-emerald-400'
                    : 'font-semibold text-amber-300'
                }
              >
                {!primaryProjector
                  ? 'No Display'
                  : primaryProjector.muted
                    ? 'Muted'
                    : primaryProjector.enabled
                      ? primaryProjector.trackLoaded
                        ? 'Audio Ready'
                        : 'No MP3'
                      : 'Click Enable Sound'}
              </span>
            </div>

            <button
              type="button"
              onClick={() =>
                void onAction(
                  () =>
                    post('/api/host/infinity/mute-round-music', {
                      muted: !show.roundMusicMutedByHost,
                    }),
                  show.roundMusicMutedByHost
                    ? 'Round music unmuted'
                    : 'Round music muted (bells/SFX active)'
                )
              }
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-bold ${
                show.roundMusicMutedByHost
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                  : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
              }`}
              title="Mute or unmute the looping round background music independently of bells & alerts"
            >
              {show.roundMusicMutedByHost ? (
                <VolumeX className="h-3.5 w-3.5" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" />
              )}
              {show.roundMusicMutedByHost ? 'Round Music: OFF' : 'Round Music: ON'}
            </button>

            <button
              type="button"
              onClick={() =>
                void onAction(
                  () => post('/api/host/infinity/mute', { muted: !show.mutedByHost }),
                  show.mutedByHost ? 'Projector unmuted' : 'Projector muted'
                )
              }
              className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border ${
                show.mutedByHost
                  ? 'border-red-500/50 bg-red-500/15 text-red-300'
                  : 'border-slate-700 bg-navy-950 text-slate-200 hover:border-amber-500/40'
              }`}
              title={show.mutedByHost ? 'Unmute All Sound' : 'Mute All Sound'}
            >
              {show.mutedByHost ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3 text-xs font-bold text-red-300 hover:bg-red-500/20"
              title="Reset the entire market & all 6 rounds back to the beginning"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Market
            </button>
          </div>
        </div>

        {/* ONE Simple Primary Action Row */}
        <div className="flex flex-wrap items-center gap-2.5 border-t border-slate-800 pt-4">
          {show.phase === 'standby' && (
            <>
              <button
                type="button"
                onClick={handleStartIntroClick}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-extrabold uppercase tracking-wider text-navy-950 hover:bg-amber-400 shadow-lg"
              >
                <Sparkles className="h-4 w-4" />
                Start 1:30 Intro
              </button>
              <button
                type="button"
                onClick={() =>
                  void onAction(
                    () => post('/api/host/infinity/open-next', { skipReveal: skipRevealOnOpen }),
                    `Starting Round 1 (${configuredMin}:00)`
                  )
                }
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-extrabold uppercase tracking-wider text-white hover:bg-emerald-500"
              >
                <Play className="h-4 w-4" />
                Start Round 1 ({configuredMin}:00)
              </button>
            </>
          )}

          {show.phase === 'intro' && (
            <>
              <button
                type="button"
                onClick={() =>
                  void onAction(
                    () => post('/api/host/infinity/hold', { hold: !show.paused }),
                    show.paused ? 'Intro resumed' : 'Intro held'
                  )
                }
                className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-extrabold uppercase text-navy-950 hover:bg-amber-400"
              >
                {show.paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                {show.paused ? 'Resume Intro' : 'Hold Intro'}
              </button>
              <button
                type="button"
                onClick={() =>
                  void onAction(
                    () => post('/api/host/infinity/open-next', { skipReveal: true }),
                    `Skipped to Round 1 (${configuredMin}:00)`
                  )
                }
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-extrabold uppercase text-white hover:bg-emerald-500"
              >
                <FastForward className="h-4 w-4" />
                Skip to Round 1 ({configuredMin}:00)
              </button>
            </>
          )}

          {show.phase === 'reveal' && (
            <button
              type="button"
              onClick={() =>
                void onAction(() => post('/api/host/infinity/skip'), 'Skipped reveal — market open!')
              }
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-extrabold uppercase text-white hover:bg-emerald-500"
            >
              <FastForward className="h-4 w-4" />
              Skip Reveal — Open Now
            </button>
          )}

          {show.phase === 'trading' && (
            <>
              {session.status === 'open' ? (
                <button
                  type="button"
                  onClick={() => void onAction(api.sessionPause, 'Round paused')}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-navy-950 hover:bg-amber-400"
                >
                  <Pause className="h-4 w-4" />
                  Pause Round
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void onAction(api.sessionResume, 'Round resumed')}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-500"
                >
                  <Play className="h-4 w-4" />
                  Resume Round
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  void onAction(
                    () => api.sessionFreeze(!session.pricesFrozen),
                    session.pricesFrozen ? 'Prices unfrozen' : 'Prices frozen (timer running)'
                  )
                }
                className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2.5 text-sm font-semibold ${
                  session.pricesFrozen
                    ? 'border-cyan-500 bg-cyan-500/20 text-cyan-200'
                    : 'border-slate-700 bg-navy-950 text-slate-200 hover:border-cyan-500/50'
                }`}
              >
                <Snowflake className="h-4 w-4" />
                {session.pricesFrozen ? 'Unfreeze Prices' : 'Freeze Prices'}
              </button>

              <div className="inline-flex items-center gap-1 rounded-xl border border-slate-800 bg-navy-950 p-1">
                <Timer className="h-3.5 w-3.5 text-slate-500 ml-1.5" />
                {[-60, 60, 120].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() =>
                      void onAction(
                        () => api.adjustTimer(d),
                        `${d > 0 ? '+' : ''}${d / 60} min on current round`
                      )
                    }
                    className="rounded-lg bg-navy-900 px-2.5 py-1 font-mono text-xs font-semibold text-slate-200 hover:bg-slate-800"
                  >
                    {d > 0 ? `+${d / 60}m` : `${d / 60}m`}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setConfirmClose(true)}
                className="ml-auto inline-flex items-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 text-sm font-extrabold uppercase text-white hover:bg-red-500"
              >
                <Square className="h-4 w-4" />
                Close Round {show.currentRound}
              </button>
            </>
          )}

          {show.phase === 'intermission' && !isRoundStaged && (
            <>
              <button
                type="button"
                onClick={() =>
                  void onAction(
                    () => post('/api/host/infinity/stage-next'),
                    `Moved to Round ${nextRoundNum} (${configuredMin}:00) — market not started`
                  )
                }
                className="inline-flex items-center gap-2 rounded-xl bg-cyan-500 px-5 py-3 text-sm font-extrabold uppercase tracking-wider text-navy-950 hover:bg-cyan-400 shadow-lg"
              >
                <ArrowRight className="h-4 w-4" />
                Go to Round {nextRoundNum} ({nextStoneMeta?.name})
              </button>
              <button
                type="button"
                onClick={() =>
                  void onAction(
                    () => post('/api/host/infinity/open-next', { skipReveal: skipRevealOnOpen }),
                    `Starting Round ${nextRoundNum} (${configuredMin}:00)`
                  )
                }
                className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/50 bg-emerald-500/15 px-4 py-3 text-sm font-bold text-emerald-300 hover:bg-emerald-500/25"
              >
                <Play className="h-4 w-4" />
                Start Now ({configuredMin}:00)
              </button>
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-navy-950 px-2.5 py-2 text-xs">
                <span className="text-slate-400">Break (s):</span>
                <input
                  type="number"
                  min={10}
                  max={3600}
                  value={breakInput}
                  onChange={(e) => setBreakInput(Number(e.target.value))}
                  className="w-14 rounded border border-slate-700 bg-navy-900 px-1.5 py-0.5 font-mono text-white"
                />
                <button
                  type="button"
                  onClick={() =>
                    void onAction(
                      () => post('/api/host/infinity/start-break', { durationSec: breakInput }),
                      `Started ${breakInput}s break countdown`
                    )
                  }
                  className="rounded bg-amber-500/20 px-2 py-0.5 font-bold text-amber-300 hover:bg-amber-500/30"
                >
                  Start Break
                </button>
              </div>
            </>
          )}

          {show.phase === 'intermission' && isRoundStaged && (
            <>
              <button
                type="button"
                onClick={() =>
                  void onAction(
                    () => post('/api/host/infinity/open-next', { skipReveal: skipRevealOnOpen }),
                    `Starting Round ${nextRoundNum} (${configuredMin}:00)`
                  )
                }
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-extrabold uppercase tracking-wider text-white hover:bg-emerald-500 shadow-lg"
              >
                <Play className="h-4 w-4" />
                Start Round {nextRoundNum} ({configuredMin}:00)
              </button>
              <span className="text-xs text-cyan-200">
                Round {nextRoundNum} is staged with carried-forward prices. Market has <strong>not</strong> started yet.
              </span>
            </>
          )}

          {show.phase === 'post_round_6' && (
            <button
              type="button"
              onClick={() => setConfirmSnap(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-purple-600 to-amber-500 px-6 py-3 text-sm font-extrabold uppercase tracking-wider text-white hover:brightness-110 shadow-lg"
            >
              <Zap className="h-4 w-4" />
              Trigger Snap Finale
            </button>
          )}

          {show.phase === 'snap' && (
            <button
              type="button"
              onClick={() =>
                void onAction(() => post('/api/host/infinity/show-results'), 'Skipped to final results')
              }
              className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-extrabold uppercase text-navy-950 hover:bg-amber-400"
            >
              <FastForward className="h-4 w-4" />
              Skip to Results
            </button>
          )}

          {show.phase === 'results' && (
            <>
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-extrabold uppercase tracking-wider text-navy-950 hover:bg-amber-400 shadow-lg"
              >
                <RotateCcw className="h-4 w-4" />
                Reset Market (Start Fresh)
              </button>
              <button
                type="button"
                onClick={() =>
                  void onAction(
                    () => post('/api/host/infinity/mode', { enabled: false }),
                    'Returned to standard dashboard'
                  )
                }
                className="inline-flex items-center gap-2 rounded-xl bg-slate-700 px-5 py-3 text-sm font-bold text-white hover:bg-slate-600"
              >
                <LayoutDashboard className="h-4 w-4" />
                Normal Dashboard
              </button>
            </>
          )}
        </div>

        {/* Default Round Duration (Applies to every round — default 10 min) */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-slate-400">Default round length:</span>
            <input
              type="number"
              min={1}
              max={120}
              value={roundMinutes}
              onChange={(e) => setRoundMinutes(Number(e.target.value))}
              className="w-16 rounded border border-slate-700 bg-navy-950 px-2 py-1 font-mono text-white text-center"
            />
            <span className="text-slate-400">min</span>
            <button
              type="button"
              onClick={() =>
                void onAction(
                  () => post('/api/host/infinity/round-duration', { durationSec: roundMinutes * 60 }),
                  `All future rounds set to ${roundMinutes} min`
                )
              }
              className="rounded-md bg-slate-800 px-2.5 py-1 font-semibold text-amber-300 hover:bg-slate-700"
            >
              Save
            </button>
          </div>

          <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={skipRevealOnOpen}
              onChange={(e) => setSkipRevealOnOpen(e.target.checked)}
              className="accent-amber-500"
            />
            Skip 7s reveal animation on start
          </label>
        </div>

        {hasTrackWarning && show.phase === 'standby' && (
          <div className="flex items-center gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            Embedded MP3 is ready in the site. Open <strong>/display</strong> on the projector laptop and click <strong>Enable Venue Sound</strong> once before starting.
          </div>
        )}
      </div>

      {/* Live Quick Stock Controls (All 5 Stocks at a Glance) */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
        {stocks.map((stock) => {
          const change = stock.currentPrice - stock.openingPrice;
          const pct = stock.openingPrice > 0 ? (change / stock.openingPrice) * 100 : 0;
          const up = change >= 0;
          return (
            <div
              key={stock.symbol}
              className="rounded-xl border border-slate-800 bg-navy-900 p-3.5 space-y-2.5 relative overflow-hidden"
            >
              <div className="absolute inset-x-0 top-0 h-[2px]" style={{ backgroundColor: stock.color }} />
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <StockLogo symbol={stock.symbol} size={28} />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-white">{stock.symbol}</p>
                    <p className="text-[10px] text-slate-400">
                      {stock.mode === 'manual'
                        ? 'Manual'
                        : stock.mode === 'target'
                          ? 'Target'
                          : DIRECTION_LABELS[stock.direction]}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void onAction(
                      () => api.toggleFreezeStock(stock.symbol, !stock.frozen),
                      `${stock.symbol} ${stock.frozen ? 'resumed' : 'frozen'}`
                    )
                  }
                  className={`rounded-md p-1.5 border ${
                    stock.frozen
                      ? 'border-cyan-500 bg-cyan-500/20 text-cyan-300'
                      : 'border-slate-700 bg-navy-950 text-slate-400 hover:text-cyan-300'
                  }`}
                  title={stock.frozen ? 'Resume stock' : 'Freeze stock'}
                >
                  <Snowflake className="h-3.5 w-3.5" />
                </button>
              </div>

              <div>
                <p className="font-mono text-xl font-bold text-white tabular-nums leading-none">
                  {formatINR(stock.currentPrice)}
                </p>
                <p className={`mt-1 font-mono text-[11px] font-semibold tabular-nums ${up ? 'text-emerald-400' : 'text-red-400'}`}>
                  {formatSignedINR(change)} ({formatSignedPct(pct)})
                </p>
              </div>

              <div className="grid grid-cols-4 gap-1 text-[10px] font-mono font-bold">
                {[-5, -1, 1, 5].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() =>
                      void onAction(
                        () => api.quickAdjust(stock.symbol, 'percent', val),
                        `${stock.symbol} ${val > 0 ? '+' : ''}${val}%`
                      )
                    }
                    className={`rounded border py-1 ${
                      val > 0
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                        : 'border-red-500/30 bg-red-500/10 text-red-300 hover:bg-red-500/20'
                    }`}
                  >
                    {val > 0 ? `+${val}%` : `${val}%`}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* Live Preview Chart */}
      <div className="h-[300px]">
        <CombinedPriceChart stocks={publicStocks} history={history} compact />
      </div>

      {/* Collapsible Extras (Audio Test, Low Motion, Rehearsal, Reset) */}
      <div className="rounded-xl border border-slate-800 bg-navy-900">
        <button
          type="button"
          onClick={() => setShowExtras((v) => !v)}
          className="flex w-full items-center justify-between px-4 py-3 text-xs font-bold uppercase tracking-wider text-slate-300 hover:text-white"
        >
          <span>Show Extras, Audio Test & Rehearsal Mode</span>
          {showExtras ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>

        {showExtras && (
          <div className="space-y-4 border-t border-slate-800 p-4 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void onAction(() => post('/api/host/infinity/sound-test'), 'Sent sound test chime')}
                className="rounded-lg border border-slate-700 bg-navy-950 px-3 py-1.5 font-semibold text-amber-300 hover:border-amber-500/40"
              >
                Sound Test
              </button>
              <button
                type="button"
                onClick={() => void onAction(() => post('/api/host/infinity/stop-sound'), 'Stopped all venue sound')}
                className="rounded-lg border border-slate-700 bg-navy-950 px-3 py-1.5 font-semibold text-slate-300 hover:border-red-500/40"
              >
                Stop All Sound
              </button>
              <button
                type="button"
                onClick={() =>
                  void onAction(
                    () => post('/api/host/infinity/low-motion', { lowMotion: !show.lowMotion }),
                    show.lowMotion ? 'Full motion restored' : 'Low-motion mode enabled'
                  )
                }
                className={`rounded-lg border px-3 py-1.5 font-semibold ${
                  show.lowMotion
                    ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                    : 'border-slate-700 bg-navy-950 text-slate-300'
                }`}
              >
                Low Motion: {show.lowMotion ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={() =>
                  void onAction(
                    () => post('/api/host/infinity/mode', { enabled: !show.enabled }),
                    show.enabled ? 'Switched to standard dashboard' : 'Enabled Infinity overlays'
                  )
                }
                className="rounded-lg border border-slate-700 bg-navy-950 px-3 py-1.5 font-semibold text-cyan-300"
              >
                {show.enabled ? 'Hide Infinity Overlays' : 'Show Infinity Overlays'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('sessions')}
                className="rounded-lg border border-slate-700 bg-navy-950 px-3 py-1.5 font-semibold text-slate-200"
              >
                Manage Custom Sessions
              </button>
              <button
                type="button"
                onClick={() =>
                  void onAction(
                    () => post('/api/host/infinity/reset-show'),
                    'Reset show sequence to Standby (DB history preserved)'
                  )
                }
                className="ml-auto inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-navy-950 px-3 py-1.5 text-slate-400 hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset Show State
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-purple-500/35 bg-navy-950 p-3.5">
              <div className="flex items-center gap-2">
                <FlaskConical className="h-4 w-4 text-purple-400" />
                <div>
                  <p className="font-bold text-white">Isolated 6-Round Rehearsal Sandbox</p>
                  <p className="text-[11px] text-slate-400">
                    Short timers with sample data — never touches live competition data.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {!rehearsal?.active ? (
                  <button
                    type="button"
                    onClick={() =>
                      void onAction(
                        () =>
                          post('/api/host/infinity/rehearsal/start', {
                            introDurationSec: 12,
                            tradingDurationSec: 12,
                            intermissionDurationSec: 10,
                            revealDurationSec: 5,
                          }),
                        'Started rehearsal sandbox!'
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-purple-600 px-3 py-1.5 font-bold text-white hover:bg-purple-500"
                  >
                    <Play className="h-3 w-3" /> Start Rehearsal
                  </button>
                ) : (
                  <>
                    <span className="rounded bg-purple-500/20 px-2 py-0.5 font-bold uppercase text-purple-200">
                      {rehearsal.phase} · R{rehearsal.currentRound}/6
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void onAction(() => post('/api/host/infinity/rehearsal/advance'), 'Advanced step')
                      }
                      className="rounded-lg border border-purple-500/40 bg-purple-500/15 px-3 py-1 font-semibold text-purple-200"
                    >
                      Advance
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void onAction(() => post('/api/host/infinity/rehearsal/stop'), 'Rehearsal stopped')
                      }
                      className="rounded-lg border border-red-500/40 bg-red-500/15 px-3 py-1 font-semibold text-red-300"
                    >
                      Stop
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Confirmations */}
      <ConfirmModal
        open={confirmReset}
        title="Reset Entire Market & Start Fresh?"
        description="This resets all 6 Infinity rounds back to Pre-Show Standby, clears the active chart history, resets the timer to 10:00, and restores all 5 stocks to their starting prices (GOOGLE ₹1,750, FEDERALBNK ₹1,550, NVDA ₹1,950, NTPC ₹1,650, TATAMOTORS ₹1,850)."
        confirmLabel="Reset Market"
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          setConfirmReset(false);
          void onAction(
            () => post('/api/host/infinity/reset-event'),
            'Market reset! Ready to start fresh from Round 1.'
          );
        }}
      />

      <ConfirmModal
        open={confirmClose}
        title={`Close Round ${show.currentRound}?`}
        description="This stops the trading timer, freezes final prices, saves the round snapshot, rings the closing bell, and moves the projector to Intermission."
        confirmLabel={`Close Round ${show.currentRound}`}
        onCancel={() => setConfirmClose(false)}
        onConfirm={() => {
          setConfirmClose(false);
          void onAction(api.sessionClose, `Closed Round ${show.currentRound}`);
        }}
      />

      <ConfirmModal
        open={confirmSnap}
        title="Trigger THE SNAP Finale?"
        description="Plays the ~14-second finale sequence on the projector: all 6 stones converge, music cuts, one crisp snap plays, dust dissolve, 2s black silence, then saved Round 1 → Round 6 results fade up. No data is erased."
        confirmLabel="Trigger Snap"
        onCancel={() => setConfirmSnap(false)}
        onConfirm={() => {
          setConfirmSnap(false);
          void onAction(
            () => post('/api/host/infinity/trigger-snap', { confirmed: true }),
            'THE SNAP triggered!'
          );
        }}
      />

      <ConfirmModal
        open={confirmSilentStart}
        title="Start 1:30 Intro Without Confirmed Projector Audio?"
        description="Open /display on the projector laptop and click Enable Venue Sound once first, or proceed silently."
        confirmLabel="Start Silently"
        danger={false}
        onCancel={() => setConfirmSilentStart(false)}
        onConfirm={() => {
          setConfirmSilentStart(false);
          void onAction(
            () => post('/api/host/infinity/start-intro', { durationSec: 90 }),
            '1:30 intro launched (silent mode)'
          );
        }}
      />
    </div>
  );
};
