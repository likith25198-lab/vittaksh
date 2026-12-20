import React, { useEffect, useRef } from 'react';
import { FastForward, Trophy, TrendingDown } from 'lucide-react';
import {
  INFINITY_BACKGROUNDS,
  INFINITY_STONES,
  STONE_BY_ID,
  type InfinityShowState,
  type InfinityStoneId,
  type RoundSnapshot,
} from '../../lib/infinityTypes';
import { FacetedStone } from './FacetedStone';
import { formatINR, formatSignedPct, formatTimer } from '../../lib/format';

// 1. SIX-STONE PROGRESS STRIP (Placed above chart during trading)
export const SixStoneProgressStrip: React.FC<{
  acquiredStones: InfinityStoneId[];
  currentRound: number;
  lowMotion?: boolean;
}> = ({ acquiredStones, currentRound, lowMotion = false }) => {
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800/90 bg-navy-900/90 px-3 py-1.5">
      <div className="flex items-center gap-2">
        <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-amber-400">
          Infinity Round {Math.max(1, currentRound)} / 6
        </span>
      </div>
      <div className="flex items-center gap-3 sm:gap-5">
        {INFINITY_STONES.map((stone) => {
          const isAcquired = acquiredStones.includes(stone.id);
          const isCurrent = stone.round === currentRound;
          return (
            <div key={stone.id} className="flex items-center gap-1.5">
              <FacetedStone
                stoneId={stone.id}
                size={22}
                lit={isAcquired || isCurrent}
                pulsing={isCurrent && !lowMotion}
              />
              <span
                className={`hidden md:inline text-[11px] font-semibold uppercase tracking-wider ${
                  isCurrent
                    ? 'text-white'
                    : isAcquired
                      ? 'text-slate-300'
                      : 'text-slate-600'
                }`}
              >
                {stone.name}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// 2. INTERMISSION SCREEN (Between Rounds 1-5)
export const IntermissionScreen: React.FC<{
  snapshot: RoundSnapshot;
  acquiredStones: InfinityStoneId[];
  nextStoneId: InfinityStoneId | null;
  remainingSec: number;
  isCountdownActive: boolean;
  paused: boolean;
}> = ({ snapshot, acquiredStones, nextStoneId, remainingSec, isCountdownActive, paused }) => {
  const fromStone = STONE_BY_ID[snapshot.stoneId];
  const nextStone = nextStoneId ? STONE_BY_ID[nextStoneId] : null;
  const bgImage = INFINITY_BACKGROUNDS[nextStone?.id ?? fromStone.id];

  return (
    <div className="fixed inset-0 z-40 flex flex-col items-center justify-center overflow-hidden bg-[#040711] p-6 transition-all duration-1000">
      {/* Upcoming Round Infinity Stone World Background */}
      <img
        src={bgImage}
        alt=""
        aria-hidden="true"
        className="absolute inset-0 h-full w-full object-cover object-center pointer-events-none"
      />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background: `radial-gradient(circle at center, rgba(4,7,17,0.58) 0%, rgba(4,7,17,0.42) 60%, rgba(2,4,10,0.72) 100%), linear-gradient(135deg, ${fromStone.accentHex}18 0%, transparent 45%, ${(nextStone?.accentHex ?? '#eab308')}22 100%)`,
        }}
      />
      <div className="relative z-10 w-full max-w-5xl rounded-2xl border border-slate-700/80 bg-navy-950/78 p-6 xl:p-8 shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.28em]" style={{ color: fromStone.accentHex }}>
              {fromStone.name} Stone Secured • Round {snapshot.round} / 6
            </p>
            <h2 className="mt-1 text-3xl xl:text-4xl font-black uppercase tracking-wide text-white">
              Round {snapshot.round} Complete
            </h2>
          </div>

          <div className="flex flex-col items-end">
            <span className="text-[11px] font-bold uppercase tracking-[0.22em] text-amber-300">
              {paused ? 'Hold' : isCountdownActive ? 'Next Opening In' : 'Awaiting Next Opening'}
            </span>
            {isCountdownActive ? (
              <span className="font-mono text-4xl font-black text-white tabular-nums">
                {formatTimer(remainingSec)}
              </span>
            ) : (
              <span className="mt-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-0.5 text-xs font-semibold text-amber-200">
                Host Controlled Hold
              </span>
            )}
          </div>
        </div>

        {/* Stones Acquired Strip */}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-4">
          {INFINITY_STONES.map((st) => {
            const lit = acquiredStones.includes(st.id);
            const isNext = nextStone?.id === st.id;
            return (
              <div key={st.id} className="flex items-center gap-2">
                <FacetedStone stoneId={st.id} size={isNext ? 34 : 26} lit={lit} pulsing={isNext} />
                <span className={`text-xs font-bold uppercase ${lit ? 'text-white' : isNext ? 'text-amber-300' : 'text-slate-600'}`}>
                  {st.name}
                  {isNext && ' (Next)'}
                </span>
              </div>
            );
          })}
        </div>

        {/* Strongest & Weakest (handles ties & flat honestly!) */}
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
              <Trophy className="h-3.5 w-3.5" />
              {snapshot.isAllFlat
                ? 'Strongest (All Flat)'
                : snapshot.strongest.length > 1
                  ? 'Strongest (Tied)'
                  : 'Strongest Performer'}
            </div>
            <p className="mt-1 text-lg font-bold text-white">
              {snapshot.isAllFlat
                ? 'No change across stocks (0.00%)'
                : `${snapshot.strongest.map((s) => s.symbol).join(', ')} — ${formatSignedPct(snapshot.strongest[0]?.percentChange ?? 0)}`}
            </p>
          </div>

          <div className="rounded-xl border border-red-500/35 bg-red-500/10 p-3.5">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-red-300">
              <TrendingDown className="h-3.5 w-3.5" />
              {snapshot.isAllFlat
                ? 'Weakest (All Flat)'
                : snapshot.weakest.length > 1
                  ? 'Weakest (Tied)'
                  : 'Weakest Performer'}
            </div>
            <p className="mt-1 text-lg font-bold text-white">
              {snapshot.isAllFlat
                ? 'No change across stocks (0.00%)'
                : `${snapshot.weakest.map((s) => s.symbol).join(', ')} — ${formatSignedPct(snapshot.weakest[0]?.percentChange ?? 0)}`}
            </p>
          </div>
        </div>

        {/* All 5 Closing Prices */}
        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
          {snapshot.stocks.map((s) => (
            <div
              key={s.symbol}
              className="rounded-xl border border-slate-800 bg-navy-950/90 p-3 text-center"
            >
              <span className="text-xs font-bold tracking-wider text-slate-300">{s.symbol}</span>
              <p className="mt-1 font-mono text-lg font-bold text-white tabular-nums">
                {formatINR(s.closingPrice)}
              </p>
              <span
                className={`mt-0.5 inline-block font-mono text-xs font-semibold ${
                  s.percentChange > 0
                    ? 'text-emerald-400'
                    : s.percentChange < 0
                      ? 'text-red-400'
                      : 'text-slate-400'
                }`}
              >
                {formatSignedPct(s.percentChange)}
              </span>
            </div>
          ))}
        </div>

        {nextStone && (
          <p className="mt-5 text-center text-xs font-semibold uppercase tracking-[0.26em] text-slate-400">
            Next Reveal: <span style={{ color: nextStone.accentHex }}>{nextStone.name} Stone</span> • Round {nextStone.round} / 6
          </p>
        )}
      </div>
    </div>
  );
};

// 3. POST ROUND 6 HOLD SCREEN (All 6 stones lit awaiting Trigger Snap)
export const PostRound6HoldScreen: React.FC = () => (
  <div className="fixed inset-0 z-40 flex flex-col items-center justify-center overflow-hidden bg-[#040711] p-6 text-center">
    <img
      src={INFINITY_BACKGROUNDS.snap}
      alt=""
      aria-hidden="true"
      className="absolute inset-0 h-full w-full object-cover object-center pointer-events-none"
    />
    <div
      className="absolute inset-0 pointer-events-none"
      style={{
        background:
          'radial-gradient(circle at center, rgba(4,7,17,0.58) 0%, rgba(4,7,17,0.36) 55%, rgba(2,4,10,0.72) 100%)',
      }}
    />
    <div className="relative z-10 flex flex-col items-center">
      <div className="flex items-center gap-4 mb-6">
        {INFINITY_STONES.map((st) => (
          <FacetedStone key={st.id} stoneId={st.id} size={46} lit pulsing />
        ))}
      </div>
      <p className="text-xs font-bold uppercase tracking-[0.35em] text-amber-400">
        All Six Stones Secured
      </p>
      <h2 className="mt-2 text-4xl sm:text-5xl font-black uppercase tracking-wider text-white">
        Final Round Complete
      </h2>
      <p className="mt-3 max-w-md text-sm text-slate-200">
        Final prices and complete trading history are safely saved. Awaiting host confirmation for finale.
      </p>
    </div>
  </div>
);

// 4. THE SNAP (~14s Finale Sequence: Converge -> Snap -> Dust -> 2s Black -> Fade to Results)
export const SnapFinaleSequence: React.FC<{
  remainingSec: number;
  durationSec: number;
  lowMotion?: boolean;
  onSkip: () => void;
}> = ({ remainingSec, durationSec, lowMotion = false, onSkip }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const elapsed = Math.max(0, durationSec - remainingSec);

  const stage: 'converge' | 'dust' | 'black' | 'fade_results' =
    elapsed < 5.2
      ? 'converge'
      : elapsed < 9.5
        ? 'dust'
        : elapsed < 11.5
          ? 'black'
          : 'fade_results';

  useEffect(() => {
    if (lowMotion) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const particles = Array.from({ length: 240 }, (_, i) => ({
      x: ((i * 59) % 100) / 100,
      y: ((i * 31) % 100) / 100,
      vx: 0.4 + ((i * 17) % 10) * 0.14,
      vy: -0.35 - ((i * 23) % 10) * 0.12,
      size: 1.5 + (i % 4),
      gold: i % 5 === 0,
    }));

    let rafId = 0;
    const startWall = performance.now();
    const render = (now: number) => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const t = (now - startWall) / 1000;
      ctx.clearRect(0, 0, w, h);

      if (stage === 'dust') {
        const dp = Math.min(1, t / 4);
        particles.forEach((p) => {
          const px = p.x * w + p.vx * t * 140;
          const py = p.y * h + p.vy * t * 110;
          const alpha = Math.max(0, 1 - dp * 0.92);
          ctx.fillStyle = p.gold
            ? `rgba(251, 191, 36, ${alpha * 0.75})`
            : `rgba(148, 163, 184, ${alpha * 0.65})`;
          ctx.beginPath();
          ctx.arc(px, py, p.size, 0, Math.PI * 2);
          ctx.fill();
        });
      }
      rafId = requestAnimationFrame(render);
    };
    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [stage, lowMotion]);

  if (stage === 'black') {
    return (
      <div className="fixed inset-0 z-50 bg-black flex items-end justify-end p-6">
        <button
          type="button"
          onClick={onSkip}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 px-3 py-1.5 text-xs text-slate-500 hover:text-white"
        >
          <FastForward className="h-3.5 w-3.5" /> Skip to results
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-[#04060d] transition-opacity duration-700">
      {/* Full Gauntlet (All 6 Stones) Background for The Snap */}
      <img
        src={INFINITY_BACKGROUNDS.snap}
        alt=""
        aria-hidden="true"
        className={`absolute inset-0 h-full w-full object-cover object-center pointer-events-none transition-opacity duration-1000 ${
          stage === 'converge' ? 'opacity-100' : stage === 'dust' ? 'opacity-25' : 'opacity-40'
        }`}
      />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at center, rgba(4,6,13,0.45) 0%, rgba(4,6,13,0.28) 55%, rgba(0,0,0,0.72) 100%)',
        }}
      />
      {stage === 'converge' && (
        <div className="relative z-10 flex flex-col items-center justify-center">
          <div className="relative h-72 w-72 flex items-center justify-center">
            {INFINITY_STONES.map((st, idx) => {
              const p = Math.min(1, elapsed / 4.8);
              const radius = 150 * (1 - p * 0.88);
              const angle = (idx / 6) * Math.PI * 2 + p * 3.8;
              return (
                <div
                  key={st.id}
                  className="absolute transition-transform"
                  style={{
                    transform: `translate(${Math.cos(angle) * radius}px, ${Math.sin(angle) * radius}px) scale(${1 + p * 0.25})`,
                  }}
                >
                  <FacetedStone stoneId={st.id} size={42} lit />
                </div>
              );
            })}
            <div
              className="absolute h-44 w-44 rounded-full blur-3xl pointer-events-none"
              style={{
                background: 'radial-gradient(circle, rgba(251,191,36,0.75) 0%, transparent 72%)',
                opacity: Math.min(1, elapsed / 4.8),
              }}
            />
          </div>
          <p className="mt-4 text-xs font-bold uppercase tracking-[0.42em] text-amber-300">
            Inevitable
          </p>
        </div>
      )}

      {stage === 'dust' && (
        <>
          <canvas ref={canvasRef} className="absolute inset-0 pointer-events-none" />
          <div className="relative z-10 text-center opacity-50 transition-opacity duration-1000">
            <p className="text-sm font-bold uppercase tracking-[0.36em] text-slate-400">
              Market Concluded
            </p>
          </div>
        </>
      )}

      <button
        type="button"
        onClick={onSkip}
        className="absolute bottom-6 right-6 z-20 inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-navy-900/80 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:border-amber-500/50 hover:text-white"
      >
        <FastForward className="h-3.5 w-3.5" /> Skip to results
      </button>
    </div>
  );
};

// 5. FINAL SAVED EVENT RESULTS (No invented participant leaderboard, never erases data!)
export const FinalEventResultsScreen: React.FC<{
  results: NonNullable<InfinityShowState['finalEventResults']>;
  brandTitle: string;
}> = ({ results, brandTitle }) => {
  return (
    <div className="fixed inset-0 z-40 flex flex-col items-center justify-center overflow-y-auto bg-[#040711] p-6">
      <img
        src={INFINITY_BACKGROUNDS.snap}
        alt=""
        aria-hidden="true"
        className="absolute inset-0 h-full w-full object-cover object-center pointer-events-none opacity-65"
      />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at center, rgba(4,7,17,0.72) 0%, rgba(4,7,17,0.58) 55%, rgba(2,4,10,0.82) 100%)',
        }}
      />
      <div className="relative z-10 w-full max-w-5xl rounded-2xl border border-amber-500/45 bg-navy-950/85 p-6 xl:p-8 shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.32em] text-amber-400">
              {brandTitle} • Final Event Results
            </p>
            <h2 className="mt-1 text-3xl xl:text-4xl font-black uppercase tracking-wide text-white">
              The Infinity Exchange Summary
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {INFINITY_STONES.map((st) => (
              <FacetedStone key={st.id} stoneId={st.id} size={24} lit />
            ))}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
              {results.isAllFlat
                ? 'Strongest (All Flat)'
                : results.strongest.length > 1
                  ? 'Strongest Overall (Tied)'
                  : 'Strongest Overall Performer'}
            </span>
            <p className="mt-1 text-xl font-bold text-white">
              {results.isAllFlat
                ? '0.00% across all stocks'
                : `${results.strongest.map((s) => s.symbol).join(', ')} (${formatSignedPct(results.strongest[0]?.percentChange ?? 0)})`}
            </p>
          </div>
          <div className="rounded-xl border border-red-500/35 bg-red-500/10 p-4">
            <span className="text-[11px] font-bold uppercase tracking-wider text-red-300">
              {results.isAllFlat
                ? 'Weakest (All Flat)'
                : results.weakest.length > 1
                  ? 'Weakest Overall (Tied)'
                  : 'Weakest Overall Performer'}
            </span>
            <p className="mt-1 text-xl font-bold text-white">
              {results.isAllFlat
                ? '0.00% across all stocks'
                : `${results.weakest.map((s) => s.symbol).join(', ')} (${formatSignedPct(results.weakest[0]?.percentChange ?? 0)})`}
            </p>
          </div>
        </div>

        <div className="mt-5 overflow-x-auto rounded-xl border border-slate-800">
          <table className="w-full text-sm">
            <thead className="bg-navy-950 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-3 text-left">Company</th>
                <th className="px-4 py-3 text-right">Event Opening (R1)</th>
                <th className="px-4 py-3 text-right">Final Price (R6)</th>
                <th className="px-4 py-3 text-right">Change (₹)</th>
                <th className="px-4 py-3 text-right">Overall Return</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 font-mono tabular-nums">
              {results.stocks.map((st) => (
                <tr key={st.symbol}>
                  <td className="px-4 py-3 font-sans font-bold text-white">
                    {st.symbol}{' '}
                    <span className="text-xs font-normal text-slate-400">{st.name}</span>
                  </td>
                  <td className="px-4 py-3 text-right text-slate-300">
                    {formatINR(st.openingPrice)}
                  </td>
                  <td className="px-4 py-3 text-right font-bold text-white">
                    {formatINR(st.closingPrice)}
                  </td>
                  <td
                    className={`px-4 py-3 text-right ${
                      st.change > 0
                        ? 'text-emerald-400'
                        : st.change < 0
                          ? 'text-red-400'
                          : 'text-slate-400'
                    }`}
                  >
                    {st.change > 0 ? '+' : ''}
                    {formatINR(st.change)}
                  </td>
                  <td
                    className={`px-4 py-3 text-right font-bold ${
                      st.percentChange > 0
                        ? 'text-emerald-400'
                        : st.percentChange < 0
                          ? 'text-red-400'
                          : 'text-slate-400'
                    }`}
                  >
                    {formatSignedPct(st.percentChange)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="mt-4 text-center text-[11px] text-slate-500">
          Simulated market results preserved safely in database. Participants calculate trades offline.
        </p>
      </div>
    </div>
  );
};
