import React from 'react';
import { STONE_BY_ID, type InfinityStoneId } from '../../lib/infinityTypes';

interface FacetedStoneProps {
  stoneId: InfinityStoneId;
  size?: number;
  lit?: boolean;
  pulsing?: boolean;
  className?: string;
}

/**
 * Original SVG faceted jewel catching directional light.
 * Zero emoji gemstones, clean geometric cuts, crisp even at projector scale.
 */
export const FacetedStone: React.FC<FacetedStoneProps> = ({
  stoneId,
  size = 44,
  lit = true,
  pulsing = false,
  className = '',
}) => {
  const meta = STONE_BY_ID[stoneId];
  const color = meta?.accentHex ?? '#eab308';
  const gradId = `stone-grad-${stoneId}-${lit ? 'on' : 'off'}`;
  const specId = `stone-spec-${stoneId}`;

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 ${
        pulsing ? 'animate-pulse' : ''
      } ${className}`}
      style={{ width: size, height: size }}
      aria-label={`${meta?.name ?? stoneId} Stone`}
    >
      {lit && (
        <div
          className="absolute inset-0 rounded-full blur-md pointer-events-none"
          style={{
            background: `radial-gradient(circle, ${color}88 0%, transparent 72%)`,
            transform: 'scale(1.35)',
          }}
        />
      )}
      <svg
        viewBox="0 0 64 64"
        width={size}
        height={size}
        className="relative z-10 overflow-visible"
      >
        <defs>
          <linearGradient id={gradId} x1="15%" y1="10%" x2="85%" y2="90%">
            <stop offset="0%" stopColor={lit ? '#ffffff' : '#475569'} stopOpacity={lit ? 0.95 : 0.45} />
            <stop offset="30%" stopColor={lit ? color : '#334155'} stopOpacity={lit ? 0.95 : 0.55} />
            <stop offset="100%" stopColor={lit ? color : '#0f172a'} stopOpacity={lit ? 0.72 : 0.85} />
          </linearGradient>
          <linearGradient id={specId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity={lit ? 0.65 : 0.12} />
            <stop offset="60%" stopColor="#ffffff" stopOpacity={0} />
          </linearGradient>
        </defs>

        {/* Subtle metallic gold bezel setting */}
        <polygon
          points="32,3 54,19 54,45 32,61 10,45 10,19"
          fill="none"
          stroke={lit ? '#d4af37' : '#334155'}
          strokeWidth={lit ? '1.6' : '1.1'}
          strokeOpacity={lit ? 0.8 : 0.6}
        />

        {/* Outer pavilion facets */}
        <polygon
          points="32,7 50,21 50,43 32,57 14,43 14,21"
          fill={`url(#${gradId})`}
          stroke={lit ? '#fef3c7' : '#475569'}
          strokeOpacity={lit ? 0.45 : 0.3}
          strokeWidth="0.8"
        />

        {/* Internal light-catching facets */}
        <polygon
          points="32,7 41,23 32,20 23,23"
          fill="#ffffff"
          opacity={lit ? 0.38 : 0.08}
        />
        <polygon
          points="50,21 41,23 41,41 50,43"
          fill="#000000"
          opacity={lit ? 0.22 : 0.38}
        />
        <polygon
          points="14,21 23,23 23,41 14,43"
          fill="#ffffff"
          opacity={lit ? 0.16 : 0.05}
        />
        <polygon
          points="32,57 41,41 32,44 23,41"
          fill="#000000"
          opacity={lit ? 0.32 : 0.42}
        />

        {/* Crown table facet */}
        <polygon
          points="32,20 41,23 41,41 32,44 23,41 23,23"
          fill={lit ? color : '#1e293b'}
          stroke={lit ? '#ffffff' : '#64748b'}
          strokeOpacity={lit ? 0.55 : 0.25}
          strokeWidth="0.7"
        />

        {/* Directional specular gleam */}
        <polygon
          points="32,20 41,23 32,33 23,23"
          fill={`url(#${specId})`}
        />
      </svg>
    </div>
  );
};
