import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { Eye, EyeOff, Maximize2 } from 'lucide-react';
import type { PricePoint, PublicStockState, StockSymbol } from '../types';
import { formatClockTime, formatElapsed, formatINR } from '../lib/format';

interface CombinedPriceChartProps {
  stocks: PublicStockState[];
  history: PricePoint[];
  compact?: boolean;
  height?: number | string;
}

type RangeKey = '2m' | '5m' | '15m' | 'all';

export const CombinedPriceChart: React.FC<CombinedPriceChartProps> = React.memo(({
  stocks,
  history,
  compact = false,
  height = '100%',
}) => {
  const [hidden, setHidden] = useState<Set<StockSymbol>>(new Set());
  const [highlighted, setHighlighted] = useState<StockSymbol | null>(null);
  const [range, setRange] = useState<RangeKey>('all');

  const toggleHidden = (symbol: StockSymbol) => {
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(symbol)) next.delete(symbol);
      else if (next.size < stocks.length - 1) next.add(symbol);
      return next;
    });
  };

  const chartData = useMemo(() => {
    if (!history.length) return [];
    const maxElapsed = history[history.length - 1].elapsedSec;
    const cutoff =
      range === '2m'
        ? maxElapsed - 120
        : range === '5m'
          ? maxElapsed - 300
          : range === '15m'
            ? maxElapsed - 900
            : -1;

    const filtered = cutoff >= 0 ? history.filter((p) => p.elapsedSec >= cutoff) : history;
    // Safeguard rendering performance on very long sessions by preserving endpoints & downsampling only if > 800 pts
    const source = filtered.length > 0 ? filtered : history;
    const stride = source.length > 800 ? Math.ceil(source.length / 800) : 1;

    return source
      .filter((_, idx) => idx % stride === 0 || idx === source.length - 1)
      .map((p) => ({
        elapsedSec: p.elapsedSec,
        timeLabel: formatElapsed(p.elapsedSec),
        clock: formatClockTime(p.timestamp),
        reason: p.reason,
        GOOGLE: p.prices.GOOGLE,
        FEDERALBNK: p.prices.FEDERALBNK,
        NVDA: p.prices.NVDA,
        NTPC: p.prices.NTPC,
        TATAMOTORS: p.prices.TATAMOTORS,
      }));
  }, [history, range]);

  const yDomain = useMemo<[number, number]>(() => {
    const visibleSymbols = stocks
      .filter((s) => !hidden.has(s.symbol))
      .map((s) => s.symbol);

    let min = Infinity;
    let max = -Infinity;

    for (const row of chartData) {
      for (const sym of visibleSymbols) {
        const v = row[sym];
        if (Number.isFinite(v)) {
          if (v < min) min = v;
          if (v > max) max = v;
        }
      }
    }

    if (!Number.isFinite(min) || !Number.isFinite(max)) {
      return [1450, 2050];
    }
    const span = max - min;
    const pad = Math.max(span * 0.1, 20);
    return [Math.max(0, Math.floor((min - pad) / 5) * 5), Math.ceil((max + pad) / 5) * 5];
  }, [chartData, hidden, stocks]);

  return (
    <div className="flex h-full flex-col rounded-xl border border-slate-800/90 bg-navy-900/95 p-3 sm:p-4">
      {/* Top toolbar */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <h2 className={`${compact ? 'text-sm' : 'text-base'} font-semibold tracking-tight text-white`}>
            Combined Live Market Trajectory
          </h2>
          <span className="rounded-md border border-slate-700/80 bg-slate-800/70 px-2 py-0.5 text-[11px] font-medium text-slate-300 tabular-nums">
            {chartData.length} ticks
          </span>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-navy-950/90 p-0.5">
          {([
            ['2m', '2M'],
            ['5m', '5M'],
            ['15m', '15M'],
            ['all', 'Full Session'],
          ] as Array<[RangeKey, string]>).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setRange(key)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                range === key
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Interactive Legend */}
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        {stocks.map((s) => {
          const isHidden = hidden.has(s.symbol);
          const isHighlighted = highlighted === s.symbol;
          return (
            <div
              key={s.symbol}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs transition-all select-none ${
                isHidden
                  ? 'border-slate-800 bg-navy-950/60 text-slate-500 opacity-60'
                  : isHighlighted
                    ? 'border-slate-500 bg-slate-800 text-white'
                    : 'border-slate-800/90 bg-navy-850/90 text-slate-200 hover:border-slate-600'
              }`}
            >
              <button
                type="button"
                onClick={() => setHighlighted(isHighlighted ? null : s.symbol)}
                className="flex items-center gap-1.5"
                title={isHighlighted ? 'Clear highlight' : `Highlight ${s.symbol}`}
              >
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: s.color }}
                />
                <span className="font-semibold tracking-wide">{s.symbol}</span>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {formatINR(s.currentPrice)}
                </span>
              </button>
              <button
                type="button"
                onClick={() => toggleHidden(s.symbol)}
                className="ml-0.5 text-slate-500 hover:text-slate-200"
                title={isHidden ? `Show ${s.symbol}` : `Hide ${s.symbol}`}
              >
                {isHidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
              </button>
            </div>
          );
        })}
        {(highlighted || hidden.size > 0) && (
          <button
            type="button"
            onClick={() => {
              setHighlighted(null);
              setHidden(new Set());
            }}
            className="ml-1 inline-flex items-center gap-1 rounded-md border border-slate-700 px-2 py-1 text-[11px] font-medium text-amber-300 hover:bg-slate-800"
          >
            <Maximize2 className="h-3 w-3" />
            Reset view
          </button>
        )}
      </div>

      {/* Chart canvas */}
      <div className="min-h-[240px] flex-1 w-full">
        {chartData.length === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-slate-500">
            Waiting for initial market prices...
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={height}>
            <LineChart data={chartData} margin={{ top: 8, right: 16, left: 6, bottom: 4 }}>
              <CartesianGrid stroke="#1e293b" strokeDasharray="3 4" vertical={false} />
              <XAxis
                dataKey="timeLabel"
                stroke="#64748b"
                tick={{ fill: '#94a3b8', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                tickLine={false}
                minTickGap={32}
              />
              <YAxis
                domain={yDomain}
                stroke="#64748b"
                width={74}
                tick={{ fill: '#cbd5e1', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v: number) => `₹${v.toLocaleString('en-IN')}`}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0b1120',
                  borderColor: '#334155',
                  borderRadius: '10px',
                  boxShadow: '0 12px 32px rgba(0,0,0,0.55)',
                  padding: '10px 12px',
                }}
                labelStyle={{
                  color: '#f59e0b',
                  fontFamily: 'JetBrains Mono, monospace',
                  fontSize: '12px',
                  fontWeight: 600,
                  marginBottom: '6px',
                }}
                labelFormatter={(label, payload) => {
                  const clock = payload?.[0]?.payload?.clock;
                  return clock ? `Elapsed ${label}  •  ${clock}` : `Elapsed ${label}`;
                }}
                formatter={(value: number, name: string) => [
                  formatINR(value),
                  name,
                ]}
                itemStyle={{
                  fontSize: '12px',
                  fontFamily: 'JetBrains Mono, monospace',
                  padding: '1px 0',
                }}
              />
              {stocks.map((s) => {
                if (hidden.has(s.symbol)) return null;
                const dimmed = highlighted !== null && highlighted !== s.symbol;
                const focused = highlighted === s.symbol;
                return (
                  <Line
                    key={s.symbol}
                    type="linear"
                    dataKey={s.symbol}
                    name={s.symbol}
                    stroke={s.color}
                    strokeWidth={focused ? 3.2 : dimmed ? 1.2 : 2.3}
                    strokeOpacity={dimmed ? 0.25 : 1}
                    dot={chartData.length <= 2 ? { r: 3.5, fill: s.color } : false}
                    activeDot={{ r: 5, fill: s.color, stroke: '#0b1120', strokeWidth: 2 }}
                    isAnimationActive={false}
                  />
                );
              })}
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
});
