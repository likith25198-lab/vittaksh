import React, { useState } from 'react';
import {
  Edit3,
  Play,
  Plus,
  StopCircle,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  STOCK_COLORS,
  STOCK_SYMBOLS,
  type HostState,
  type MarketDirection,
  type MarketScenario,
  type ScenarioStockAction,
  type VolatilityLevel,
} from '../../types';
import { DIRECTION_LABELS } from '../../lib/format';
import { ConfirmModal } from '../ConfirmModal';

interface ScenariosTabProps {
  hostState: HostState;
  onAction: (fn: () => Promise<void>, successMsg?: string) => Promise<void>;
  api: {
    saveScenario: (id: string | null, payload: Record<string, unknown>) => Promise<void>;
    activateScenario: (id: string) => Promise<void>;
    cancelActiveScenario: () => Promise<void>;
    deleteScenario: (id: string) => Promise<void>;
  };
}

function defaultActions(): ScenarioStockAction[] {
  return STOCK_SYMBOLS.map((symbol) => ({
    symbol,
    enabled: true,
    actionType: 'percent',
    value: 0,
    durationSec: 60,
    delaySec: 0,
    direction: 'neutral',
    volatility: 'medium',
    afterAction: 'auto',
    followUp: null,
  }));
}

export const ScenariosTab: React.FC<ScenariosTabProps> = ({
  hostState,
  onAction,
  api,
}) => {
  const [editing, setEditing] = useState<MarketScenario | null>(null);
  const [showEditor, setShowEditor] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [tag, setTag] = useState('Custom');
  const [includeNews, setIncludeNews] = useState(true);
  const [newsHeadline, setNewsHeadline] = useState('');
  const [newsDescription, setNewsDescription] = useState('');
  const [newsIsBreaking, setNewsIsBreaking] = useState(true);
  const [actions, setActions] = useState<ScenarioStockAction[]>(defaultActions());
  const [deleteTarget, setDeleteTarget] = useState<MarketScenario | null>(null);
  const [previewScenario, setPreviewScenario] = useState<MarketScenario | null>(null);

  const openNew = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setTag('Custom');
    setIncludeNews(true);
    setNewsHeadline('');
    setNewsDescription('');
    setNewsIsBreaking(true);
    setActions(defaultActions());
    setShowEditor(true);
  };

  const openEdit = (sc: MarketScenario) => {
    setEditing(sc);
    setName(sc.name);
    setDescription(sc.description);
    setTag(sc.tag);
    setIncludeNews(sc.includeNews);
    setNewsHeadline(sc.newsHeadline);
    setNewsDescription(sc.newsDescription);
    setNewsIsBreaking(sc.newsIsBreaking);
    setActions(structuredClone(sc.actions));
    setShowEditor(true);
  };

  const updateAction = (symbol: string, patch: Partial<ScenarioStockAction>) => {
    setActions((prev) =>
      prev.map((a) => (a.symbol === symbol ? { ...a, ...patch } : a))
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await onAction(
      async () => {
        await api.saveScenario(editing?.id ?? null, {
          name,
          description,
          tag,
          includeNews,
          newsHeadline,
          newsDescription,
          newsIsBreaking,
          actions,
          scheduledAtElapsedSec: editing?.scheduledAtElapsedSec ?? null,
          scheduledSessionId: editing?.scheduledSessionId ?? null,
        });
        setShowEditor(false);
      },
      editing ? `Updated "${name}"` : `Created scenario "${name}"`
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-navy-900 p-4">
        <div>
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Zap className="h-4 w-4 text-amber-400" />
            Market Scenario Presets & Custom Events
          </h2>
          <p className="text-xs text-slate-400">
            One-click scenarios combining coordinated price movements and optional news headlines.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {hostState.session.activeScenarioName && (
            <button
              type="button"
              onClick={() => onAction(api.cancelActiveScenario, 'Active scenario cancelled')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/15 px-3 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/25"
            >
              <StopCircle className="h-4 w-4" />
              Cancel: {hostState.session.activeScenarioName}
            </button>
          )}
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-bold text-navy-950 hover:bg-amber-400"
          >
            <Plus className="h-4 w-4" />
            Create Custom Scenario
          </button>
        </div>
      </div>

      {/* Scenario Cards Grid */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {hostState.scenarios.map((sc) => {
          const isActive = hostState.session.activeScenarioId === sc.id;
          return (
            <div
              key={sc.id}
              className={`flex flex-col rounded-xl border p-4 transition-colors ${
                isActive
                  ? 'border-amber-500 bg-amber-500/10'
                  : 'border-slate-800 bg-navy-900 hover:border-slate-700'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-block rounded bg-slate-800 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    {sc.tag}
                  </span>
                  <h3 className="mt-1.5 text-sm font-bold text-white">{sc.name}</h3>
                </div>
                {isActive && (
                  <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-extrabold text-navy-950 uppercase">
                    Active
                  </span>
                )}
              </div>

              <p className="mt-1.5 text-xs text-slate-400 flex-1">{sc.description}</p>

              {/* Compact per-stock preview chips */}
              <div className="mt-3 flex flex-wrap gap-1">
                {sc.actions
                  .filter((a) => a.enabled)
                  .map((a) => (
                    <span
                      key={a.symbol}
                      className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                        a.actionType === 'auto_mode'
                          ? 'border-blue-500/30 bg-blue-500/10 text-blue-300'
                          : a.value >= 0
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                            : 'border-red-500/30 bg-red-500/10 text-red-300'
                      }`}
                    >
                      {a.symbol}{' '}
                      {a.actionType === 'auto_mode'
                        ? a.volatility
                        : a.actionType === 'percent'
                          ? `${a.value > 0 ? '+' : ''}${a.value}%`
                          : a.actionType === 'fixed'
                            ? `${a.value > 0 ? '+' : ''}₹${a.value}`
                            : `→₹${a.value}`}
                    </span>
                  ))}
              </div>

              <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-slate-800 pt-3">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setPreviewScenario(sc)}
                    className="rounded border border-slate-700 bg-navy-950 px-2 py-1 text-[11px] text-slate-300 hover:text-white"
                  >
                    Preview
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(sc)}
                    className="rounded border border-slate-700 bg-navy-950 p-1 text-slate-300 hover:text-amber-300"
                    title="Edit scenario"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  {!sc.isPreset && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(sc)}
                      className="rounded border border-red-500/30 bg-red-500/10 p-1 text-red-300 hover:bg-red-500/20"
                      title="Delete custom scenario"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onAction(() => api.activateScenario(sc.id), `Activated scenario "${sc.name}"`)
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500"
                >
                  <Play className="h-3.5 w-3.5" />
                  Activate
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Preview Modal */}
      {previewScenario && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-2xl rounded-xl border border-slate-700 bg-navy-900 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <span className="text-[10px] font-bold uppercase text-amber-400">
                  Scenario Preview
                </span>
                <h3 className="text-lg font-bold text-white">{previewScenario.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewScenario(null)}
                className="text-xs text-slate-400 hover:text-white"
              >
                Close
              </button>
            </div>
            {previewScenario.includeNews && previewScenario.newsHeadline && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
                <div className="text-[10px] uppercase font-bold text-amber-300">
                  Accompanying News Announcement
                </div>
                <p className="text-sm font-bold text-white mt-0.5">
                  {previewScenario.newsHeadline}
                </p>
                <p className="text-xs text-slate-300 mt-1">{previewScenario.newsDescription}</p>
              </div>
            )}
            <table className="w-full text-xs">
              <thead className="bg-navy-950 text-slate-400 uppercase">
                <tr>
                  <th className="px-3 py-2 text-left">Stock</th>
                  <th className="px-3 py-2 text-left">Action</th>
                  <th className="px-3 py-2 text-right">Duration</th>
                  <th className="px-3 py-2 text-left">Post-Mode</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 font-mono">
                {previewScenario.actions.map((a) => (
                  <tr key={a.symbol}>
                    <td className="px-3 py-2 font-sans font-semibold text-white">{a.symbol}</td>
                    <td className="px-3 py-2 text-slate-200">
                      {!a.enabled
                        ? 'Skipped'
                        : a.actionType === 'auto_mode'
                          ? `Auto (${DIRECTION_LABELS[a.direction]}, ${a.volatility})`
                          : `${a.actionType} ${a.value > 0 && a.actionType !== 'target' ? '+' : ''}${a.value}${a.actionType === 'percent' ? '%' : ' ₹'}`}
                      {a.followUp?.enabled && (
                        <span className="ml-1 text-amber-300">
                          → then {a.followUp.value}% ({a.followUp.durationSec}s)
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right text-slate-300">
                      {a.actionType === 'auto_mode' ? 'Ongoing' : `${a.durationSec}s`}
                    </td>
                    <td className="px-3 py-2 text-slate-400 capitalize">
                      {a.afterAction} ({a.volatility})
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create / Edit Scenario Modal */}
      {showEditor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 overflow-y-auto">
          <form
            onSubmit={handleSave}
            className="w-full max-w-3xl rounded-xl border border-slate-700 bg-navy-900 p-5 space-y-4 my-8 max-h-[90vh] overflow-y-auto"
          >
            <h3 className="text-base font-bold text-white border-b border-slate-800 pb-2">
              {editing ? `Edit Scenario: ${editing.name}` : 'Create Custom Market Scenario'}
            </h3>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Scenario Name"
                className="sm:col-span-2 rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white"
              />
              <input
                value={tag}
                onChange={(e) => setTag(e.target.value)}
                placeholder="Tag (e.g. Bullish)"
                className="rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white"
              />
            </div>

            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Internal description for organizers"
              className="w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white"
            />

            <div className="rounded-lg border border-slate-800 bg-navy-950 p-3 space-y-2">
              <label className="flex items-center gap-2 text-xs font-semibold text-amber-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeNews}
                  onChange={(e) => setIncludeNews(e.target.checked)}
                  className="accent-amber-500"
                />
                Publish accompanying news announcement on activation
              </label>
              {includeNews && (
                <div className="space-y-2 pt-1">
                  <input
                    value={newsHeadline}
                    onChange={(e) => setNewsHeadline(e.target.value)}
                    placeholder="News Headline"
                    className="w-full rounded border border-slate-700 bg-navy-900 px-3 py-1.5 text-sm text-white"
                  />
                  <textarea
                    rows={2}
                    value={newsDescription}
                    onChange={(e) => setNewsDescription(e.target.value)}
                    placeholder="News Description"
                    className="w-full rounded border border-slate-700 bg-navy-900 px-3 py-1.5 text-xs text-white"
                  />
                </div>
              )}
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Per-Stock Instructions
              </p>
              {actions.map((a) => (
                <div
                  key={a.symbol}
                  className="grid grid-cols-12 items-center gap-1.5 rounded-lg border border-slate-800 bg-navy-950 p-2 text-xs"
                >
                  <label className="col-span-2 flex items-center gap-1.5 font-bold text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={a.enabled}
                      onChange={(e) => updateAction(a.symbol, { enabled: e.target.checked })}
                      className="accent-amber-500"
                    />
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: STOCK_COLORS[a.symbol] }}
                    />
                    <span className="truncate">{a.symbol}</span>
                  </label>
                  <select
                    value={a.actionType}
                    onChange={(e) =>
                      updateAction(a.symbol, {
                        actionType: e.target.value as ScenarioStockAction['actionType'],
                      })
                    }
                    className="col-span-2 rounded border border-slate-700 bg-navy-900 px-1.5 py-1 text-[11px] text-white"
                  >
                    <option value="percent">% Change</option>
                    <option value="fixed">Fixed ₹</option>
                    <option value="target">Target ₹</option>
                    <option value="auto_mode">Auto Mode</option>
                  </select>
                  <input
                    type="number"
                    step="0.5"
                    disabled={a.actionType === 'auto_mode'}
                    value={a.value}
                    onChange={(e) => updateAction(a.symbol, { value: Number(e.target.value) })}
                    className="col-span-2 rounded border border-slate-700 bg-navy-900 px-1.5 py-1 font-mono text-[11px] text-white disabled:opacity-40"
                    title="Value"
                  />
                  <input
                    type="number"
                    min={2}
                    disabled={a.actionType === 'auto_mode'}
                    value={a.durationSec}
                    onChange={(e) =>
                      updateAction(a.symbol, { durationSec: Number(e.target.value) })
                    }
                    className="col-span-2 rounded border border-slate-700 bg-navy-900 px-1.5 py-1 font-mono text-[11px] text-white disabled:opacity-40"
                    title="Duration (s)"
                  />
                  <select
                    value={a.direction}
                    onChange={(e) =>
                      updateAction(a.symbol, { direction: e.target.value as MarketDirection })
                    }
                    className="col-span-2 rounded border border-slate-700 bg-navy-900 px-1 py-1 text-[11px] text-white"
                  >
                    {Object.entries(DIRECTION_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                  <select
                    value={a.volatility}
                    onChange={(e) =>
                      updateAction(a.symbol, { volatility: e.target.value as VolatilityLevel })
                    }
                    className="col-span-2 rounded border border-slate-700 bg-navy-900 px-1 py-1 text-[11px] text-white"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Med</option>
                    <option value="high">High</option>
                  </select>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
              <button
                type="button"
                onClick={() => setShowEditor(false)}
                className="rounded-lg border border-slate-700 bg-navy-950 px-4 py-2 text-xs font-semibold text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-navy-950 hover:bg-amber-400"
              >
                Save Scenario
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={deleteTarget !== null}
        title="Delete Custom Scenario?"
        description={`Delete "${deleteTarget?.name ?? ''}"? Preset scenarios remain untouched.`}
        confirmLabel="Delete"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            const id = deleteTarget.id;
            setDeleteTarget(null);
            void onAction(() => api.deleteScenario(id), 'Scenario deleted');
          }
        }}
      />
    </div>
  );
};
