// Projector Audio Manager (Embedded event MP3 + optional local override + Web Audio non-musical SFX)
// Zero external media requests during the event.

import type { InfinityStoneId, TrackCuePoint } from './infinityTypes';

export const EMBEDDED_TRACK_URL = '/audio/infinity-theme.mp3';
export const EMBEDDED_TRACK_NAME = 'Intro Theme (Embedded)';
export const ROUND_LOOP_TRACK_URL = '/audio/market-loop.mp3';
export const ROUND_LOOP_TRACK_NAME = 'Market Rounds Loop (Embedded)';

const IDB_NAME = 'vittaksh_projector_audio_v1';
const IDB_STORE = 'tracks';
const TRACK_KEY = 'uploaded_intro_track';
const CUES_STORAGE_KEY = 'vittaksh_audio_cues_v2';

export function buildDefaultCuePoints(durationSec: number): TrackCuePoint[] {
  const d = Math.max(1, durationSec || 300);
  // Standard 5-minute (~300s) layout requested by organizer:
  // 00:00-03:00 intro, five 20s breaks (03:00-04:40), 04:40-05:00 final results.
  if (d >= 295) {
    return [
      { id: 'intro', label: 'Opening Intro (1:30)', startSec: 0, endSec: 90 },
      { id: 'break1', label: 'Break 1 (after Power)', startSec: 180, endSec: 200 },
      { id: 'break2', label: 'Break 2 (after Space)', startSec: 200, endSec: 220 },
      { id: 'break3', label: 'Break 3 (after Reality)', startSec: 220, endSec: 240 },
      { id: 'break4', label: 'Break 4 (after Soul)', startSec: 240, endSec: 260 },
      { id: 'break5', label: 'Break 5 (after Time)', startSec: 260, endSec: 280 },
      { id: 'results', label: 'Final Results (after Snap)', startSec: 280, endSec: Math.min(d, 302) },
    ];
  }
  // Proportionally adapt cue points when the supplied track length differs from 5 minutes
  const scale = d / 300;
  const r = (v: number) => Math.round(v * scale * 10) / 10;
  return [
    { id: 'intro', label: 'Opening Intro (1:30)', startSec: 0, endSec: Math.min(d, 90) },
    { id: 'break1', label: 'Break 1', startSec: r(180), endSec: r(200) },
    { id: 'break2', label: 'Break 2', startSec: r(200), endSec: r(220) },
    { id: 'break3', label: 'Break 3', startSec: r(220), endSec: r(240) },
    { id: 'break4', label: 'Break 4', startSec: r(240), endSec: r(260) },
    { id: 'break5', label: 'Break 5', startSec: r(260), endSec: r(280) },
    { id: 'results', label: 'Final Results', startSec: r(280), endSec: Math.round(d * 10) / 10 },
  ];
}

export function loadSavedCues(): TrackCuePoint[] | null {
  try {
    const raw = localStorage.getItem(CUES_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveCues(cues: TrackCuePoint[]): void {
  try {
    localStorage.setItem(CUES_STORAGE_KEY, JSON.stringify(cues));
  } catch {
    // ignore storage quota errors
  }
}

// --- IndexedDB local Blob cache (stays strictly inside THIS projector browser) ---
function openAudioDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) {
        req.result.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function cacheLocalTrack(file: File): Promise<void> {
  try {
    const db = await openAudioDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put({ blob: file, name: file.name, type: file.type }, TRACK_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Fallback cleanly to in-memory selection only
  }
}

export async function restoreLocalTrack(): Promise<{ blob: Blob; name: string } | null> {
  try {
    const db = await openAudioDB();
    const record = await new Promise<{ blob: Blob; name: string } | undefined>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(TRACK_KEY);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return record?.blob ? record : null;
  } catch {
    return null;
  }
}

export async function clearLocalTrackCache(): Promise<void> {
  try {
    const db = await openAudioDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(TRACK_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // ignore
  }
}

// --- Web Audio Engine for Brief Non-Musical Venue Sound Effects ---
function createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

class ProjectorAudioManager {
  private audioEl: HTMLAudioElement | null = null;
  private roundAudioEl: HTMLAudioElement | null = null;
  private roundStopTimer: number | null = null;
  private roundDuckTimer: number | null = null;
  private roundDucked = false;
  private objectUrl: string | null = null;
  private ctx: AudioContext | null = null;
  private musicGainNode: GainNode | null = null;
  private mediaSource: MediaElementAudioSourceNode | null = null;
  private segmentStopTimer: number | null = null;
  private fadeTimer: number | null = null;

  public enabled = false;
  public muted = false;
  public roundMusicMuted = false;
  public roundLoopPlaying = false;
  public musicVolume = 0.78;
  public sfxVolume = 0.85;
  public uploadedOnly = true; // Never generate fake music; only play supplied track cues
  public trackName: string | null = null;
  public trackSource: 'embedded' | 'custom' | null = null;
  public trackDurationSec: number | null = null;
  public playbackBlocked = false;
  public activeSegmentId: TrackCuePoint['id'] | null = null;
  public cues: TrackCuePoint[] = buildDefaultCuePoints(300);

  private ensureAudioEl(): HTMLAudioElement {
    if (!this.audioEl) {
      this.audioEl = new Audio();
      this.audioEl.preload = 'auto';
      this.audioEl.crossOrigin = 'anonymous';
    }
    return this.audioEl;
  }

  private ensureRoundAudioEl(): HTMLAudioElement {
    if (!this.roundAudioEl) {
      this.roundAudioEl = new Audio();
      this.roundAudioEl.src = ROUND_LOOP_TRACK_URL;
      this.roundAudioEl.loop = true;
      this.roundAudioEl.preload = 'auto';
      // Intentionally NOT routed through Web Audio createMediaElementSource so native
      // loop + volume work reliably in every browser without ramp-cancellation silence!
    }
    return this.roundAudioEl;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    // Route intro/results track through Web Audio gain node
    if (this.audioEl && !this.mediaSource) {
      try {
        this.mediaSource = this.ctx.createMediaElementSource(this.audioEl);
        this.musicGainNode = this.ctx.createGain();
        this.musicGainNode.gain.value = this.muted ? 0 : this.musicVolume;
        this.mediaSource.connect(this.musicGainNode);
        this.musicGainNode.connect(this.ctx.destination);
      } catch {
        // Fallback to native HTMLAudioElement volume if already attached
      }
    }
    return this.ctx;
  }

  public async enableSound(): Promise<boolean> {
    this.ensureAudioEl();
    const roundEl = this.ensureRoundAudioEl();
    const ctx = this.ensureContext();
    if (!ctx) return false;
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      g.gain.value = 0.0001;
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.02);

      // Prime the dedicated looping round <audio> element INSIDE the user gesture
      // so Chrome allows autoplay later when Round 1 opens automatically!
      if (!this.roundLoopPlaying) {
        const prevVol = roundEl.volume;
        roundEl.volume = 0;
        const p = roundEl.play();
        if (p) {
          await p
            .then(() => {
              if (!this.roundLoopPlaying) {
                roundEl.pause();
                try {
                  roundEl.currentTime = 0;
                } catch {
                  // ignore
                }
              }
            })
            .catch(() => undefined);
        }
        roundEl.volume = prevVol;
      }

      this.enabled = true;
      this.playbackBlocked = false;
      this.applyVolumes();
      return true;
    } catch {
      this.playbackBlocked = true;
      return false;
    }
  }

  public async loadTrackUrl(
    url: string,
    name: string,
    source: 'embedded' | 'custom' = 'embedded'
  ): Promise<number> {
    const el = this.ensureAudioEl();
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
    el.src = url;
    el.load();

    const result = await new Promise<{ duration: number; ok: boolean }>((resolve) => {
      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        el.removeEventListener('loadedmetadata', onMeta);
        el.removeEventListener('error', onErr);
        const dur = ok && Number.isFinite(el.duration) ? el.duration : 0;
        resolve({ duration: dur, ok });
      };
      const onMeta = () => finish(true);
      const onErr = () => finish(false);
      el.addEventListener('loadedmetadata', onMeta);
      el.addEventListener('error', onErr);
      window.setTimeout(() => finish(el.readyState >= 1), 8000);
    });

    if (!result.ok) {
      this.trackName = null;
      this.trackSource = null;
      this.trackDurationSec = null;
      return 0;
    }

    this.trackName = name;
    this.trackSource = source;
    this.trackDurationSec = result.duration > 0 ? Math.round(result.duration * 10) / 10 : null;
    const saved = loadSavedCues();
    if (!saved) {
      this.cues = buildDefaultCuePoints(result.duration || 300);
    } else {
      this.cues = saved;
    }
    return result.duration;
  }

  public async loadTrackFile(blob: Blob, name: string, persist = true): Promise<number> {
    const el = this.ensureAudioEl();
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
    }
    this.objectUrl = URL.createObjectURL(blob);
    el.src = this.objectUrl;
    el.load();
    this.trackName = name;
    this.trackSource = 'custom';

    const duration = await new Promise<number>((resolve) => {
      const done = () => {
        el.removeEventListener('loadedmetadata', done);
        el.removeEventListener('error', done);
        resolve(Number.isFinite(el.duration) ? el.duration : 0);
      };
      el.addEventListener('loadedmetadata', done);
      el.addEventListener('error', done);
      window.setTimeout(done, 4000);
    });

    this.trackDurationSec = duration > 0 ? Math.round(duration * 10) / 10 : null;
    const saved = loadSavedCues();
    if (!saved) {
      this.cues = buildDefaultCuePoints(duration || 300);
    } else {
      this.cues = saved;
    }

    if (persist && blob instanceof File) {
      void cacheLocalTrack(blob);
    }
    return duration;
  }

  public async clearTrack(): Promise<void> {
    this.stopMusic(true);
    if (this.audioEl) {
      this.audioEl.removeAttribute('src');
      this.audioEl.load();
    }
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
    this.trackName = null;
    this.trackSource = null;
    this.trackDurationSec = null;
    await clearLocalTrackCache();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyVolumes();
  }

  public setRoundMusicMuted(muted: boolean): void {
    this.roundMusicMuted = muted;
    this.applyVolumes();
  }

  public setMusicVolume(v: number): void {
    this.musicVolume = Math.max(0, Math.min(1, v));
    this.applyVolumes();
  }

  public setSfxVolume(v: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, v));
  }

  private getTargetRoundVolume(): number {
    if (this.muted || this.roundMusicMuted) return 0;
    const base = Math.max(0, Math.min(1, this.musicVolume * 0.78));
    return this.roundDucked ? base * 0.3 : base;
  }

  private applyVolumes(): void {
    const target = this.muted ? 0 : this.musicVolume;
    if (this.musicGainNode && this.ctx) {
      this.musicGainNode.gain.cancelScheduledValues(this.ctx.currentTime);
      this.musicGainNode.gain.setTargetAtTime(target, this.ctx.currentTime, 0.05);
    } else if (this.audioEl) {
      this.audioEl.volume = target;
    }
    if (this.roundAudioEl) {
      this.roundAudioEl.volume = this.getTargetRoundVolume();
    }
  }

  public async startRoundLoop(): Promise<boolean> {
    const el = this.ensureRoundAudioEl();
    el.loop = true;
    if (this.roundStopTimer) {
      window.clearTimeout(this.roundStopTimer);
      this.roundStopTimer = null;
    }
    el.volume = this.getTargetRoundVolume();
    if (!el.paused && this.roundLoopPlaying) {
      return true;
    }
    try {
      await el.play();
      this.roundLoopPlaying = true;
      this.playbackBlocked = false;
      return true;
    } catch (err) {
      console.warn('[Audio] Round loop playback blocked or failed:', err);
      this.roundLoopPlaying = false;
      this.playbackBlocked = true;
      return false;
    }
  }

  public stopRoundLoop(immediate = false): void {
    if (this.roundStopTimer) {
      window.clearTimeout(this.roundStopTimer);
      this.roundStopTimer = null;
    }
    if (this.roundDuckTimer) {
      window.clearTimeout(this.roundDuckTimer);
      this.roundDuckTimer = null;
    }
    this.roundDucked = false;
    this.roundLoopPlaying = false;
    if (!this.roundAudioEl) return;
    if (immediate) {
      this.roundAudioEl.pause();
      try {
        this.roundAudioEl.currentTime = 0;
      } catch {
        // ignore
      }
      return;
    }
    const startVol = this.roundAudioEl.volume;
    const steps = 8;
    let step = 0;
    const fade = () => {
      step += 1;
      if (!this.roundAudioEl) return;
      if (step >= steps) {
        this.roundAudioEl.pause();
        try {
          this.roundAudioEl.currentTime = 0;
        } catch {
          // ignore
        }
        this.roundAudioEl.volume = this.getTargetRoundVolume();
        return;
      }
      this.roundAudioEl.volume = Math.max(0, startVol * (1 - step / steps));
      this.roundStopTimer = window.setTimeout(fade, 50);
    };
    fade();
  }

  private duckMusicTemporarily(durationSec = 1.6): void {
    if (this.muted) return;
    if (this.musicGainNode && this.ctx) {
      const now = this.ctx.currentTime;
      const g = this.musicGainNode.gain;
      const full = this.musicVolume;
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(full * 0.25, now + 0.08);
      g.linearRampToValueAtTime(full, now + durationSec);
    }
    if (this.roundAudioEl && !this.roundMusicMuted && this.roundLoopPlaying) {
      this.roundDucked = true;
      this.roundAudioEl.volume = this.getTargetRoundVolume();
      if (this.roundDuckTimer) window.clearTimeout(this.roundDuckTimer);
      this.roundDuckTimer = window.setTimeout(() => {
        this.roundDucked = false;
        if (this.roundAudioEl) {
          this.roundAudioEl.volume = this.getTargetRoundVolume();
        }
      }, durationSec * 1000);
    }
  }

  public async playCueSegment(
    id: TrackCuePoint['id'],
    opts: { offsetSec?: number; fadeInSec?: number; fadeOutSec?: number; maxPlaySec?: number } = {}
  ): Promise<boolean> {
    if (!this.audioEl || !this.trackName || this.muted) return false;
    const cue = this.cues.find((c) => c.id === id);
    if (!cue) return false;

    const start = Math.max(0, cue.startSec + (opts.offsetSec ?? 0));
    const end = this.trackDurationSec ? Math.min(this.trackDurationSec, cue.endSec) : cue.endSec;
    if (start >= end) return false;

    const playDur = opts.maxPlaySec ? Math.min(end - start, opts.maxPlaySec) : end - start;
    const fadeIn = opts.fadeInSec ?? 0.4;
    const fadeOut = opts.fadeOutSec ?? (id === 'intro' ? 2.0 : 1.0);

    this.clearTimers();
    this.ensureContext();
    if (this.ctx?.state === 'suspended') {
      await this.ctx.resume().catch(() => undefined);
    }

    try {
      this.activeSegmentId = id;
      if (this.audioEl.readyState < 1) {
        await new Promise<void>((resolve) => {
          const onReady = () => {
            this.audioEl?.removeEventListener('loadedmetadata', onReady);
            this.audioEl?.removeEventListener('error', onReady);
            resolve();
          };
          this.audioEl?.addEventListener('loadedmetadata', onReady);
          this.audioEl?.addEventListener('error', onReady);
          window.setTimeout(onReady, 3000);
        });
      }
      try {
        this.audioEl.currentTime = start;
      } catch {
        // Ignore seek error if stream is still buffering
      }

      if (this.musicGainNode && this.ctx) {
        const now = this.ctx.currentTime;
        this.musicGainNode.gain.cancelScheduledValues(now);
        this.musicGainNode.gain.setValueAtTime(0.001, now);
        this.musicGainNode.gain.linearRampToValueAtTime(
          this.muted ? 0 : this.musicVolume,
          now + fadeIn
        );
      } else {
        this.audioEl.volume = this.muted ? 0 : this.musicVolume;
      }

      await this.audioEl.play();
      this.playbackBlocked = false;

      // Schedule smooth fade out at segment end
      const fadeStartMs = Math.max(0, (playDur - fadeOut) * 1000);
      this.fadeTimer = window.setTimeout(() => {
        if (this.musicGainNode && this.ctx) {
          const now = this.ctx.currentTime;
          this.musicGainNode.gain.cancelScheduledValues(now);
          this.musicGainNode.gain.setValueAtTime(this.musicGainNode.gain.value, now);
          this.musicGainNode.gain.linearRampToValueAtTime(0.0001, now + fadeOut);
        }
      }, fadeStartMs);

      this.segmentStopTimer = window.setTimeout(() => {
        this.stopMusic(true);
      }, playDur * 1000 + 80);

      return true;
    } catch {
      this.playbackBlocked = true;
      return false;
    }
  }

  public stopMusic(immediate = false): void {
    this.clearTimers();
    this.activeSegmentId = null;
    if (!this.audioEl) return;
    if (immediate || !this.musicGainNode || !this.ctx) {
      this.audioEl.pause();
      if (this.musicGainNode && this.ctx) {
        this.musicGainNode.gain.setValueAtTime(this.muted ? 0 : this.musicVolume, this.ctx.currentTime);
      }
      return;
    }
    const now = this.ctx.currentTime;
    this.musicGainNode.gain.cancelScheduledValues(now);
    this.musicGainNode.gain.setValueAtTime(this.musicGainNode.gain.value, now);
    this.musicGainNode.gain.linearRampToValueAtTime(0.0001, now + 0.35);
    window.setTimeout(() => {
      this.audioEl?.pause();
      if (this.musicGainNode && this.ctx) {
        this.musicGainNode.gain.setValueAtTime(this.muted ? 0 : this.musicVolume, this.ctx.currentTime);
      }
    }, 380);
  }

  public pauseMusic(): void {
    this.clearTimers();
    this.audioEl?.pause();
  }

  public stopAll(): void {
    this.stopMusic(true);
    this.stopRoundLoop(true);
  }

  private clearTimers(): void {
    if (this.fadeTimer) {
      window.clearTimeout(this.fadeTimer);
      this.fadeTimer = null;
    }
    if (this.segmentStopTimer) {
      window.clearTimeout(this.segmentStopTimer);
      this.segmentStopTimer = null;
    }
  }

  // =====================================
  // BRIEF NON-MUSICAL WEB AUDIO SFX
  // =====================================

  private getSfxOut(): { ctx: AudioContext; gain: GainNode } | null {
    if (this.muted || !this.enabled || this.sfxVolume <= 0) return null;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return null;
    const g = ctx.createGain();
    g.gain.value = this.sfxVolume;
    g.connect(ctx.destination);
    return { ctx, gain: g };
  }

  public playOpeningBell(): void {
    const out = this.getSfxOut();
    if (!out) return;
    this.duckMusicTemporarily(1.5);
    const { ctx, gain } = out;
    const t = ctx.currentTime;
    [
      { ratio: 1.0, amp: 0.36, dur: 1.8 },
      { ratio: 2.0, amp: 0.18, dur: 1.2 },
      { ratio: 2.756, amp: 0.12, dur: 0.9 },
    ].forEach((p) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(660 * p.ratio, t);
      const pg = ctx.createGain();
      pg.gain.setValueAtTime(0.0001, t);
      pg.gain.linearRampToValueAtTime(p.amp, t + 0.008);
      pg.gain.exponentialRampToValueAtTime(0.0005, t + p.dur);
      o.connect(pg);
      pg.connect(gain);
      o.start(t);
      o.stop(t + p.dur + 0.05);
    });
  }

  public playClosingBell(): void {
    const out = this.getSfxOut();
    if (!out) return;
    this.duckMusicTemporarily(1.8);
    const { ctx, gain } = out;
    const t = ctx.currentTime;
    [0, 0.28].forEach((offset) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(440, t + offset);
      const pg = ctx.createGain();
      pg.gain.setValueAtTime(0.0001, t + offset);
      pg.gain.linearRampToValueAtTime(0.32, t + offset + 0.01);
      pg.gain.exponentialRampToValueAtTime(0.0005, t + offset + 1.4);
      o.connect(pg);
      pg.connect(gain);
      o.start(t + offset);
      o.stop(t + offset + 1.45);
    });
  }

  public playStoneRevealSfx(stoneId: InfinityStoneId): void {
    // Power Stone (Round 1) uses ONLY the uploaded intro music until the opening bell!
    if (stoneId === 'power') return;
    const out = this.getSfxOut();
    if (!out) return;
    this.duckMusicTemporarily(2.2);
    const { ctx, gain } = out;
    const t = ctx.currentTime;

    if (stoneId === 'space') {
      // Short spatial whoosh
      const src = ctx.createBufferSource();
      src.buffer = createNoiseBuffer(ctx, 1.4);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(220, t);
      filter.frequency.exponentialRampToValueAtTime(2200, t + 0.55);
      filter.frequency.exponentialRampToValueAtTime(180, t + 1.3);
      filter.Q.value = 2.4;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.45, t + 0.45);
      g.gain.exponentialRampToValueAtTime(0.001, t + 1.35);
      src.connect(filter);
      filter.connect(g);
      g.connect(gain);
      src.start(t);
      src.stop(t + 1.4);
    } else if (stoneId === 'reality') {
      // Brief digital fracture (short gated noise crackles)
      [0, 0.11, 0.23, 0.39].forEach((offset, i) => {
        const src = ctx.createBufferSource();
        src.buffer = createNoiseBuffer(ctx, 0.08);
        const filter = ctx.createBiquadFilter();
        filter.type = 'highpass';
        filter.frequency.value = 1800 + i * 700;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.28, t + offset);
        g.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.07);
        src.connect(filter);
        filter.connect(g);
        g.connect(gain);
        src.start(t + offset);
        src.stop(t + offset + 0.08);
      });
    } else if (stoneId === 'soul') {
      // Two soft heartbeats
      [0, 0.42].forEach((offset, i) => {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(i === 0 ? 78 : 66, t + offset);
        o.frequency.exponentialRampToValueAtTime(34, t + offset + 0.26);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, t + offset);
        g.gain.linearRampToValueAtTime(i === 0 ? 0.55 : 0.42, t + offset + 0.025);
        g.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.32);
        o.connect(g);
        g.connect(gain);
        o.start(t + offset);
        o.stop(t + offset + 0.35);
      });
    } else if (stoneId === 'time') {
      // Reversed ticks followed by mechanical lock click
      for (let i = 0; i < 6; i += 1) {
        const offset = i * 0.14;
        const o = ctx.createOscillator();
        o.type = 'square';
        o.frequency.setValueAtTime(920 - i * 80, t + offset);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, t + offset);
        g.gain.exponentialRampToValueAtTime(0.14, t + offset + 0.06);
        g.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.075);
        o.connect(g);
        g.connect(gain);
        o.start(t + offset);
        o.stop(t + offset + 0.09);
      }
      // Lock click
      const click = ctx.createBufferSource();
      click.buffer = createNoiseBuffer(ctx, 0.05);
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.35, t + 1.0);
      cg.gain.exponentialRampToValueAtTime(0.001, t + 1.045);
      click.connect(cg);
      cg.connect(gain);
      click.start(t + 1.0);
      click.stop(t + 1.05);
    } else if (stoneId === 'mind') {
      // Rising non-musical shimmer
      const src = ctx.createBufferSource();
      src.buffer = createNoiseBuffer(ctx, 1.8);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 6;
      filter.frequency.setValueAtTime(600, t);
      filter.frequency.exponentialRampToValueAtTime(4800, t + 1.6);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.28, t + 0.9);
      g.gain.exponentialRampToValueAtTime(0.001, t + 1.75);
      src.connect(filter);
      filter.connect(g);
      g.connect(gain);
      src.start(t);
      src.stop(t + 1.8);
    }
  }

  public playFingerSnap(): void {
    const out = this.getSfxOut();
    if (!out) return;
    const { ctx, gain } = out;
    const t = ctx.currentTime;

    // Crisp transient finger snap crack
    const crack = ctx.createBufferSource();
    crack.buffer = createNoiseBuffer(ctx, 0.09);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2400, t);
    bp.Q.value = 1.9;
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.95, t);
    cg.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
    crack.connect(bp);
    bp.connect(cg);
    cg.connect(gain);
    crack.start(t);
    crack.stop(t + 0.09);

    // Subtle skin resonance pop
    const pop = ctx.createOscillator();
    pop.type = 'triangle';
    pop.frequency.setValueAtTime(460, t);
    pop.frequency.exponentialRampToValueAtTime(140, t + 0.06);
    const pg = ctx.createGain();
    pg.gain.setValueAtTime(0.45, t);
    pg.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
    pop.connect(pg);
    pg.connect(gain);
    pop.start(t);
    pop.stop(t + 0.07);
  }

  public playNewsAlert(major = false): void {
    const out = this.getSfxOut();
    if (!out) return;
    this.duckMusicTemporarily(0.9);
    const { ctx, gain } = out;
    const t = ctx.currentTime;
    const freqs = major ? [880, 1174.66] : [740];
    freqs.forEach((f, idx) => {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(f, t + idx * 0.12);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t + idx * 0.12);
      g.gain.linearRampToValueAtTime(major ? 0.22 : 0.14, t + idx * 0.12 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0008, t + idx * 0.12 + 0.35);
      o.connect(g);
      g.connect(gain);
      o.start(t + idx * 0.12);
      o.stop(t + idx * 0.12 + 0.4);
    });
  }

  public playSoftTick(): void {
    const out = this.getSfxOut();
    if (!out) return;
    const { ctx, gain } = out;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(1100, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.08, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.06);
    o.connect(g);
    g.connect(gain);
    o.start(t);
    o.stop(t + 0.065);
  }

  public playSoundTest(): void {
    this.playOpeningBell();
  }
}

export const projectorAudio = new ProjectorAudioManager();
