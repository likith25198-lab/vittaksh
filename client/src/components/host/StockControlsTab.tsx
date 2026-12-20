import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Play,
  Sliders,
  Snowflake,
  Target,
  XCircle,
} from 'lucide-react';
import type {
  HostState,
  HostStockConfig,
  MarketDirection,
  OperatingMode,
  StockSymbol,
  VolatilityLevel,
} from '../../types';
import {
  DIRECTION_LABELS,
  formatINR,
  formatSignedINR,
  formatSignedPct,
} from '../../lib/format';
import { StockLogo } from '../StockLogo';

type AdjustMethod = 'exact' | 'fixed' | 'percent' | 'target';

interface StockControlsTabProps {
  hostState: HostState;
  onAction: (fn: () => Promise<void>, successMsg?: string) => Promise<void>;
  api: {
    adjustStock: (
      symbol: StockSymbol,
      payload: {
        method: AdjustMethod;
        value: number;
        durationSec?: number;
        delaySec?: number;
        volatility?: VolatilityLevel;
        afterAction?: 'hold' | 'auto';
        overrideExisting?: boolean;
      }
    ) => Promise<void>;
    updateStock: (
      symbol: StockSymbol,
      patch: {
        openingPrice?: number;
        mode?: OperatingMode;
        direction?: MarketDirection;
        volatility?: VolatilityLevel;
        frozen?: boolean;
        cancelTarget?: boolean;
      }
    ) => Promise<void>;
    bulkUpdate: (patch: {
      mode?: OperatingMode;
      direction?: MarketDirection;
      volatility?: VolatilityLevel;
      frozen?: boolean;
    }) => Promise<void>;
  };
}

export const StockControlsTab: React.FC<StockControlsTabProps> = ({
  hostState,
  onAction,
  api,
}) => {
  const [selectedSymbol, setSelectedSymbol] = useState<StockSymbol>('GOOGLE');
  const [method, setMethod] = useState<AdjustMethod>('target');
  const [valueInput, setValueInput] = useState<string>('1900');
  const [durationSec, setDurationSec] = useState<number>(60);
  const [delaySec, setDelaySec] = useState<number>(0);
  const [volatility, setVolatility] = useState<VolatilityLevel>('medium');
  const [afterAction, setAfterAction] = useState<'hold' | 'auto'>('hold');
  const [openingDrafts, setOpeningDrafts] = useState<Record<string, string>>({});

  // Bulk settings
  const [bulkMode, setBulkMode] = useState<OperatingMode>('auto');
  const [bulkDirection, setBulkDirection] = useState<MarketDirection>('neutral');
  const [bulkVolatility, setBulkVolatility] = useState<VolatilityLevel>('medium');

  const stock: HostStockConfig =
    hostState.stocks.find((s) => s.symbol === selectedSymbol) ?? hostState.stocks[0];

  const handleSelectStock = (sym: StockSymbol) => {
    setSelectedSymbol(sym);
    const target = hostState.stocks.find((s) => s.symbol === sym);
    if (target) {
      if (method === 'exact' || method === 'target') {
        setValueInput(String(Math.round(target.currentPrice + 100)));
      }
      setVolatility(target.volatility);
    }
  };

  const handleSelectMethod = (next: AdjustMethod) => {
    setMethod(next);
    if (next === 'exact' || next === 'target') {
      setValueInput(String(Math.round(stock.currentPrice + 100)));
    } else if (next === 'fixed') {
      setValueInput('100');
    } else {
      setValueInput('5');
    }
  };

  const preview = useMemo(() => {
    const raw = Number(valueInput);
    const cur = stock.currentPrice;
    if (!Number.isFinite(raw)) {
      return { valid: false, cur, next: cur, diff: 0, pct: 0, duration: 0 };
    }
    let next = cur;
    if (method === 'exact' || method === 'target') next = raw;
    else if (method === 'fixed') next = cur + raw;
    else if (method === 'percent') next = cur * (1 + raw / 100);

    const clamped = Math.max(1, Math.round(next * 100) / 100);
    const diff = Math.round((clamped - cur) * 100) / 100;
    const pct = cur > 0 ? Math.round((diff / cur) * 10000) / 100 : 0;
    return {
      valid: true,
      cur,
      next: clamped,
      diff,
      pct,
      duration: method === 'target' ? Math.max(2, durationSec) : 0,
    };
  }, [stock.currentPrice, method, valueInput, durationSec]);

  const applyAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!preview.valid) return;
    await onAction(
      () =>
        api.adjustStock(stock.symbol, {
          method,
          value: Number(valueInput),
          durationSec: method === 'target' ? durationSec : 0,
          delaySec: method === 'target' ? delaySec : 0,
          volatility,
          afterAction,
          overrideExisting: true,
        }),
      method === 'target'
        ? `Target set: ${stock.symbol} → ${formatINR(preview.next)} over ${durationSec}s`
        : `${stock.symbol} adjusted to ${formatINR(preview.next)}`
    );
  };

  const canEditOpen = hostState.session.status !== 'open';

  return (
    <div className="space-y-4">
      {/* Stock Selector Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        {hostState.stocks.map((s) => {
          const active = s.symbol === selectedSymbol;
          const pct = s.openingPrice > 0 ? ((s.currentPrice - s.openingPrice) / s.openingPrice) * 100 : 0;
          return (
            <button
              key={s.symbol}
              type="button"
              onClick={() => handleSelectStock(s.symbol)}
              className={`rounded-xl border p-3 text-left transition-all ${
                active
                  ? 'border-amber-500 bg-navy-850 ring-1 ring-amber-500/40'
                  : 'border-slate-800 bg-navy-900 hover:border-slate-600'
              }`}
            >
              <div className="flex items-center gap-2">
                <StockLogo symbol={s.symbol} size={26} />
                <span className="text-xs font-bold text-white truncate">{s.symbol}</span>
                {s.frozen && <Snowflake className="h-3 w-3 text-cyan-400 ml-auto" />}
              </div>
              <div className="mt-2 font-mono text-base font-bold text-white tabular-nums">
                {formatINR(s.currentPrice)}
              </div>
              <div className="flex items-center justify-between mt-0.5 text-[11px]">
                <span className={`font-mono ${pct >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                  {formatSignedPct(pct)}
                </span>
                <span className="uppercase text-[10px] text-slate-400">{s.mode}</span>
              </div>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Price Adjustment Panel (4 Methods + Mandatory Preview) */}
        <form
          onSubmit={applyAdjustment}
          className="xl:col-span-7 rounded-xl border border-slate-800 bg-navy-900 p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-3">
              <StockLogo symbol={stock.symbol} size={36} />
              <div>
                <h2 className="text-base font-bold text-white">
                  Adjust {stock.name} ({stock.symbol})
                </h2>
                <p className="text-xs text-slate-400">
                  Current: <strong className="font-mono text-white">{formatINR(stock.currentPrice)}</strong>
                  {' • '}Open: <span className="font-mono">{formatINR(stock.openingPrice)}</span>
                </p>
              </div>
            </div>
            {stock.activeTarget && (
              <button
                type="button"
                onClick={() =>
                  onAction(
                    () => api.updateStock(stock.symbol, { cancelTarget: true }),
                    `Cancelled target for ${stock.symbol}`
                  )
                }
                className="inline-flex items-center gap-1 rounded-lg border border-red-500/40 bg-red-500/10 px-2.5 py-1 text-xs font-semibold text-red-300 hover:bg-red-500/20"
              >
                <XCircle className="h-3.5 w-3.5" />
                Cancel Target
              </button>
            )}
          </div>

          {/* 4 Adjustment Method Tabs */}
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {([
              ['exact', 'Exact Price'],
              ['fixed', 'Fixed ₹ Delta'],
              ['percent', 'Percent %'],
              ['target', 'Target Over Time'],
            ] as Array<[AdjustMethod, string]>).map(([m, label]) => (
              <button
                key={m}
                type="button"
                onClick={() => handleSelectMethod(m)}
                className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                  method === m
                    ? 'border-amber-500/70 bg-amber-500/15 text-amber-300'
                    : 'border-slate-700 bg-navy-950 text-slate-300 hover:border-slate-500'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Inputs */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                {method === 'exact'
                  ? 'New Exact Price (₹)'
                  : method === 'fixed'
                    ? 'Change Amount (+ / - ₹)'
                    : method === 'percent'
                      ? 'Percentage Change (+ / - %)'
                      : 'Target Price (₹)'}
              </label>
              <input
                type="number"
                step="0.01"
                value={valueInput}
                onChange={(e) => setValueInput(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-sm text-white focus:border-amber-500 focus:outline-none"
              />
              <div className="mt-1.5 flex flex-wrap gap-1">
                {method === 'percent' &&
                  [-10, -5, -2, 2, 5, 10].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setValueInput(String(v))}
                      className="rounded border border-slate-700 bg-navy-950 px-2 py-0.5 font-mono text-[11px] text-slate-300 hover:border-amber-500/50"
                    >
                      {v > 0 ? `+${v}%` : `${v}%`}
                    </button>
                  ))}
                {method === 'fixed' &&
                  [-100, -50, -25, 25, 50, 100].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setValueInput(String(v))}
                      className="rounded border border-slate-700 bg-navy-950 px-2 py-0.5 font-mono text-[11px] text-slate-300 hover:border-amber-500/50"
                    >
                      {v > 0 ? `+₹${v}` : `-₹${Math.abs(v)}`}
                    </button>
                  ))}
              </div>
            </div>

            {method === 'target' && (
              <>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Duration (seconds)
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={3600}
                    value={durationSec}
                    onChange={(e) => setDurationSec(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-sm text-white focus:border-amber-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Reaction Delay (seconds)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1800}
                    value={delaySec}
                    onChange={(e) => setDelaySec(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-sm text-white focus:border-amber-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Volatility Along Path
                  </label>
                  <select
                    value={volatility}
                    onChange={(e) => setVolatility(e.target.value as VolatilityLevel)}
                    className="w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                  >
                    <option value="low">Low (smooth path)</option>
                    <option value="medium">Medium (natural swings)</option>
                    <option value="high">High (sharp swings)</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    After Reaching Target
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setAfterAction('hold')}
                      className={`flex-1 rounded-lg border px-3 py-2 text-xs font-semibold ${
                        afterAction === 'hold'
                          ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                          : 'border-slate-700 bg-navy-950 text-slate-400'
                      }`}
                    >
                      Hold Exact Target Price (Manual)
                    </button>
                    <button
                      type="button"
                      onClick={() => setAfterAction('auto')}
                      className={`flex-1 rounded-lg border px-3 py-2 text-xs font-semibold ${
                        afterAction === 'auto'
                          ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                          : 'border-slate-700 bg-navy-950 text-slate-400'
                      }`}
                    >
                      Resume Auto Fluctuation
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Mandatory Adjustment Preview */}
          <div className="rounded-xl border border-slate-700/80 bg-navy-950 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-400 mb-2">
              <Target className="h-3.5 w-3.5" />
              Adjustment Preview
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 font-mono tabular-nums text-xs">
              <div>
                <span className="block font-sans text-[10px] text-slate-500 uppercase">Current</span>
                <span className="text-slate-200 font-semibold">{formatINR(preview.cur)}</span>
              </div>
              <div>
                <span className="block font-sans text-[10px] text-slate-500 uppercase">
                  {method === 'target' ? 'Target' : 'New Price'}
                </span>
                <span className="text-white font-bold">{formatINR(preview.next)}</span>
              </div>
              <div>
                <span className="block font-sans text-[10px] text-slate-500 uppercase">Difference</span>
                <span className={preview.diff >= 0 ? 'text-emerald-400 font-semibold' : 'text-red-400 font-semibold'}>
                  {formatSignedINR(preview.diff)}
                </span>
              </div>
              <div>
                <span className="block font-sans text-[10px] text-slate-500 uppercase">Change %</span>
                <span className={preview.pct >= 0 ? 'text-emerald-400 font-semibold' : 'text-red-400 font-semibold'}>
                  {formatSignedPct(preview.pct)}
                </span>
              </div>
              <div>
                <span className="block font-sans text-[10px] text-slate-500 uppercase">Duration</span>
                <span className="text-slate-200 font-semibold">
                  {preview.duration > 0 ? `${preview.duration}s` : 'Instant'}
                </span>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={!preview.valid}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-bold text-navy-950 hover:bg-amber-400 transition-colors disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" />
            Apply {method === 'target' ? 'Target Movement' : 'Price Adjustment'} to {stock.symbol}
          </button>
        </form>

        {/* Engine Mode B (Auto Fluctuation), Mode A (Manual) & Opening Price */}
        <div className="xl:col-span-5 space-y-4">
          <div className="rounded-xl border border-slate-800 bg-navy-900 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Sliders className="h-4 w-4 text-amber-400" />
                <h3 className="text-sm font-bold text-white">Engine Mode — {stock.symbol}</h3>
              </div>
              <button
                type="button"
                onClick={() =>
                  onAction(
                    () => api.updateStock(stock.symbol, { frozen: !stock.frozen }),
                    `${stock.symbol} ${stock.frozen ? 'resumed' : 'frozen'}`
                  )
                }
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                  stock.frozen
                    ? 'border-cyan-500 bg-cyan-500/20 text-cyan-200'
                    : 'border-slate-700 bg-navy-950 text-slate-300 hover:border-cyan-500/40'
                }`}
              >
                <Snowflake className="h-3.5 w-3.5" />
                {stock.frozen ? 'Frozen (Resume)' : 'Freeze Stock'}
              </button>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-400">Operating Mode</label>
              <div className="grid grid-cols-3 gap-1.5">
                {(['manual', 'auto', 'target'] as OperatingMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() =>
                      onAction(
                        () => api.updateStock(stock.symbol, { mode: m }),
                        `${stock.symbol} mode → ${m}`
                      )
                    }
                    className={`rounded-lg border px-2.5 py-2 text-xs font-semibold capitalize ${
                      stock.mode === m
                        ? 'border-blue-500/70 bg-blue-500/20 text-blue-200'
                        : 'border-slate-700 bg-navy-950 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {m === 'manual' ? 'A: Manual' : m === 'auto' ? 'B: Auto' : 'C: Target'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-400">
                Market Direction (Mode B)
              </label>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {(
                  [
                    'strong_bullish',
                    'bullish',
                    'neutral',
                    'bearish',
                    'strong_bearish',
                  ] as MarketDirection[]
                ).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() =>
                      onAction(
                        () => api.updateStock(stock.symbol, { direction: d, mode: 'auto' }),
                        `${stock.symbol} → ${DIRECTION_LABELS[d]}`
                      )
                    }
                    className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                      stock.direction === d
                        ? d.includes('bullish')
                          ? 'border-emerald-500/70 bg-emerald-500/20 text-emerald-300'
                          : d.includes('bearish')
                            ? 'border-red-500/70 bg-red-500/20 text-red-300'
                            : 'border-amber-500/70 bg-amber-500/20 text-amber-300'
                        : 'border-slate-700 bg-navy-950 text-slate-400 hover:text-white'
                    }`}
                  >
                    {DIRECTION_LABELS[d]}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-400">
                Volatility Level
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(['low', 'medium', 'high'] as VolatilityLevel[]).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() =>
                      onAction(
                        () => api.updateStock(stock.symbol, { volatility: v }),
                        `${stock.symbol} volatility → ${v}`
                      )
                    }
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold capitalize ${
                      stock.volatility === v
                        ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                        : 'border-slate-700 bg-navy-950 text-slate-400 hover:text-white'
                    }`}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>

            {/* Editable Opening Price (₹1,500–₹2,000) before market opens */}
            <div className="border-t border-slate-800 pt-3">
              <label className="mb-1 block text-xs font-medium text-slate-400">
                Opening Price (₹1,500 – ₹2,000)
                {!canEditOpen && (
                  <span className="ml-1.5 text-[10px] text-amber-400">(Pause/reset to edit)</span>
                )}
              </label>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={1500}
                  max={2000}
                  disabled={!canEditOpen}
                  value={openingDrafts[stock.symbol] ?? String(stock.openingPrice)}
                  onChange={(e) =>
                    setOpeningDrafts((prev) => ({ ...prev, [stock.symbol]: e.target.value }))
                  }
                  className="flex-1 rounded-lg border border-slate-700 bg-navy-950 px-3 py-1.5 font-mono text-sm text-white disabled:opacity-50"
                />
                <button
                  type="button"
                  disabled={!canEditOpen}
                  onClick={() =>
                    onAction(
                      () =>
                        api.updateStock(stock.symbol, {
                          openingPrice: Number(openingDrafts[stock.symbol] ?? stock.openingPrice),
                        }),
                      `Updated opening price for ${stock.symbol}`
                    )
                  }
                  className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-50"
                >
                  Save Open
                </button>
              </div>
            </div>
          </div>

          {/* Bulk Controls for All 5 Stocks */}
          <div className="rounded-xl border border-slate-800 bg-navy-900 p-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Collective Control (All 5 Stocks)
            </h3>
            <div className="grid grid-cols-3 gap-2">
              <select
                value={bulkMode}
                onChange={(e) => setBulkMode(e.target.value as OperatingMode)}
                className="rounded-lg border border-slate-700 bg-navy-950 px-2 py-1.5 text-xs text-white"
              >
                <option value="auto">Auto Mode</option>
                <option value="manual">Manual Mode</option>
              </select>
              <select
                value={bulkDirection}
                onChange={(e) => setBulkDirection(e.target.value as MarketDirection)}
                className="rounded-lg border border-slate-700 bg-navy-950 px-2 py-1.5 text-xs text-white"
              >
                {Object.entries(DIRECTION_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <select
                value={bulkVolatility}
                onChange={(e) => setBulkVolatility(e.target.value as VolatilityLevel)}
                className="rounded-lg border border-slate-700 bg-navy-950 px-2 py-1.5 text-xs text-white"
              >
                <option value="low">Low Vol</option>
                <option value="medium">Med Vol</option>
                <option value="high">High Vol</option>
              </select>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() =>
                  onAction(
                    () =>
                      api.bulkUpdate({
                        mode: bulkMode,
                        direction: bulkDirection,
                        volatility: bulkVolatility,
                      }),
                    'Applied bulk engine settings to all 5 stocks'
                  )
                }
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
              >
                <Play className="h-3.5 w-3.5" />
                Apply to All
              </button>
              <button
                type="button"
                onClick={() => onAction(() => api.bulkUpdate({ frozen: true }), 'Froze all 5 stocks')}
                className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/20"
              >
                Freeze All
              </button>
              <button
                type="button"
                onClick={() => onAction(() => api.bulkUpdate({ frozen: false }), 'Resumed all 5 stocks')}
                className="rounded-lg border border-slate-700 bg-navy-950 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-slate-500"
              >
                Unfreeze
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
