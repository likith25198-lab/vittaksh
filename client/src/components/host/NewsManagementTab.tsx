import React, { useState } from 'react';
import {
  Clock,
  Edit3,
  Eye,
  EyeOff,
  Newspaper,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import {
  STOCK_COLORS,
  STOCK_SYMBOLS,
  type HostNewsItem,
  type HostState,
  type NewsImpactMode,
  type NewsImpactType,
  type NewsStockImpact,
  type StockSymbol,
  type VolatilityLevel,
} from '../../types';
import { formatClockTime, formatElapsed } from '../../lib/format';
import { ConfirmModal } from '../ConfirmModal';

interface NewsManagementTabProps {
  hostState: HostState;
  onAction: (fn: () => Promise<void>, successMsg?: string) => Promise<void>;
  api: {
    saveNews: (id: string | null, payload: Record<string, unknown>) => Promise<void>;
    publishNews: (id: string) => Promise<void>;
    toggleNewsHidden: (id: string, hidden: boolean) => Promise<void>;
    deleteNews: (id: string) => Promise<void>;
  };
}

function defaultImpacts(): NewsStockImpact[] {
  return STOCK_SYMBOLS.map((symbol) => ({
    symbol,
    impactType: 'none',
    value: 0,
    reactionMode: 'gradual',
    delaySec: 15,
    durationSec: 90,
    volatility: 'medium',
    afterAction: 'auto',
  }));
}

export const NewsManagementTab: React.FC<NewsManagementTabProps> = ({
  hostState,
  onAction,
  api,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [headline, setHeadline] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Market Update');
  const [isBreaking, setIsBreaking] = useState(true);
  const [stockSymbols, setStockSymbols] = useState<StockSymbol[]>([]);
  const [impactMode, setImpactMode] = useState<NewsImpactMode>('automatic');
  const [scheduleMode, setScheduleMode] = useState<'manual' | 'elapsed' | 'sequence'>('manual');
  const [scheduledSec, setScheduledSec] = useState<number>(60);
  const [sequenceOrder, setSequenceOrder] = useState<number>(1);
  const [impacts, setImpacts] = useState<NewsStockImpact[]>(defaultImpacts());
  const [showPreview, setShowPreview] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<HostNewsItem | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setHeadline('');
    setDescription('');
    setCategory('Market Update');
    setIsBreaking(true);
    setStockSymbols([]);
    setImpactMode('automatic');
    setScheduleMode('manual');
    setScheduledSec(60);
    setSequenceOrder(1);
    setImpacts(defaultImpacts());
    setShowPreview(false);
  };

  const loadForEdit = (item: HostNewsItem) => {
    setEditingId(item.id);
    setHeadline(item.headline);
    setDescription(item.description);
    setCategory(item.category);
    setIsBreaking(item.isBreaking);
    setStockSymbols(item.stockSymbols);
    setImpactMode(item.impactMode);
    setScheduleMode(item.scheduleMode);
    setScheduledSec(item.scheduledAtElapsedSec ?? 60);
    setSequenceOrder(item.sequenceOrder ?? 1);

    const mapped = STOCK_SYMBOLS.map((sym) => {
      const found = item.impacts.find((i) => i.symbol === sym);
      return (
        found ?? {
          symbol: sym,
          impactType: 'none' as NewsImpactType,
          value: 0,
          reactionMode: 'gradual' as const,
          delaySec: 15,
          durationSec: 90,
          volatility: 'medium' as VolatilityLevel,
          afterAction: 'auto' as const,
        }
      );
    });
    setImpacts(mapped);
  };

  const toggleSymbolTag = (sym: StockSymbol) => {
    setStockSymbols((prev) =>
      prev.includes(sym) ? prev.filter((s) => s !== sym) : [...prev, sym]
    );
  };

  const updateImpact = (sym: StockSymbol, patch: Partial<NewsStockImpact>) => {
    setImpacts((prev) =>
      prev.map((i) => (i.symbol === sym ? { ...i, ...patch } : i))
    );
  };

  const submit = async (opts: { publishNow?: boolean; saveAsScheduled?: boolean }) => {
    if (!headline.trim() || !description.trim()) return;
    const autoTags =
      stockSymbols.length > 0
        ? stockSymbols
        : impacts.filter((i) => i.impactType !== 'none').map((i) => i.symbol);

    await onAction(
      async () => {
        await api.saveNews(editingId, {
          headline: headline.trim(),
          description: description.trim(),
          category: category.trim() || 'Market Update',
          isBreaking,
          stockSymbols: autoTags,
          impactMode,
          scheduleMode,
          scheduledAtElapsedSec: scheduleMode === 'elapsed' ? scheduledSec : null,
          sequenceOrder: scheduleMode === 'sequence' ? sequenceOrder : null,
          impacts,
          publishNow: Boolean(opts.publishNow),
          saveAsScheduled: Boolean(opts.saveAsScheduled),
        });
        resetForm();
      },
      opts.publishNow
        ? 'News published live!'
        : opts.saveAsScheduled
          ? 'News scheduled for trading round'
          : 'News saved as draft'
    );
  };

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      {/* Editor Panel */}
      <div className="xl:col-span-6 rounded-xl border border-slate-800 bg-navy-900 p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Newspaper className="h-4 w-4 text-amber-400" />
            <h2 className="text-base font-bold text-white">
              {editingId ? 'Edit News Announcement' : 'Create News Announcement'}
            </h2>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs text-slate-400 hover:text-white inline-flex items-center gap-1"
            >
              <Plus className="h-3.5 w-3.5" />
              New Draft
            </button>
          )}
        </div>

        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Headline</label>
            <input
              type="text"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="e.g. Government announces increased investment in renewable energy..."
              className="w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Public Description
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Details shown to participants on the projector dashboard..."
              className="w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Category</label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div className="flex items-end">
              <label className="flex items-center gap-2 rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-xs font-semibold text-amber-300 cursor-pointer w-full">
                <input
                  type="checkbox"
                  checked={isBreaking}
                  onChange={(e) => setIsBreaking(e.target.checked)}
                  className="accent-amber-500"
                />
                Mark as Breaking News Banner
              </label>
            </div>
          </div>

          {/* Affected Stock Tags */}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Associated Stocks (displayed as public tags)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {STOCK_SYMBOLS.map((sym) => {
                const selected = stockSymbols.includes(sym);
                return (
                  <button
                    key={sym}
                    type="button"
                    onClick={() => toggleSymbolTag(sym)}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold ${
                      selected
                        ? 'border-amber-500/60 bg-amber-500/15 text-white'
                        : 'border-slate-700 bg-navy-950 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: STOCK_COLORS[sym] }}
                    />
                    {sym}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Scheduling */}
          <div className="rounded-lg border border-slate-800 bg-navy-950 p-3 space-y-2.5">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-400">
              Publication Schedule
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {([
                ['manual', 'Manual Trigger'],
                ['elapsed', 'Round Timer'],
                ['sequence', 'Event Sequence'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setScheduleMode(key)}
                  className={`rounded-md border px-2 py-1.5 text-xs font-semibold ${
                    scheduleMode === key
                      ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                      : 'border-slate-700 bg-navy-900 text-slate-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {scheduleMode === 'elapsed' && (
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <span>Publish at elapsed time:</span>
                <input
                  type="number"
                  min={1}
                  max={14400}
                  value={scheduledSec}
                  onChange={(e) => setScheduledSec(Number(e.target.value))}
                  className="w-24 rounded border border-slate-700 bg-navy-900 px-2 py-1 font-mono text-white"
                />
                <span className="text-slate-500">sec ({formatElapsed(scheduledSec)})</span>
              </div>
            )}
            {scheduleMode === 'sequence' && (
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <span>Sequence order #:</span>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={sequenceOrder}
                  onChange={(e) => setSequenceOrder(Number(e.target.value))}
                  className="w-20 rounded border border-slate-700 bg-navy-900 px-2 py-1 font-mono text-white"
                />
              </div>
            )}
          </div>

          {/* Private Hidden Impact Configuration */}
          <div className="rounded-lg border border-purple-500/35 bg-navy-950 p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-purple-300">
                Private Price Impact (Never shown publicly)
              </span>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setImpactMode('manual')}
                  className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                    impactMode === 'manual'
                      ? 'bg-slate-700 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Manual
                </button>
                <button
                  type="button"
                  onClick={() => setImpactMode('automatic')}
                  className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                    impactMode === 'automatic'
                      ? 'bg-purple-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Automatic
                </button>
              </div>
            </div>

            {impactMode === 'automatic' && (
              <div className="space-y-2">
                {impacts.map((imp) => (
                  <div
                    key={imp.symbol}
                    className="grid grid-cols-12 items-center gap-1.5 rounded border border-slate-800 bg-navy-900 p-2 text-xs"
                  >
                    <div className="col-span-3 flex items-center gap-1.5 font-bold text-white">
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: STOCK_COLORS[imp.symbol] }}
                      />
                      <span className="truncate">{imp.symbol}</span>
                    </div>
                    <select
                      value={imp.impactType}
                      onChange={(e) =>
                        updateImpact(imp.symbol, { impactType: e.target.value as NewsImpactType })
                      }
                      className="col-span-3 rounded border border-slate-700 bg-navy-950 px-1.5 py-1 text-[11px] text-white"
                    >
                      <option value="none">No impact</option>
                      <option value="percent">% Change</option>
                      <option value="fixed">₹ Change</option>
                      <option value="target">Exact Target ₹</option>
                    </select>
                    <input
                      type="number"
                      step="0.1"
                      disabled={imp.impactType === 'none'}
                      value={imp.value}
                      onChange={(e) => updateImpact(imp.symbol, { value: Number(e.target.value) })}
                      className="col-span-2 rounded border border-slate-700 bg-navy-950 px-1.5 py-1 font-mono text-[11px] text-white disabled:opacity-40"
                      title="Value (% / ₹ / target)"
                    />
                    <input
                      type="number"
                      min={0}
                      disabled={imp.impactType === 'none'}
                      value={imp.delaySec}
                      onChange={(e) => updateImpact(imp.symbol, { delaySec: Number(e.target.value) })}
                      className="col-span-2 rounded border border-slate-700 bg-navy-950 px-1.5 py-1 font-mono text-[11px] text-white disabled:opacity-40"
                      title="Delay (s)"
                      placeholder="Delay"
                    />
                    <input
                      type="number"
                      min={2}
                      disabled={imp.impactType === 'none'}
                      value={imp.durationSec}
                      onChange={(e) =>
                        updateImpact(imp.symbol, { durationSec: Number(e.target.value) })
                      }
                      className="col-span-2 rounded border border-slate-700 bg-navy-950 px-1.5 py-1 font-mono text-[11px] text-white disabled:opacity-40"
                      title="Duration (s)"
                      placeholder="Dur(s)"
                    />
                  </div>
                ))}
                <p className="text-[10px] text-slate-500">
                  Columns: Type • Value (% / ₹ / target) • Delay (sec) • Duration (sec). Uses gradual movement.
                </p>
              </div>
            )}
          </div>

          {showPreview && (
            <div className="rounded-lg border border-amber-500/50 bg-amber-500/10 p-3">
              <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300 mb-1">
                Projector Preview {isBreaking ? '• Breaking' : ''}
              </div>
              <div className="text-sm font-bold text-white">{headline || 'Headline preview'}</div>
              <p className="mt-1 text-xs text-slate-200">{description || 'Description preview'}</p>
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowPreview((v) => !v)}
              className="rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-slate-500"
            >
              {showPreview ? 'Hide Preview' : 'Preview'}
            </button>
            <button
              type="button"
              onClick={() => void submit({})}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700"
            >
              Save Draft
            </button>
            {scheduleMode === 'elapsed' && (
              <button
                type="button"
                onClick={() => void submit({ saveAsScheduled: true })}
                className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/50 bg-cyan-500/15 px-3 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25"
              >
                <Clock className="h-3.5 w-3.5" />
                Save Scheduled
              </button>
            )}
            <button
              type="button"
              onClick={() => void submit({ publishNow: true })}
              className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-navy-950 hover:bg-amber-400"
            >
              <Send className="h-3.5 w-3.5" />
              Publish Live Now
            </button>
          </div>
        </div>
      </div>

      {/* News Queue & History List */}
      <div className="xl:col-span-6 rounded-xl border border-slate-800 bg-navy-900 p-5 flex flex-col">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-3">
          <h2 className="text-base font-bold text-white">News Queue & Published History</h2>
          <span className="text-xs text-slate-400">{hostState.news.length} items</span>
        </div>

        <div className="space-y-2.5 overflow-y-auto max-h-[700px] pr-1">
          {hostState.news.map((item) => {
            const activeImpacts = item.impacts.filter((i) => i.impactType !== 'none');
            return (
              <div
                key={item.id}
                className="rounded-xl border border-slate-800 bg-navy-950/90 p-3.5 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                        item.status === 'published'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : item.status === 'scheduled'
                            ? 'bg-cyan-500/20 text-cyan-300'
                            : item.status === 'outdated'
                              ? 'bg-slate-700 text-slate-300'
                              : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {item.status}
                    </span>
                    {item.isBreaking && (
                      <span className="rounded bg-amber-500/15 border border-amber-500/40 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                        BREAKING
                      </span>
                    )}
                    <span className="text-[10px] text-slate-400 uppercase">
                      {item.impactMode} impact
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-400">
                    {item.status === 'published'
                      ? formatClockTime(item.publishedAt)
                      : item.scheduleMode === 'elapsed' && item.scheduledAtElapsedSec !== null
                        ? `Triggers @ ${formatElapsed(item.scheduledAtElapsedSec)}`
                        : 'Manual'}
                  </div>
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-white">{item.headline}</h3>
                  <p className="mt-0.5 text-xs text-slate-400 line-clamp-2">{item.description}</p>
                </div>

                {/* Private Impact Badges (Host only) */}
                {item.impactMode === 'automatic' && activeImpacts.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {activeImpacts.map((imp) => (
                      <span
                        key={imp.symbol}
                        className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                          imp.value >= 0
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                            : 'border-red-500/30 bg-red-500/10 text-red-300'
                        }`}
                      >
                        {imp.symbol}{' '}
                        {imp.impactType === 'percent'
                          ? `${imp.value > 0 ? '+' : ''}${imp.value}%`
                          : imp.impactType === 'fixed'
                            ? `${imp.value > 0 ? '+' : ''}₹${imp.value}`
                            : `→₹${imp.value}`}{' '}
                        ({imp.delaySec}s/{imp.durationSec}s)
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-slate-800/80 pt-2">
                  {item.status !== 'published' && (
                    <button
                      type="button"
                      onClick={() => onAction(() => api.publishNews(item.id), 'News published live!')}
                      className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
                    >
                      <Send className="h-3 w-3" />
                      Publish Now
                    </button>
                  )}
                  {(item.status === 'published' || item.status === 'outdated') && (
                    <button
                      type="button"
                      onClick={() =>
                        onAction(
                          () => api.toggleNewsHidden(item.id, !item.hiddenFromDisplay),
                          item.hiddenFromDisplay ? 'Restored to display' : 'Removed from active display'
                        )
                      }
                      className="inline-flex items-center gap-1 rounded border border-slate-700 bg-navy-900 px-2.5 py-1 text-[11px] text-slate-300 hover:text-white"
                    >
                      {item.hiddenFromDisplay ? (
                        <>
                          <Eye className="h-3 w-3" /> Restore
                        </>
                      ) : (
                        <>
                          <EyeOff className="h-3 w-3" /> Hide
                        </>
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => loadForEdit(item)}
                    className="inline-flex items-center gap-1 rounded border border-slate-700 bg-navy-900 px-2.5 py-1 text-[11px] text-slate-300 hover:text-amber-300"
                  >
                    <Edit3 className="h-3 w-3" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item)}
                    className="inline-flex items-center gap-1 rounded border border-red-500/30 bg-red-500/10 px-2 py-1 text-[11px] text-red-300 hover:bg-red-500/20"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <ConfirmModal
        open={deleteTarget !== null}
        title="Delete News Announcement?"
        description={`Are you sure you want to permanently delete "${deleteTarget?.headline ?? ''}"?`}
        confirmLabel="Delete"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            const id = deleteTarget.id;
            setDeleteTarget(null);
            void onAction(() => api.deleteNews(id), 'News deleted');
          }
        }}
      />
    </div>
  );
};
