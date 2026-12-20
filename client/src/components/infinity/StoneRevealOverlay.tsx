import React, { useEffect, useRef } from 'react';
import { INFINITY_BACKGROUNDS, INFINITY_STONES, STONE_BY_ID, type InfinityStoneId } from '../../lib/infinityTypes';
import { FacetedStone } from './FacetedStone';

interface StoneRevealOverlayProps {
  stoneId: InfinityStoneId;
  round: number;
  remainingSec: number;
  durationSec: number;
  lowMotion?: boolean;
  embedCountdownSec?: number | null;
  hideBackdrop?: boolean;
}

/**
 * Reusable 7-second stone reveal with 6 visibly distinct signature Canvas visuals.
 * Clear even when muted; respects low-motion mode with calm fades and still frames.
 */
export const StoneRevealOverlay: React.FC<StoneRevealOverlayProps> = ({
  stoneId,
  round,
  remainingSec,
  durationSec,
  lowMotion = false,
  embedCountdownSec = null,
  hideBackdrop = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const meta = STONE_BY_ID[stoneId];
  const progress = Math.max(0, Math.min(1, 1 - remainingSec / Math.max(0.1, durationSec)));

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

    // Precompute deterministic stars/shards/embers
    const stars = Array.from({ length: 120 }, (_, i) => ({
      angle: ((i * 137.5) * Math.PI) / 180,
      dist: ((i * 37) % 100) / 100,
      size: 0.9 + (i % 4) * 0.45,
      seed: (i * 0.618) % 1,
    }));

    const shards = Array.from({ length: 28 }, (_, i) => ({
      angle: (i / 28) * Math.PI * 2,
      r: 80 + (i % 5) * 70,
      spin: (i % 2 === 0 ? 1 : -1) * (0.6 + (i % 3) * 0.35),
      size: 24 + (i % 4) * 18,
    }));

    let rafId = 0;
    const startWall = performance.now();

    const draw = (now: number) => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const cx = w / 2;
      const cy = h / 2;
      const minDim = Math.min(w, h);
      const t = (now - startWall) / 1000;

      ctx.clearRect(0, 0, w, h);

      if (!hideBackdrop) {
        const tint = ctx.createRadialGradient(cx, cy, minDim * 0.08, cx, cy, Math.max(w, h) * 0.7);
        tint.addColorStop(0, `${meta.accentHex}22`);
        tint.addColorStop(1, 'rgba(2, 4, 10, 0.25)');
        ctx.fillStyle = tint;
        ctx.fillRect(0, 0, w, h);
      }

      if (stoneId === 'power') {
        // Violet core sending wide concentric ripples through the stars
        stars.forEach((s) => {
          const sx = cx + Math.cos(s.angle) * s.dist * Math.max(w, h) * 0.55;
          const sy = cy + Math.sin(s.angle) * s.dist * Math.max(w, h) * 0.55;
          ctx.fillStyle = 'rgba(226, 232, 240, 0.55)';
          ctx.beginPath();
          ctx.arc(sx, sy, s.size, 0, Math.PI * 2);
          ctx.fill();
        });
        for (let r = 0; r < 4; r += 1) {
          const rp = ((t * 0.42 + r * 0.25) % 1);
          const rad = rp * minDim * 0.72;
          ctx.strokeStyle = `rgba(168, 85, 247, ${(1 - rp) * 0.75})`;
          ctx.lineWidth = Math.max(1.2, (1 - rp) * 5);
          ctx.beginPath();
          ctx.arc(cx, cy, rad, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (stoneId === 'space') {
        // Blue portal opens as stars stretch radially toward center
        const portalR = minDim * (0.12 + 0.14 * Math.min(1, t / 2.2));
        stars.forEach((s) => {
          const pull = ((s.dist - t * 0.16) % 1 + 1) % 1;
          const d0 = portalR * 0.4 + pull * Math.max(w, h) * 0.58;
          const d1 = d0 + 18 + (1 - pull) * 52;
          ctx.strokeStyle = `rgba(96, 165, 250, ${0.25 + (1 - pull) * 0.6})`;
          ctx.lineWidth = s.size;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(s.angle) * d0, cy + Math.sin(s.angle) * d0);
          ctx.lineTo(cx + Math.cos(s.angle) * d1, cy + Math.sin(s.angle) * d1);
          ctx.stroke();
        });
        ctx.strokeStyle = 'rgba(59, 130, 246, 0.85)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, cy, portalR, 0, Math.PI * 2);
        ctx.stroke();
      } else if (stoneId === 'reality') {
        // Mirrored starfield breaking into glass-like crimson fragments and reforming
        const fracture = Math.sin(Math.min(1, t / 5.5) * Math.PI);
        shards.forEach((sh) => {
          const dist = sh.r + fracture * 95;
          const px = cx + Math.cos(sh.angle) * dist;
          const py = cy + Math.sin(sh.angle) * dist;
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(sh.angle + t * sh.spin * fracture);
          ctx.strokeStyle = `rgba(239, 68, 68, ${0.35 + fracture * 0.5})`;
          ctx.fillStyle = `rgba(239, 68, 68, ${0.08 + fracture * 0.14})`;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(0, -sh.size * 0.6);
          ctx.lineTo(sh.size * 0.55, sh.size * 0.35);
          ctx.lineTo(-sh.size * 0.5, sh.size * 0.4);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        });
      } else if (stoneId === 'soul') {
        // Glowing amber embers swirling inward into the orange jewel
        stars.forEach((s) => {
          const swirl = ((1 - (t * 0.28 + s.seed)) % 1 + 1) % 1;
          const rad = swirl * minDim * 0.56;
          const a = s.angle + (1 - swirl) * 2.8;
          const ex = cx + Math.cos(a) * rad;
          const ey = cy + Math.sin(a) * rad;
          const g = ctx.createRadialGradient(ex, ey, 0, ex, ey, s.size * 5);
          g.addColorStop(0, 'rgba(255, 237, 213, 0.9)');
          g.addColorStop(0.4, 'rgba(249, 115, 22, 0.65)');
          g.addColorStop(1, 'rgba(249, 115, 22, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(ex, ey, s.size * 5, 0, Math.PI * 2);
          ctx.fill();
        });
      } else if (stoneId === 'time') {
        // Concentric engraved emerald rings reversing, aligning, and locking
        const lockProgress = Math.min(1, t / 4.2);
        [0.19, 0.28, 0.38].forEach((scale, idx) => {
          const rad = minDim * scale;
          const speed = (1 - lockProgress) * (idx % 2 === 0 ? -1.4 : 1.1);
          const angle = t * speed;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(angle);
          ctx.strokeStyle = `rgba(34, 197, 94, ${0.45 + lockProgress * 0.45})`;
          ctx.lineWidth = idx === 1 ? 2.4 : 1.5;
          ctx.setLineDash([12, 8]);
          ctx.beginPath();
          ctx.arc(0, 0, rad, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          for (let tick = 0; tick < 12; tick += 1) {
            const ta = (tick / 12) * Math.PI * 2;
            ctx.beginPath();
            ctx.moveTo(Math.cos(ta) * (rad - 7), Math.sin(ta) * (rad - 7));
            ctx.lineTo(Math.cos(ta) * (rad + 7), Math.sin(ta) * (rad + 7));
            ctx.stroke();
          }
          ctx.restore();
        });
      } else if (stoneId === 'mind') {
        // Fine golden rays connecting all six stones across the screen
        const pts = INFINITY_STONES.map((st, idx) => {
          const a = (idx / 6) * Math.PI * 2 - Math.PI / 2;
          return {
            color: st.accentHex,
            x: cx + Math.cos(a) * minDim * 0.34,
            y: cy + Math.sin(a) * minDim * 0.34,
          };
        });
        const rayAlpha = Math.min(0.85, 0.2 + t * 0.16);
        for (let i = 0; i < pts.length; i += 1) {
          for (let j = i + 1; j < pts.length; j += 1) {
            ctx.strokeStyle = `rgba(234, 179, 8, ${rayAlpha * 0.35})`;
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(pts[i].x, pts[i].y);
            ctx.lineTo(pts[j].x, pts[j].y);
            ctx.stroke();
          }
          ctx.strokeStyle = `rgba(250, 204, 21, ${rayAlpha * 0.7})`;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(pts[i].x, pts[i].y);
          ctx.stroke();

          const g = ctx.createRadialGradient(pts[i].x, pts[i].y, 2, pts[i].x, pts[i].y, 22);
          g.addColorStop(0, '#ffffff');
          g.addColorStop(0.3, pts[i].color);
          g.addColorStop(1, 'transparent');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(pts[i].x, pts[i].y, 22, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [stoneId, meta.accentHex, lowMotion, hideBackdrop]);

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden ${
        hideBackdrop ? 'bg-transparent pointer-events-none' : 'bg-[#040711]'
      }`}
    >
      {/* Stone-Specific World Background Image */}
      {!hideBackdrop && (
        <>
          <img
            src={INFINITY_BACKGROUNDS[stoneId]}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 h-full w-full object-cover object-center pointer-events-none"
          />
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'radial-gradient(circle at center, rgba(4,7,17,0.52) 0%, rgba(4,7,17,0.28) 55%, rgba(2,4,10,0.62) 100%)',
            }}
          />
        </>
      )}
      {!lowMotion && <canvas ref={canvasRef} className="absolute inset-0 pointer-events-none" />}

      <div className="relative z-10 flex flex-col items-center text-center px-6">
        <span
          className="rounded-full border px-4 py-1 text-xs sm:text-sm font-bold uppercase tracking-[0.32em]"
          style={{
            borderColor: `${meta.accentHex}80`,
            color: meta.accentHex,
            backgroundColor: `${meta.accentHex}18`,
          }}
        >
          Round {round} / 6
        </span>

        <div className="mt-7 transition-transform duration-700" style={{ transform: `scale(${0.92 + progress * 0.2})` }}>
          <FacetedStone stoneId={stoneId} size={132} lit pulsing={!lowMotion} />
        </div>

        <h2
          className="mt-7 text-5xl sm:text-7xl font-black uppercase tracking-[0.18em] text-white"
          style={{ textShadow: `0 0 38px ${meta.accentHex}66` }}
        >
          {meta.name} Stone
        </h2>

        <p className="mt-2.5 text-sm sm:text-base font-medium uppercase tracking-[0.26em] text-slate-300">
          {meta.signatureLabel}
        </p>

        {embedCountdownSec !== null && (
          <div className="mt-7 rounded-2xl border border-amber-400/50 bg-navy-950/85 px-7 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-amber-300">
              Market Opens In
            </p>
            <p className="font-mono text-5xl font-black text-white tabular-nums leading-tight">
              {String(Math.max(0, Math.ceil(embedCountdownSec))).padStart(2, '0')}
            </p>
          </div>
        )}
      </div>

      {/* Subtle gold progress rail */}
      {!hideBackdrop && (
        <div className="absolute inset-x-0 bottom-0 h-1 bg-slate-900">
          <div
            className="h-full transition-all duration-150"
            style={{ width: `${progress * 100}%`, backgroundColor: meta.accentHex }}
          />
        </div>
      )}
    </div>
  );
};
