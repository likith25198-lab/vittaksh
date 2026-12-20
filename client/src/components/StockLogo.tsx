import React from 'react';
import type { StockSymbol } from '../types';

interface StockLogoProps {
  symbol: StockSymbol;
  size?: number;
  className?: string;
}

export const StockLogo: React.FC<StockLogoProps> = ({ symbol, size = 34, className = '' }) => {
  switch (symbol) {
    case 'GOOGLE':
      return (
        <div
          className={`flex items-center justify-center rounded-lg bg-slate-900 border border-blue-500/35 shrink-0 ${className}`}
          style={{ width: size, height: size }}
          aria-label="Google logo"
        >
          <svg viewBox="0 0 24 24" width={size * 0.62} height={size * 0.62}>
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
            />
          </svg>
        </div>
      );

    case 'FEDERALBNK':
      return (
        <div
          className={`flex items-center justify-center rounded-lg bg-[#0d3b66] border border-yellow-500/45 shrink-0 ${className}`}
          style={{ width: size, height: size }}
          aria-label="Federal Bank logo"
        >
          <svg viewBox="0 0 24 24" width={size * 0.68} height={size * 0.68}>
            <rect x="2" y="4" width="20" height="16" rx="2" fill="#0d3b66" />
            <path d="M5 7h14v3H9v2h8v2.8H9V18H5V7z" fill="#facc15" />
            <path d="M16 12h3v6h-3z" fill="#38bdf8" opacity="0.9" />
          </svg>
        </div>
      );

    case 'NVDA':
      return (
        <div
          className={`flex items-center justify-center rounded-lg bg-slate-900 border border-green-500/40 shrink-0 ${className}`}
          style={{ width: size, height: size }}
          aria-label="NVIDIA logo"
        >
          <svg viewBox="0 0 24 24" width={size * 0.68} height={size * 0.68}>
            <path
              fill="#76B900"
              d="M12.2 6.5c3.2 0 6.1 1.6 8 4.4l-1.9 1.6a7.3 7.3 0 0 0-6.1-3.4c-3.1 0-5.7 2.2-6.3 5.2l-2.3-.5c.8-4.2 4.4-7.3 8.6-7.3z"
            />
            <path
              fill="#22c55e"
              d="M12.2 10.2c1.8 0 3.5.9 4.5 2.5l-1.9 1.4a3.3 3.3 0 0 0-2.6-1.4c-1.4 0-2.6.9-3 2.2l-2.2-.7c.7-2.4 2.8-4 5.2-4z"
            />
            <circle cx="12.2" cy="14.9" r="2.1" fill="#86efac" />
            <path
              fill="#4ade80"
              d="M5.5 17.7c1.8 1.4 4.2 2.2 6.7 2.2 2.9 0 5.6-1.1 7.6-3l-1.7-1.8a8.4 8.4 0 0 1-5.9 2.3c-1.9 0-3.7-.6-5.1-1.6l-1.6 1.9z"
            />
          </svg>
        </div>
      );

    case 'NTPC':
      return (
        <div
          className={`flex items-center justify-center rounded-lg bg-slate-900 border border-cyan-500/40 shrink-0 ${className}`}
          style={{ width: size, height: size }}
          aria-label="NTPC logo"
        >
          <svg viewBox="0 0 24 24" width={size * 0.64} height={size * 0.64}>
            <circle cx="12" cy="12" r="9.5" fill="none" stroke="#06b6d4" strokeWidth="1.8" />
            <path
              d="M13.2 4.5L7.5 13h4.2l-1 6.5L16.5 11h-4.2l.9-6.5z"
              fill="#22d3ee"
            />
          </svg>
        </div>
      );

    case 'TATAMOTORS':
      return (
        <div
          className={`flex items-center justify-center rounded-lg bg-slate-900 border border-purple-500/40 shrink-0 ${className}`}
          style={{ width: size, height: size }}
          aria-label="Tata Motors logo"
        >
          <svg viewBox="0 0 24 24" width={size * 0.68} height={size * 0.68}>
            <ellipse
              cx="12"
              cy="12"
              rx="10"
              ry="6.8"
              fill="none"
              stroke="#a855f7"
              strokeWidth="1.9"
            />
            <path
              d="M12 10.6c-2.8 0-5.2-.6-6.9-1.5M12 10.6c2.8 0 5.2-.6 6.9-1.5M12 10.6V18.3"
              fill="none"
              stroke="#d8b4fe"
              strokeWidth="2.1"
              strokeLinecap="round"
            />
          </svg>
        </div>
      );
  }
};
