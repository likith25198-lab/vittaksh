import React, { useEffect, useRef } from 'react';
import { INFINITY_BACKGROUNDS, INFINITY_STONES, type InfinityPhase } from '../../lib/infinityTypes';
import { FacetedStone } from './FacetedStone';
import { StoneRevealOverlay } from './StoneRevealOverlay';
import { formatTimer } from '../../lib/format';

interface InfinityStandbyIntroProps {
  phase: Extract<InfinityPhase, 'standby' | 'intro'>;
  remainingSec: number;
  totalDurationSec: number;
  paused: boolean;
  lowMotion?: boolean;
  trackReady: boolean;
  trackName: string | null;
  shortTrackWarning: boolean;
  audioEnabled: boolean;
  onEnableAudio: () => void;
  onOpenAudioSetup: () => void;
}

/**
 * Quiet deep-space pre-show standby screen & exact 3-minute (180s) intro countdown.
 * - At <= 30s remaining: orbit tightens smoothly
 * - At <= 10s remaining: remaining seconds enlarge dramatically
 * - At <= 7s remaining: Power Stone reveal overlays inside the final 7s (no extra time added!)
 */
export const InfinityStandbyIntro: React.FC<InfinityStandbyIntroProps> = ({
  phase,
  remainingSec,
  totalDurationSec,
  paused,
  lowMotion = false,
  trackReady,
  trackName,
  shortTrackWarning,
  audioEnabled,
  onEnableAudio,
  onOpenAudioSetup,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isIntro = phase === 'intro';
  const showPowerReveal = isIntro && remainingSec <= 7 && remainingSec > 0;
  const tightOrbit = isIntro && remainingSec <= 30;
  const bigSeconds = isIntro && remainingSec <= 10;

  const progress =
    totalDurationSec > 0 ? Math.max(0, Math.min(1, 1 - remainingSec / totalDurationSec)) : 0;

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
    window.addEventListener('resize', resize);

    const stars = Array.from({ length: 130 }, (_, i) => ({
      x: ((i * 73) % 1000) / 1000,
      y: ((i * 197) % 1000) / 1000,
      r: 0.6 + (i % 4) * 0.4,
      twinkle: i * 0.7,
    }));

    let rafId = 0;
    const startWall = performance.now();
    const render = (now: number) => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const t = (now - startWall) / 1000;

      ctx.clearRect(0, 0, w, h);

      for (const s of stars) {
        const a = 0.22 + 0.42 * (0.5 + 0.5 * Math.sin(t * 0.9 + s.twinkle));
        ctx.fillStyle = s.r > 1.4 ? `rgba(251, 191, 36, ${a * 0.65})` : `rgba(226, 232, 240, ${a * 0.7})`;
        ctx.beginPath();
        ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      rafId = requestAnimationFrame(render);
    };
    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [lowMotion]);

  const orbitRadius = tightOrbit ? 168 : 228;
  const ringCircumference = 2 * Math.PI * 116;
  const dashOffset = ringCircumference * (1 - (isIntro ? progress : 0));

  return (
    <div className="fixed inset-0 z-40 flex flex-col items-center justify-center overflow-hidden bg-[#040711] text-white">
      {/* Intro Empty Gauntlet Background (crossfades to Power Stone during final 7s!) */}
      <img
        src={INFINITY_BACKGROUNDS.intro}
        alt=""
        aria-hidden="true"
        className={`absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-1000 pointer-events-none ${
          showPowerReveal ? 'opacity-0' : 'opacity-100'
        }`}
      />
      <img
        src={INFINITY_BACKGROUNDS.power}
        alt=""
        aria-hidden="true"
        className={`absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-1000 pointer-events-none ${
          showPowerReveal ? 'opacity-100' : 'opacity-0'
        }`}
      />
      {/* Balanced dark radial vignette keeps edges vivid & center timer crystal clear */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at center, rgba(4,7,17,0.48) 0%, rgba(4,7,17,0.34) 55%, rgba(2,4,10,0.68) 100%)',
        }}
      />
      {!lowMotion && <canvas ref={canvasRef} className="absolute inset-0 pointer-events-none" />}

      {/* Fine Metallic Gold Outer Rings & Orbiting Dim/Lit Stones */}
      <div className="relative flex flex-col items-center justify-center">
        <div
          className="relative flex items-center justify-center transition-all duration-1000"
          style={{ width: 520, height: 520, maxWidth: '90vw', maxHeight: '66vh' }}
        >
          {/* Decorative Metallic Gold Hairline Rings */}
          <div
            className="absolute rounded-full border border-amber-500/20 transition-all duration-1000"
            style={{ width: orbitRadius * 2 + 28, height: orbitRadius * 2 + 28 }}
          />
          <div
            className="absolute rounded-full border border-amber-400/30 transition-all duration-1000"
            style={{ width: orbitRadius * 2, height: orbitRadius * 2 }}
          />

          {/* Orbiting Six Faceted Stones */}
          <div
            className={`absolute inset-0 flex items-center justify-center ${
              lowMotion || paused ? '' : tightOrbit ? 'animate-[spin_16s_linear_infinite]' : 'animate-[spin_46s_linear_infinite]'
            }`}
          >
            {INFINITY_STONES.map((stone, idx) => {
              const angle = (idx / 6) * Math.PI * 2 - Math.PI / 2;
              const x = Math.cos(angle) * orbitRadius;
              const y = Math.sin(angle) * orbitRadius;
              const highlightPower = showPowerReveal && stone.id === 'power';
              return (
                <div
                  key={stone.id}
                  className="absolute transition-all duration-1000"
                  style={{
                    transform: `translate(${x}px, ${y}px)`,
                  }}
                >
                  <FacetedStone
                    stoneId={stone.id}
                    size={highlightPower ? 58 : 34}
                    lit={highlightPower || (isIntro && remainingSec <= 30)}
                    pulsing={highlightPower && !lowMotion}
                  />
                </div>
              );
            })}
          </div>

          {/* Center Circular Timer */}
          <div className="relative z-10 flex h-[260px] w-[260px] flex-col items-center justify-center rounded-full bg-navy-950/75 border border-amber-500/35">
            <svg viewBox="0 0 260 260" className="absolute inset-0 -rotate-90">
              <circle
                cx="130"
                cy="130"
                r="116"
                fill="none"
                stroke="#1e293b"
                strokeWidth="4"
              />
              <circle
                cx="130"
                cy="130"
                r="116"
                fill="none"
                stroke={showPowerReveal ? '#a855f7' : tightOrbit ? '#f59e0b' : '#d4af37'}
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={dashOffset}
                className="transition-all duration-250"
              />
            </svg>

            <span className="text-[11px] font-bold uppercase tracking-[0.28em] text-amber-300/90">
              {paused ? 'Intro Held' : isIntro ? 'Market Opens In' : 'Standby'}
            </span>
            <span
              className={`mt-1 font-mono font-black tabular-nums leading-none transition-all duration-300 ${
                bigSeconds
                  ? 'text-7xl text-amber-200 drop-shadow-[0_0_24px_rgba(245,158,11,0.5)]'
                  : 'text-5xl text-white'
              }`}
            >
              {bigSeconds ? Math.ceil(remainingSec) : formatTimer(remainingSec)}
            </span>
          </div>
        </div>

        {/* Event Title */}
        <div className="mt-2 text-center">
          <p className="text-xs sm:text-sm font-bold uppercase tracking-[0.42em] text-amber-400/90">
            VITTAKSH 2026
          </p>
          <h1 className="mt-1.5 text-3xl sm:text-5xl font-black uppercase tracking-[0.14em] text-white">
            The Infinity Exchange
          </h1>
          <p className="mt-2 text-[11px] sm:text-xs uppercase tracking-[0.24em] text-slate-400">
            Virtual Stock Market Simulation • Five Listed Companies
          </p>
        </div>
      </div>

      {/* Power Stone Reveal layered INSIDE final 7s (no extra seconds added!) */}
      {showPowerReveal && (
        <StoneRevealOverlay
          stoneId="power"
          round={1}
          remainingSec={remainingSec}
          durationSec={7}
          lowMotion={lowMotion}
          embedCountdownSec={remainingSec}
          hideBackdrop
        />
      )}

      {/* One-time Enable Venue Sound button (disappears completely once clicked!) */}
      {!audioEnabled && (
        <div className="absolute bottom-5 inset-x-0 z-20 flex items-center justify-center px-4">
          <button
            type="button"
            onClick={onEnableAudio}
            className="rounded-lg border border-amber-400/60 bg-amber-500/20 px-4 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/30 transition-colors"
          >
            Enable Venue Sound
          </button>
        </div>
      )}
    </div>
  );
};
