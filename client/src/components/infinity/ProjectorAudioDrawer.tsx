import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  FileAudio,
  Play,
  RotateCcw,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  buildDefaultCuePoints,
  projectorAudio,
  saveCues,
} from '../../lib/audioManager';
import type { TrackCuePoint } from '../../lib/infinityTypes';
import { formatTimer } from '../../lib/format';

interface ProjectorAudioDrawerProps {
  open: boolean;
  onClose: () => void;
  audioState: {
    enabled: boolean;
    muted: boolean;
    musicVolume: number;
    sfxVolume: number;
    uploadedOnly: boolean;
    trackName: string | null;
    trackSource: 'embedded' | 'custom' | null;
    trackDurationSec: number | null;
    shortTrackWarning: boolean;
    needsReselect: boolean;
    enableLast10Ticks: boolean;
  };
  onUpdateAudioState: (patch: Partial<ProjectorAudioDrawerProps['audioState']>) => void;
  onEnableSound: () => Promise<void>;
  onTrackSelected: (file: File) => Promise<void>;
  onRestoreEmbedded: () => Promise<void>;
  onClearTrack: () => Promise<void>;
}

export const ProjectorAudioDrawer: React.FC<ProjectorAudioDrawerProps> = ({
  open,
  onClose,
  audioState,
  onUpdateAudioState,
  onEnableSound,
  onTrackSelected,
  onRestoreEmbedded,
  onClearTrack,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [cues, setCues] = useState<TrackCuePoint[]>(() => [...projectorAudio.cues]);

  if (!open) return null;

  const updateCue = (id: TrackCuePoint['id'], field: 'startSec' | 'endSec', val: number) => {
    const next = cues.map((c) => (c.id === id ? { ...c, [field]: Math.max(0, val) } : c));
    setCues(next);
    projectorAudio.cues = next;
    saveCues(next);
  };

  const resetCues = () => {
    const defaults = buildDefaultCuePoints(audioState.trackDurationSec ?? 300);
    setCues(defaults);
    projectorAudio.cues = defaults;
    saveCues(defaults);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm">
      <div className="flex h-full w-full max-w-lg flex-col border-l border-slate-800 bg-navy-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 p-4">
          <div className="flex items-center gap-2">
            <FileAudio className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="text-base font-bold text-white">Venue Audio Setup</h2>
              <p className="text-[11px] text-slate-400">
                Event MP3 is built into the site — no manual upload required.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {/* Enable Venue Sound CTA */}
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-amber-200">
                {audioState.enabled ? 'Venue Audio Active on This Laptop' : 'Audio Permission Required'}
              </p>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Only this designated projector laptop should play venue speakers.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void onEnableSound()}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold shrink-0 ${
                audioState.enabled
                  ? 'bg-emerald-600/25 border border-emerald-500/50 text-emerald-200'
                  : 'bg-amber-500 text-navy-950 hover:bg-amber-400'
              }`}
            >
              {audioState.enabled ? 'Sound Enabled' : 'Enable Sound'}
            </button>
          </div>

          {/* Embedded Event Track + Optional Override */}
          <div className="rounded-xl border border-slate-800 bg-navy-950 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                {audioState.trackSource === 'embedded'
                  ? 'Embedded Event Track (Ready)'
                  : audioState.trackSource === 'custom'
                    ? 'Custom Override Track'
                    : 'Intro & Cue Track'}
              </span>
              <div className="flex items-center gap-2">
                {audioState.trackSource !== 'embedded' && (
                  <button
                    type="button"
                    onClick={async () => {
                      await onRestoreEmbedded();
                      setCues([...projectorAudio.cues]);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] text-amber-400 hover:text-amber-300"
                  >
                    <RotateCcw className="h-3 w-3" /> Use Embedded
                  </button>
                )}
                {audioState.trackName && audioState.trackSource === 'custom' && (
                  <button
                    type="button"
                    onClick={() => void onClearTrack()}
                    className="inline-flex items-center gap-1 text-[11px] text-red-400 hover:text-red-300"
                  >
                    <Trash2 className="h-3 w-3" /> Clear
                  </button>
                )}
              </div>
            </div>

            {audioState.trackName && (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200 flex items-center justify-between gap-2">
                <span className="truncate font-semibold">{audioState.trackName}</span>
                <span className="font-mono shrink-0">
                  {audioState.trackDurationSec ? formatTimer(audioState.trackDurationSec) : 'loading...'}
                </span>
              </div>
            )}

            <input
              ref={fileRef}
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                await onTrackSelected(file);
                setCues([...projectorAudio.cues]);
              }}
            />

            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="w-full rounded-lg border border-dashed border-slate-600 bg-navy-900 px-4 py-2.5 text-xs font-semibold text-slate-200 hover:border-amber-500/60 hover:text-amber-200 transition-colors"
            >
              {audioState.trackName
                ? 'Replace with Another Local Audio File (Optional)'
                : 'Choose Local MP3 / WAV / M4A / OGG File'}
            </button>

            {audioState.needsReselect && !audioState.trackName && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                Could not load the embedded MP3 automatically. Click "Use Embedded" or select a local backup file.
              </div>
            )}

            {audioState.shortTrackWarning && (
              <div className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-500/10 p-2.5 text-[11px] text-red-200">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                Selected track is shorter than 3:00. Cue points were scaled automatically — verify before starting!
              </div>
            )}
          </div>

          {/* Volume, Mute & Sound Test */}
          <div className="rounded-xl border border-slate-800 bg-navy-950 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Mixer & Controls
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const next = !audioState.muted;
                    projectorAudio.setMuted(next);
                    onUpdateAudioState({ muted: next });
                  }}
                  className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold ${
                    audioState.muted
                      ? 'border-red-500/50 bg-red-500/15 text-red-300'
                      : 'border-slate-700 bg-navy-900 text-slate-200'
                  }`}
                >
                  {audioState.muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                  {audioState.muted ? 'Muted' : 'Mute'}
                </button>
                <button
                  type="button"
                  onClick={() => projectorAudio.stopAll()}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-navy-900 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:border-red-500/40"
                >
                  <Square className="h-3 w-3" /> Stop All
                </button>
              </div>
            </div>

            <label className="block space-y-1 text-xs">
              <div className="flex justify-between text-slate-300">
                <span>Music Volume</span>
                <span className="font-mono">{Math.round(audioState.musicVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={audioState.musicVolume}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  projectorAudio.setMusicVolume(v);
                  onUpdateAudioState({ musicVolume: v });
                }}
                className="w-full"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <div className="flex justify-between text-slate-300">
                <span>Sound Effects Volume</span>
                <span className="font-mono">{Math.round(audioState.sfxVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={audioState.sfxVolume}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  projectorAudio.setSfxVolume(v);
                  onUpdateAudioState({ sfxVolume: v });
                }}
                className="w-full"
              />
            </label>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={async () => {
                  await onEnableSound();
                  projectorAudio.playOpeningBell();
                }}
                className="rounded-md border border-slate-700 bg-navy-900 px-2.5 py-1 text-[11px] font-semibold text-amber-300 hover:border-amber-500/50"
              >
                Test Opening Bell
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onEnableSound();
                  projectorAudio.playFingerSnap();
                }}
                className="rounded-md border border-slate-700 bg-navy-900 px-2.5 py-1 text-[11px] font-semibold text-purple-300 hover:border-purple-500/50"
              >
                Test Snap SFX
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onEnableSound();
                  projectorAudio.playNewsAlert(true);
                }}
                className="rounded-md border border-slate-700 bg-navy-900 px-2.5 py-1 text-[11px] font-semibold text-cyan-300 hover:border-cyan-500/50"
              >
                Test News Alert
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onEnableSound();
                  if (projectorAudio.roundLoopPlaying) {
                    projectorAudio.stopRoundLoop(true);
                  } else {
                    await projectorAudio.startRoundLoop();
                  }
                }}
                className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25"
              >
                Test Round Loop
              </button>
            </div>

            <div className="space-y-1.5 border-t border-slate-800 pt-2.5 text-xs">
              <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={audioState.uploadedOnly}
                  onChange={(e) => {
                    projectorAudio.uploadedOnly = e.target.checked;
                    onUpdateAudioState({ uploadedOnly: e.target.checked });
                  }}
                  className="accent-amber-500"
                />
                Uploaded music only (leave gaps quiet — no ambient loop)
              </label>
              <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={audioState.enableLast10Ticks}
                  onChange={(e) => onUpdateAudioState({ enableLast10Ticks: e.target.checked })}
                  className="accent-amber-500"
                />
                Soft countdown ticks during final 10 trading seconds
              </label>
            </div>
          </div>

          {/* Cue Point Editor & Preview */}
          <div className="rounded-xl border border-slate-800 bg-navy-950 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Track Cue Points (seconds)
              </span>
              <button
                type="button"
                onClick={resetCues}
                className="text-[11px] text-amber-400 hover:underline"
              >
                Reset to defaults
              </button>
            </div>

            <div className="space-y-1.5">
              {cues.map((cue) => (
                <div
                  key={cue.id}
                  className="grid grid-cols-12 items-center gap-1.5 rounded border border-slate-800 bg-navy-900 px-2 py-1.5 text-xs"
                >
                  <span className="col-span-5 truncate font-medium text-slate-200">{cue.label}</span>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={cue.startSec}
                    onChange={(e) => updateCue(cue.id, 'startSec', Number(e.target.value))}
                    className="col-span-2 rounded border border-slate-700 bg-navy-950 px-1.5 py-0.5 font-mono text-[11px] text-white"
                    title="Start (s)"
                  />
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={cue.endSec}
                    onChange={(e) => updateCue(cue.id, 'endSec', Number(e.target.value))}
                    className="col-span-2 rounded border border-slate-700 bg-navy-950 px-1.5 py-0.5 font-mono text-[11px] text-white"
                    title="End (s)"
                  />
                  <button
                    type="button"
                    disabled={!audioState.trackName}
                    onClick={async () => {
                      await onEnableSound();
                      await projectorAudio.playCueSegment(cue.id, { maxPlaySec: 8, fadeOutSec: 0.8 });
                    }}
                    className="col-span-3 inline-flex items-center justify-center gap-1 rounded bg-slate-800 px-1.5 py-1 text-[10px] font-semibold text-amber-300 hover:bg-slate-700 disabled:opacity-40"
                  >
                    <Play className="h-3 w-3" /> Preview
                  </button>
                </div>
              ))}
            </div>
            <p className="text-[10px] text-slate-500">
              Intro track defaults to 0–90s (1:30) with a 2s fade-out. The separate Market Rounds track loops automatically from Round 1 open until Snap/Results (toggleable anytime by the Host).
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
