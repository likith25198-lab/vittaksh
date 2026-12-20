import React, { useEffect, useRef, useState } from 'react';
import { FastForward, Play, Volume2, VolumeX } from 'lucide-react';
import type { PublicStockState } from '../types';
import { StockLogo } from './StockLogo';
import { playCinematicIntroAudio, unlockAudio, type IntroAudioHandle } from '../lib/soundEffects';

interface CinematicIntroProps {
  mode: 'gate' | 'playing';
  brandTitle: string;
  eventSubtitle: string;
  exchangeTitle: string;
  stocks: PublicStockState[];
  muted: boolean;
  onToggleMute: () => void;
  onStartFromGate: () => void;
  onComplete: () => void;
  onSkip: () => void;
}

const TOTAL_DURATION_MS = 11200;

const INFINITY_STONES = [
  { name: 'Space', color: '#3b82f6', glow: 'rgba(59,130,246,0.9)', enterMs: 1850 },
  { name: 'Mind', color: '#facc15', glow: 'rgba(250,204,21,0.9)', enterMs: 2380 },
  { name: 'Reality', color: '#ef4444', glow: 'rgba(239,68,68,0.9)', enterMs: 2910 },
  { name: 'Power', color: '#a855f7', glow: 'rgba(168,85,247,0.9)', enterMs: 3440 },
  { name: 'Time', color: '#22c55e', glow: 'rgba(34,197,94,0.9)', enterMs: 3970 },
  { name: 'Soul', color: '#f97316', glow: 'rgba(249,115,22,0.9)', enterMs: 4500 },
];

interface Star {
  x: number;
  y: number;
  z: number;
  size: number;
  gold: boolean;
}

interface Ripple {
  t0: number;
  color: string;
  maxRadius: number;
}

export const CinematicIntro: React.FC<CinematicIntroProps> = ({
  mode,
  brandTitle,
  eventSubtitle,
  exchangeTitle,
  stocks,
  muted,
  onToggleMute,
  onStartFromGate,
  onComplete,
  onSkip,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<IntroAudioHandle | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);

  // Stop audio on unmount
  useEffect(() => {
    return () => {
      audioRef.current?.stop();
    };
  }, []);

  // Main Canvas + Timeline loop
  useEffect(() => {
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
    window.addEventListener('resize', resize);

    const stars: Star[] = Array.from({ length: 140 }, () => ({
      x: (Math.random() - 0.5) * 2,
      y: (Math.random() - 0.5) * 2,
      z: Math.random() * 1.2 + 0.1,
      size: Math.random() * 1.8 + 0.6,
      gold: Math.random() < 0.35,
    }));

    const ripples: Ripple[] = [];
    const triggeredStones = new Set<number>();
    let burstTriggered = false;
    let rafId = 0;
    const startWall = performance.now();

    if (mode === 'playing') {
      audioRef.current?.stop();
      audioRef.current = playCinematicIntroAudio(muted);
    }

    const render = (now: number) => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const cx = w / 2;
      const cy = h / 2;
      const minDim = Math.min(w, h);
      const t = mode === 'gate' ? (now - startWall) : Math.min(TOTAL_DURATION_MS, now - startWall);

      if (mode === 'playing') {
        setElapsedMs(t);
      }

      // Cosmic deep backdrop
      const bg = ctx.createRadialGradient(cx, cy, minDim * 0.04, cx, cy, Math.max(w, h) * 0.72);
      bg.addColorStop(0, mode === 'playing' && t > 5800 && t < 6700 ? '#2c1e0c' : '#0f162b');
      bg.addColorStop(0.55, '#070b16');
      bg.addColorStop(1, '#02040a');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Subtle starfield drifting gently toward viewer
      const speed =
        mode === 'gate'
          ? 0.0005
          : t > 4900 && t < 6200
            ? 0.0085
            : t >= 6200
              ? 0.0014
              : 0.0018;

      for (const s of stars) {
        s.z -= speed;
        if (s.z <= 0.05) {
          s.z = 1.25;
          s.x = (Math.random() - 0.5) * 2;
          s.y = (Math.random() - 0.5) * 2;
        }
        const sx = cx + (s.x / s.z) * (w * 0.55);
        const sy = cy + (s.y / s.z) * (h * 0.55);
        const alpha = Math.min(0.85, (1.25 - s.z) * 0.9);
        if (sx < -10 || sx > w + 10 || sy < -10 || sy > h + 10) continue;
        ctx.beginPath();
        ctx.arc(sx, sy, s.size / Math.max(0.4, s.z), 0, Math.PI * 2);
        ctx.fillStyle = s.gold
          ? `rgba(251, 191, 36, ${alpha * 0.75})`
          : `rgba(203, 213, 225, ${alpha * 0.6})`;
        ctx.fill();
      }

      // Base ring geometry
      const ringRadius = minDim * (mode === 'gate' ? 0.25 : t >= 6200 ? 0.34 : 0.26);

      if (mode === 'gate') {
        // Gentle idle Infinity Stone orbit on pre-show gate
        ctx.save();
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.25)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy, ringRadius, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(245, 158, 11, 0.1)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, ringRadius * 1.12, 0, Math.PI * 2);
        ctx.stroke();

        INFINITY_STONES.forEach((stone, idx) => {
          const angle = t * 0.00045 + (idx * Math.PI * 2) / 6;
          const x = cx + Math.cos(angle) * ringRadius;
          const y = cy + Math.sin(angle) * ringRadius;
          const g = ctx.createRadialGradient(x, y, 1, x, y, 24);
          g.addColorStop(0, '#ffffff');
          g.addColorStop(0.28, stone.color);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(x, y, 24, 0, Math.PI * 2);
          ctx.fill();
        });
        ctx.restore();
      } else {
        // Trigger shockwave ripple on each stone lock-in
        INFINITY_STONES.forEach((stone, idx) => {
          if (t >= stone.enterMs && !triggeredStones.has(idx)) {
            triggeredStones.add(idx);
            ripples.push({ t0: t, color: stone.color, maxRadius: minDim * 0.58 });
          }
        });

        // Trigger convergence burst at 6200ms
        if (t >= 6200 && !burstTriggered) {
          burstTriggered = true;
          ripples.push({ t0: t, color: '#fbbf24', maxRadius: Math.max(w, h) * 0.85 });
          ripples.push({ t0: t + 120, color: '#ffffff', maxRadius: Math.max(w, h) * 0.6 });
        }

        // Draw expanding shockwave ripples
        for (let i = ripples.length - 1; i >= 0; i -= 1) {
          const r = ripples[i];
          const p = (t - r.t0) / 1000;
          if (p < 0) continue;
          if (p > 1.2) {
            ripples.splice(i, 1);
            continue;
          }
          const radius = Math.pow(p / 1.2, 0.72) * r.maxRadius;
          ctx.save();
          ctx.strokeStyle = r.color;
          ctx.globalAlpha = Math.max(0, (1 - p / 1.2) * 0.6);
          ctx.lineWidth = Math.max(1, (1 - p / 1.2) * 4);
          ctx.beginPath();
          ctx.arc(cx, cy, radius, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Draw golden convergence ring
        if (t > 1200 && t < 9900) {
          const ringAlpha =
            t < 2000
              ? (t - 1200) / 800
              : t > 6200
                ? Math.max(0.18, 1 - (t - 6200) / 3600)
                : 0.75;
          ctx.save();
          ctx.strokeStyle = `rgba(245, 158, 11, ${ringAlpha * 0.45})`;
          ctx.lineWidth = t > 4900 && t < 6200 ? 3.2 : 1.8;
          ctx.beginPath();
          ctx.arc(cx, cy, ringRadius * (t > 4950 && t < 6200 ? Math.max(0.12, 1 - (t - 4950) / 1350) : 1), 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Animate 6 Infinity Stones flying in, orbiting, then converging at 6.2s
        if (t < 6400) {
          const spinAccel =
            t < 4950
              ? t * 0.00055
              : 4950 * 0.00055 + Math.pow((t - 4950) / 420, 2.2) * 0.7;

          INFINITY_STONES.forEach((stone, idx) => {
            if (t < stone.enterMs) return;
            const entryP = Math.min(1, (t - stone.enterMs) / 480);
            const eased = 1 - Math.pow(1 - entryP, 3);
            const baseAngle = spinAccel + (idx * Math.PI * 2) / 6;

            let dist = ringRadius * (2.6 - eased * 1.6);
            if (t >= 4950) {
              const collapseP = Math.min(1, (t - 4950) / 1250);
              dist = ringRadius * Math.pow(1 - collapseP, 1.8);
            }

            const sx = cx + Math.cos(baseAngle) * dist;
            const sy = cy + Math.sin(baseAngle) * dist;
            const orbSize = (t >= 4950 ? 36 : 30) * (0.6 + eased * 0.5);

            // Luminous outer halo
            const grad = ctx.createRadialGradient(sx, sy, 2, sx, sy, orbSize * 1.9);
            grad.addColorStop(0, '#ffffff');
            grad.addColorStop(0.22, stone.color);
            grad.addColorStop(0.55, stone.glow.replace('0.9', '0.32'));
            grad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(sx, sy, orbSize * 1.9, 0, Math.PI * 2);
            ctx.fill();

            // Crisp stone core
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(sx, sy, orbSize * 0.24, 0, Math.PI * 2);
            ctx.fill();
          });
        }

        // Bright golden flash at title convergence (6.2s) and opening bell dissolve (9.65s)
        if (t >= 6150 && t <= 6950) {
          const p = (t - 6150) / 800;
          const flashAlpha = p < 0.15 ? p / 0.15 : Math.max(0, 1 - (p - 0.15) / 0.85);
          ctx.fillStyle = `rgba(255, 240, 195, ${flashAlpha * 0.65})`;
          ctx.fillRect(0, 0, w, h);
        }

        if (t >= 9650 && t <= 10450) {
          const p = (t - 9650) / 800;
          const flashAlpha = p < 0.12 ? p / 0.12 : Math.max(0, 1 - (p - 0.12) / 0.88);
          ctx.fillStyle = `rgba(245, 158, 11, ${flashAlpha * 0.3})`;
          ctx.fillRect(0, 0, w, h);
        }
      }

      if (mode === 'playing' && t >= TOTAL_DURATION_MS) {
        onComplete();
        return;
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      if (mode === 'playing') {
        audioRef.current?.stop();
      }
    };
  }, [mode, muted, onComplete]);

  // Pre-Show Projector Gate (Cleanly unlocks Web Audio so Chrome plays full sound!)
  if (mode === 'gate') {
    return (
      <div className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-navy-950 text-center">
        <canvas ref={canvasRef} className="absolute inset-0" />

        <div className="relative z-10 flex max-w-2xl flex-col items-center px-6">
          <span className="rounded-full border border-amber-500/45 bg-amber-500/10 px-4 py-1 text-xs font-bold uppercase tracking-[0.28em] text-amber-300 backdrop-blur-sm">
            {eventSubtitle} • Infinity Edition
          </span>
          <h1 className="mt-5 text-5xl sm:text-6xl font-extrabold tracking-tight text-white drop-shadow-[0_0_30px_rgba(245,158,11,0.3)]">
            {brandTitle}
          </h1>
          <p className="mt-2 text-lg sm:text-xl font-semibold tracking-[0.18em] uppercase text-slate-300">
            {exchangeTitle}
          </p>
          <p className="mt-4 max-w-md text-xs sm:text-sm text-slate-400">
            Click below to launch the opening cinematic intro with sound effects before entering the live market dashboard.
          </p>

          <button
            type="button"
            onClick={async () => {
              await unlockAudio();
              onStartFromGate();
            }}
            className="mt-8 inline-flex items-center gap-3 rounded-xl border border-amber-400/70 bg-gradient-to-r from-amber-500 to-orange-500 px-8 py-4 text-base font-extrabold uppercase tracking-wider text-navy-950 shadow-[0_0_40px_rgba(245,158,11,0.45)] hover:brightness-110 transition-all"
          >
            <Play className="h-5 w-5 fill-current" />
            Launch Opening Intro
          </button>

          <button
            type="button"
            onClick={async () => {
              await unlockAudio();
              onSkip();
            }}
            className="mt-4 text-xs font-medium text-slate-400 hover:text-amber-300 transition-colors"
          >
            Skip directly to live dashboard →
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleMute}
          className="absolute right-5 top-5 z-20 inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-navy-900/70 px-3 py-1.5 text-xs font-semibold text-slate-200 backdrop-blur-sm hover:border-amber-500/50"
        >
          {muted ? <VolumeX className="h-4 w-4 text-red-400" /> : <Volume2 className="h-4 w-4 text-amber-400" />}
          {muted ? 'Muted' : 'Sound On'}
        </button>
      </div>
    );
  }

  // Playing Cinematic Sequence Overlays
  const showPhase1 = elapsedMs < 1900;
  const showPhase2 = elapsedMs >= 1900 && elapsedMs < 6000;
  const showTitle = elapsedMs >= 6200 && elapsedMs < 10900;
  const showStocks = elapsedMs >= 7650 && elapsedMs < 10900;
  const fadeOut = elapsedMs >= 10300;
  const activeStoneCount = INFINITY_STONES.filter((s) => elapsedMs >= s.enterMs).length;

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-navy-950 transition-opacity duration-700 ${
        fadeOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <canvas ref={canvasRef} className="absolute inset-0" />

      {/* Center Story Text */}
      <div className="relative z-10 flex w-full max-w-5xl flex-col items-center px-6 text-center">
        {showPhase1 && (
          <p className="animate-pulse text-sm sm:text-lg font-semibold uppercase tracking-[0.45em] text-amber-300/90">
            The Market Awaits
          </p>
        )}

        {showPhase2 && (
          <div className="flex flex-col items-center gap-3">
            <p className="text-xs sm:text-sm font-bold uppercase tracking-[0.38em] text-amber-300">
              Six Forces • Five Giants • One Arena
            </p>
            <div className="flex items-center gap-2">
              {INFINITY_STONES.map((stone, idx) => {
                const lit = idx < activeStoneCount;
                return (
                  <span
                    key={stone.name}
                    className="h-2.5 w-2.5 rounded-full transition-all duration-300"
                    style={{
                      backgroundColor: lit ? stone.color : '#1e293b',
                      boxShadow: lit ? `0 0 14px ${stone.glow}` : 'none',
                      transform: lit ? 'scale(1.2)' : 'scale(0.85)',
                    }}
                  />
                );
              })}
            </div>
          </div>
        )}

        {showTitle && (
          <div className="news-slide-in flex flex-col items-center">
            <span className="rounded-full border border-amber-400/55 bg-amber-500/15 px-4 py-1 text-xs sm:text-sm font-bold uppercase tracking-[0.3em] text-amber-300">
              {eventSubtitle} • Infinity Edition
            </span>
            <h1 className="mt-4 text-6xl sm:text-8xl font-black tracking-tight text-white drop-shadow-[0_0_50px_rgba(245,158,11,0.5)]">
              {brandTitle}
            </h1>
            <p className="mt-2 text-xl sm:text-3xl font-bold uppercase tracking-[0.26em] text-amber-200">
              {exchangeTitle}
            </p>
          </div>
        )}

        {/* Five Listed Companies Roll Call */}
        {showStocks && (
          <div className="mt-10 grid w-full max-w-4xl grid-cols-2 gap-3 sm:grid-cols-5">
            {stocks.map((s, idx) => {
              const appearAt = 7700 + idx * 300;
              const visible = elapsedMs >= appearAt;
              return (
                <div
                  key={s.symbol}
                  className={`flex flex-col items-center rounded-xl border bg-navy-900/90 p-3 backdrop-blur-sm transition-all duration-300 ${
                    visible ? 'opacity-100 translate-y-0 scale-100' : 'opacity-0 translate-y-4 scale-95'
                  }`}
                  style={{
                    borderColor: visible ? s.color : '#1e293b',
                    boxShadow: visible ? `0 0 22px ${s.color}33` : 'none',
                  }}
                >
                  <StockLogo symbol={s.symbol} size={36} />
                  <span className="mt-2 text-xs font-extrabold tracking-wider text-white">
                    {s.symbol}
                  </span>
                  <span className="text-[10px] text-slate-400 truncate max-w-full">
                    {s.shortName}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Top/Bottom Utility Controls */}
      <div className="absolute right-5 top-5 z-20 flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            onToggleMute();
            if (!muted) audioRef.current?.stop();
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-navy-900/70 px-3 py-1.5 text-xs font-semibold text-slate-200 backdrop-blur-sm hover:border-amber-500/50"
        >
          {muted ? <VolumeX className="h-4 w-4 text-red-400" /> : <Volume2 className="h-4 w-4 text-amber-400" />}
          {muted ? 'Muted' : 'Audio On'}
        </button>
      </div>

      <button
        type="button"
        onClick={() => {
          audioRef.current?.stop();
          onSkip();
        }}
        className="absolute bottom-6 right-6 z-20 inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-navy-900/75 px-3.5 py-2 text-xs font-semibold text-slate-300 backdrop-blur-sm hover:border-amber-500/50 hover:text-white transition-colors"
      >
        <FastForward className="h-3.5 w-3.5" />
        Skip Intro
      </button>

      {/* Subtle Bottom Progress */}
      <div className="absolute inset-x-0 bottom-0 z-20 h-1 bg-slate-900">
        <div
          className="h-full bg-gradient-to-r from-blue-500 via-amber-400 to-purple-500"
          style={{ width: `${Math.min(100, (elapsedMs / TOTAL_DURATION_MS) * 100)}%` }}
        />
      </div>
    </div>
  );
};
