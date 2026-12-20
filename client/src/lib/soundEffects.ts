// Pure Web Audio API synthesizer for Vittaksh 2026 Infinity War Edition
// Zero external MP3 dependencies — works 100% offline on any projector browser.

let sharedCtx: AudioContext | null = null;
let audioUnlocked = false;

export function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedCtx) {
    sharedCtx = new AudioCtx();
  }
  return sharedCtx;
}

export async function unlockAudio(): Promise<boolean> {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    // Tiny silent pulse to guarantee iOS/Chrome unlock
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.02);
    audioUnlocked = true;
    return true;
  } catch {
    return false;
  }
}

export function isAudioUnlocked(): boolean {
  return audioUnlocked && sharedCtx?.state === 'running';
}

function createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * durationSec);
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

export interface IntroAudioHandle {
  stop: () => void;
}

/**
 * Plays a synchronized ~11.2-second Infinity War-inspired cinematic intro soundtrack:
 * - 0.0–2.0s: Deep cosmic sub-bass rumble & shimmer
 * - 1.8–4.8s: 6 ascending crystalline Infinity Stone lock-in chimes
 * - 4.9–6.2s: Tension riser / brass braam swell
 * - 6.2s:     Massive convergence impact boom (Title Reveal)
 * - 7.7–9.4s: 5 crisp stock roll-call lock ticks
 * - 9.7s:     Resonant Opening Bell chime
 */
export function playCinematicIntroAudio(muted = false): IntroAudioHandle {
  if (muted) {
    return { stop: () => undefined };
  }
  const ctx = getAudioContext();
  if (!ctx) {
    return { stop: () => undefined };
  }
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => undefined);
  }

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.75, ctx.currentTime);
  master.connect(ctx.destination);

  const now = ctx.currentTime;
  const activeNodes: AudioNode[] = [];

  const track = <T extends AudioNode>(node: T): T => {
    activeNodes.push(node);
    return node;
  };

  // --- 1. Deep Cosmic Sub Drone (0.0s -> 6.4s) ---
  const droneFilter = track(ctx.createBiquadFilter());
  droneFilter.type = 'lowpass';
  droneFilter.frequency.setValueAtTime(75, now);
  droneFilter.frequency.exponentialRampToValueAtTime(220, now + 5.8);
  droneFilter.frequency.exponentialRampToValueAtTime(90, now + 6.5);
  droneFilter.connect(master);

  const droneGain = track(ctx.createGain());
  droneGain.gain.setValueAtTime(0.001, now);
  droneGain.gain.linearRampToValueAtTime(0.28, now + 1.4);
  droneGain.gain.linearRampToValueAtTime(0.38, now + 5.8);
  droneGain.gain.exponentialRampToValueAtTime(0.001, now + 6.6);
  droneGain.connect(droneFilter);

  for (const freq of [43.65, 43.95, 65.41]) {
    const osc = track(ctx.createOscillator());
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.linearRampToValueAtTime(freq * 1.12, now + 6.1);
    osc.connect(droneGain);
    osc.start(now);
    osc.stop(now + 6.8);
  }

  // Subtle cosmic air shimmer
  const noiseSrc = track(ctx.createBufferSource());
  noiseSrc.buffer = createNoiseBuffer(ctx, 6.6);
  const noiseFilter = track(ctx.createBiquadFilter());
  noiseFilter.type = 'bandpass';
  noiseFilter.frequency.setValueAtTime(420, now);
  noiseFilter.frequency.exponentialRampToValueAtTime(1900, now + 6.0);
  noiseFilter.Q.value = 1.6;
  const noiseGain = track(ctx.createGain());
  noiseGain.gain.setValueAtTime(0.001, now);
  noiseGain.gain.linearRampToValueAtTime(0.045, now + 2.0);
  noiseGain.gain.linearRampToValueAtTime(0.11, now + 5.9);
  noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 6.4);
  noiseSrc.connect(noiseFilter);
  noiseFilter.connect(noiseGain);
  noiseGain.connect(master);
  noiseSrc.start(now);
  noiseSrc.stop(now + 6.5);

  // --- 2. Six Infinity Stone Chimes (1.8s -> 4.8s) ---
  const stoneNotes = [
    { t: 1.85, f: 293.66 }, // Space (D4)
    { t: 2.38, f: 349.23 }, // Mind (F4)
    { t: 2.91, f: 440.0 }, // Reality (A4)
    { t: 3.44, f: 523.25 }, // Power (C5)
    { t: 3.97, f: 659.25 }, // Time (E5)
    { t: 4.5, f: 783.99 }, // Soul (G5)
  ];

  for (const note of stoneNotes) {
    const t0 = now + note.t;
    const g = track(ctx.createGain());
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.18, t0 + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + 1.15);
    g.connect(master);

    const osc1 = track(ctx.createOscillator());
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(note.f, t0);
    osc1.connect(g);
    osc1.start(t0);
    osc1.stop(t0 + 1.2);

    const osc2 = track(ctx.createOscillator());
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(note.f * 2, t0);
    const g2 = track(ctx.createGain());
    g2.gain.value = 0.25;
    osc2.connect(g2);
    g2.connect(g);
    osc2.start(t0);
    osc2.stop(t0 + 1.0);
  }

  // --- 3. Convergence Riser (4.95s -> 6.18s) ---
  const riserOsc = track(ctx.createOscillator());
  riserOsc.type = 'sawtooth';
  riserOsc.frequency.setValueAtTime(110, now + 4.95);
  riserOsc.frequency.exponentialRampToValueAtTime(520, now + 6.18);
  const riserFilter = track(ctx.createBiquadFilter());
  riserFilter.type = 'lowpass';
  riserFilter.frequency.setValueAtTime(300, now + 4.95);
  riserFilter.frequency.exponentialRampToValueAtTime(4200, now + 6.18);
  const riserGain = track(ctx.createGain());
  riserGain.gain.setValueAtTime(0.001, now + 4.95);
  riserGain.gain.exponentialRampToValueAtTime(0.26, now + 6.16);
  riserGain.gain.exponentialRampToValueAtTime(0.001, now + 6.26);
  riserOsc.connect(riserFilter);
  riserFilter.connect(riserGain);
  riserGain.connect(master);
  riserOsc.start(now + 4.95);
  riserOsc.stop(now + 6.3);

  // --- 4. Title Reveal Sub Impact Boom (6.2s) ---
  const boomT = now + 6.2;
  const boomOsc = track(ctx.createOscillator());
  boomOsc.type = 'sine';
  boomOsc.frequency.setValueAtTime(135, boomT);
  boomOsc.frequency.exponentialRampToValueAtTime(32, boomT + 1.1);
  const boomGain = track(ctx.createGain());
  boomGain.gain.setValueAtTime(0.001, boomT);
  boomGain.gain.linearRampToValueAtTime(0.65, boomT + 0.02);
  boomGain.gain.exponentialRampToValueAtTime(0.001, boomT + 2.2);
  boomOsc.connect(boomGain);
  boomGain.connect(master);
  boomOsc.start(boomT);
  boomOsc.stop(boomT + 2.3);

  // Metallic shimmer burst at impact
  const hitNoise = track(ctx.createBufferSource());
  hitNoise.buffer = createNoiseBuffer(ctx, 1.4);
  const hitFilter = track(ctx.createBiquadFilter());
  hitFilter.type = 'lowpass';
  hitFilter.frequency.setValueAtTime(3200, boomT);
  hitFilter.frequency.exponentialRampToValueAtTime(180, boomT + 1.2);
  const hitGain = track(ctx.createGain());
  hitGain.gain.setValueAtTime(0.32, boomT);
  hitGain.gain.exponentialRampToValueAtTime(0.001, boomT + 1.3);
  hitNoise.connect(hitFilter);
  hitFilter.connect(hitGain);
  hitGain.connect(master);
  hitNoise.start(boomT);
  hitNoise.stop(boomT + 1.35);

  // Cinematic low brass chord pad for title hold (6.2s -> 9.6s)
  const chordGain = track(ctx.createGain());
  chordGain.gain.setValueAtTime(0.001, boomT);
  chordGain.gain.linearRampToValueAtTime(0.14, boomT + 0.25);
  chordGain.gain.exponentialRampToValueAtTime(0.001, boomT + 3.5);
  const chordFilter = track(ctx.createBiquadFilter());
  chordFilter.type = 'lowpass';
  chordFilter.frequency.value = 680;
  chordFilter.connect(master);
  chordGain.connect(chordFilter);

  for (const f of [146.83, 220.0, 293.66, 349.23]) {
    const c = track(ctx.createOscillator());
    c.type = 'sawtooth';
    c.frequency.setValueAtTime(f, boomT);
    c.connect(chordGain);
    c.start(boomT);
    c.stop(boomT + 3.6);
  }

  // --- 5. Five Stock Roll-Call Lock Ticks (7.7s -> 9.1s) ---
  for (let i = 0; i < 5; i += 1) {
    const t0 = now + 7.7 + i * 0.3;
    const tickOsc = track(ctx.createOscillator());
    tickOsc.type = 'triangle';
    tickOsc.frequency.setValueAtTime(880 + i * 110, t0);
    const tickGain = track(ctx.createGain());
    tickGain.gain.setValueAtTime(0.001, t0);
    tickGain.gain.linearRampToValueAtTime(0.09, t0 + 0.01);
    tickGain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.14);
    tickOsc.connect(tickGain);
    tickGain.connect(master);
    tickOsc.start(t0);
    tickOsc.stop(t0 + 0.16);
  }

  // --- 6. Opening Bell / Golden Exchange Gong (9.65s) ---
  const bellT = now + 9.65;
  const bellPartials = [
    { ratio: 1.0, amp: 0.24, dur: 2.0 },
    { ratio: 2.0, amp: 0.14, dur: 1.4 },
    { ratio: 2.756, amp: 0.09, dur: 1.1 },
    { ratio: 4.07, amp: 0.05, dur: 0.7 },
  ];
  for (const p of bellPartials) {
    const bOsc = track(ctx.createOscillator());
    bOsc.type = 'sine';
    bOsc.frequency.setValueAtTime(587.33 * p.ratio, bellT); // D5 bell
    const bGain = track(ctx.createGain());
    bGain.gain.setValueAtTime(0.0001, bellT);
    bGain.gain.linearRampToValueAtTime(p.amp, bellT + 0.008);
    bGain.gain.exponentialRampToValueAtTime(0.0005, bellT + p.dur);
    bOsc.connect(bGain);
    bGain.connect(master);
    bOsc.start(bellT);
    bOsc.stop(bellT + p.dur + 0.05);
  }

  let stopped = false;
  return {
    stop: () => {
      if (stopped) return;
      stopped = true;
      try {
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setValueAtTime(master.gain.value, ctx.currentTime);
        master.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.15);
        window.setTimeout(() => {
          master.disconnect();
        }, 200);
      } catch {
        // ignore audio teardown errors
      }
    },
  };
}

export function playBreakingNewsChime(muted = false): void {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx || ctx.state !== 'running') return;
  const now = ctx.currentTime;
  const notes = [
    { t: 0, f: 783.99 },
    { t: 0.14, f: 1046.5 },
  ];
  for (const n of notes) {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(n.f, now + n.t);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now + n.t);
    gain.gain.linearRampToValueAtTime(0.14, now + n.t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + n.t + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + n.t);
    osc.stop(now + n.t + 0.5);
  }
}
