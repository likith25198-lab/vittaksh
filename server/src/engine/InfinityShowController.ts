import crypto from 'crypto';
import type { Server as SocketIOServer } from 'socket.io';
import { db } from '../db/store.js';
import { STOCK_SYMBOLS } from '../db/seed.js';
import {
  INFINITY_STONES,
  type AudioReadinessReport,
  type InfinityPhase,
  type InfinityShowDoc,
  type InfinityStoneId,
  type RehearsalState,
  type RoundSnapshot,
  type RoundStockResult,
  type ShowCue,
} from '../infinityTypes.js';
import type { StockConfigDoc, StockSymbol } from '../types.js';

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function computeRoundResults(
  stocks: Array<{ symbol: StockSymbol; name: string; currentPrice: number }>,
  openingPrices: Record<StockSymbol, number>
): {
  results: RoundStockResult[];
  strongest: RoundStockResult[];
  weakest: RoundStockResult[];
  isAllFlat: boolean;
} {
  const results: RoundStockResult[] = stocks.map((s) => {
    const open = round2(openingPrices[s.symbol] ?? s.currentPrice);
    const close = round2(s.currentPrice);
    const change = round2(close - open);
    const percentChange = open > 0 ? round2((change / open) * 100) : 0;
    return {
      symbol: s.symbol,
      name: s.name,
      openingPrice: open,
      closingPrice: close,
      change,
      percentChange,
    };
  });

  const maxPct = Math.max(...results.map((r) => r.percentChange));
  const minPct = Math.min(...results.map((r) => r.percentChange));
  const isAllFlat = results.every((r) => Math.abs(r.percentChange) < 0.005);

  const strongest = results.filter((r) => Math.abs(r.percentChange - maxPct) < 0.005);
  const weakest = results.filter((r) => Math.abs(r.percentChange - minPct) < 0.005);

  return { results, strongest, weakest, isAllFlat };
}

export interface EngineCallbacks {
  getStocks: () => StockConfigDoc[];
  getSessionId: () => string;
  getSessionStatus: () => string;
  getSessionDurationSec: () => number;
  getSessionRemainingSec: () => number;
  openRoundMarket: (
    round: number,
    carryForwardPrices: Record<StockSymbol, number> | null,
    defaultDurationSec: number,
    actor: string
  ) => Promise<void>;
  prepareRoundMarket: (
    round: number,
    carryForwardPrices: Record<StockSymbol, number> | null,
    durationSec: number,
    actor: string
  ) => Promise<void>;
  setCurrentRoundDuration: (durationSec: number, actor: string) => Promise<void>;
  pauseRoundMarket: (actor: string) => Promise<void>;
  resumeRoundMarket: (actor: string) => Promise<void>;
  closeRoundMarket: (actor: string) => Promise<void>;
  broadcastState: () => void;
  logActivity: (
    actor: string,
    category: 'session' | 'price' | 'mode' | 'news' | 'scenario' | 'auth' | 'settings',
    action: string,
    details: string,
    metadata?: Record<string, unknown>
  ) => Promise<void>;
}

const DEFAULT_SHOW_ID = 'live-show-state';

export class InfinityShowController {
  private io: SocketIOServer | null = null;
  private cb!: EngineCallbacks;
  private state!: InfinityShowDoc;
  private timer: NodeJS.Timeout | null = null;
  private transitionLock = false;
  private clockNow: () => number = () => Date.now();

  // Connected projector tracking & audio readiness reports
  private projectors: Map<string, AudioReadinessReport> = new Map();

  // Isolated accelerated Rehearsal Sandbox (never mutates live competition state!)
  private rehearsal: RehearsalState | null = null;
  private rehearsalTimer: NodeJS.Timeout | null = null;

  public async init(io: SocketIOServer, callbacks: EngineCallbacks): Promise<void> {
    this.io = io;
    this.cb = callbacks;
    const saved = await db.showStates.findById(DEFAULT_SHOW_ID);
    if (saved) {
      this.state = saved;
      if (!this.state.roundDurationSec || this.state.roundDurationSec < 60) {
        this.state.roundDurationSec = 600;
      }
      if (this.state.stagedRound === undefined) {
        this.state.stagedRound = null;
      }
      if (this.state.roundMusicMutedByHost === undefined) {
        this.state.roundMusicMutedByHost = false;
      }
    } else {
      this.state = this.createInitialState();
      await db.showStates.upsert(this.state);
    }
    this.startLoop();
  }

  // Test hook allowing deterministic controlled clock testing
  public setClockForTesting(nowFn: () => number): void {
    this.clockNow = nowFn;
  }

  private createInitialState(): InfinityShowDoc {
    const nowIso = new Date(this.clockNow()).toISOString();
    return {
      id: DEFAULT_SHOW_ID,
      enabled: true,
      phase: 'standby',
      currentRound: 0,
      acquiredStones: [],
      activeStoneId: null,
      nextStoneId: 'power',
      phaseStartedAt: nowIso,
      phaseEndsAt: null,
      phaseDurationSec: 90,
      phaseRemainingSec: 90,
      paused: false,
      pausedAt: null,
      intermissionDefaultSec: 90,
      intermissionAutoCountdown: false,
      roundDurationSec: 600, // 10 minutes default for every round
      stagedRound: null,
      revealDurationSec: 7,
      introDurationSec: 90, // 1 minute 30 seconds default intro
      snapDurationSec: 14,
      snapCompletedAt: null,
      lowMotion: false,
      lastCue: null,
      cueHistory: [],
      openingBellRoundIds: [],
      closingBellRoundIds: [],
      eventOpeningPrices: null,
      roundOpeningPrices: null,
      roundSnapshots: [],
      finalEventResults: null,
      mutedByHost: false,
      roundMusicMutedByHost: false,
      lastTransitionId: null,
      updatedAt: nowIso,
    };
  }

  private startLoop(): void {
    this.stopLoop();
    this.timer = setInterval(() => {
      void this.tick().catch((err) => {
        console.error('[Infinity] Tick error:', err);
        this.transitionLock = false;
      });
    }, 250);
  }

  public stopLoop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.rehearsalTimer) {
      clearInterval(this.rehearsalTimer);
      this.rehearsalTimer = null;
    }
  }

  private issueCue(
    type: ShowCue['type'],
    extra: Partial<Pick<ShowCue, 'round' | 'stoneId' | 'major' | 'payload'>> = {}
  ): ShowCue {
    const cue: ShowCue = {
      id: `cue-${type}-${extra.round ?? 'x'}-${crypto.randomUUID().slice(0, 8)}`,
      type,
      issuedAt: new Date(this.clockNow()).toISOString(),
      ...extra,
    };
    this.state.lastCue = cue;
    this.state.cueHistory = [...this.state.cueHistory.slice(-49), cue.id];
    this.io?.to('public').emit('infinity:cue', cue);
    this.io?.to('host').emit('infinity:cue', cue);
    return cue;
  }

  private async persistAndEmit(): Promise<void> {
    this.state.updatedAt = new Date(this.clockNow()).toISOString();
    await db.showStates.upsert(this.state);
    const snapshot = this.getPublicState();
    this.io?.to('public').emit('infinity:state', snapshot);
    this.io?.to('host').emit('infinity:host', this.getHostInfo());
    this.cb.broadcastState();
  }

  public getDerivedRemainingSec(): number {
    if (this.state.paused || !this.state.phaseEndsAt) {
      return Math.max(0, this.state.phaseRemainingSec);
    }
    const endMs = Date.parse(this.state.phaseEndsAt);
    return Math.max(0, (endMs - this.clockNow()) / 1000);
  }

  public getPublicState(): InfinityShowDoc {
    return {
      ...structuredClone(this.state),
      phaseRemainingSec: Math.round(this.getDerivedRemainingSec() * 10) / 10,
    };
  }

  public getRehearsalState(): RehearsalState | null {
    return this.rehearsal ? structuredClone(this.rehearsal) : null;
  }

  public getHostInfo() {
    const projectorList = Array.from(this.projectors.values());
    return {
      show: this.getPublicState(),
      projectorCount: projectorList.length,
      projectors: projectorList,
      rehearsal: this.getRehearsalState(),
    };
  }

  // Projector connection & audio readiness tracking
  public registerProjector(clientId: string, report?: Partial<AudioReadinessReport>): void {
    const prev = this.projectors.get(clientId);
    const merged: AudioReadinessReport = {
      clientId,
      label: report?.label ?? prev?.label ?? 'Projector Display',
      enabled: report?.enabled ?? prev?.enabled ?? false,
      trackLoaded: report?.trackLoaded ?? prev?.trackLoaded ?? false,
      trackName: report?.trackName !== undefined ? report.trackName : prev?.trackName ?? null,
      trackDurationSec:
        report?.trackDurationSec !== undefined
          ? report.trackDurationSec
          : prev?.trackDurationSec ?? null,
      shortTrackWarning: report?.shortTrackWarning ?? prev?.shortTrackWarning ?? false,
      muted: report?.muted ?? prev?.muted ?? false,
      uploadedOnly: report?.uploadedOnly ?? prev?.uploadedOnly ?? false,
      musicVolume: report?.musicVolume ?? prev?.musicVolume ?? 0.75,
      sfxVolume: report?.sfxVolume ?? prev?.sfxVolume ?? 0.85,
      needsReselect: report?.needsReselect ?? prev?.needsReselect ?? false,
      playbackBlocked: report?.playbackBlocked ?? prev?.playbackBlocked ?? false,
      updatedAt: new Date(this.clockNow()).toISOString(),
    };
    this.projectors.set(clientId, merged);
    this.io?.to('host').emit('infinity:projectors', {
      projectorCount: this.projectors.size,
      projectors: Array.from(this.projectors.values()),
    });
  }

  public unregisterProjector(clientId: string): void {
    this.projectors.delete(clientId);
    this.io?.to('host').emit('infinity:projectors', {
      projectorCount: this.projectors.size,
      projectors: Array.from(this.projectors.values()),
    });
  }

  // Authoritative server clock progression
  public async tick(): Promise<void> {
    if (this.transitionLock || !this.state.enabled || this.state.paused) return;

    const nowMs = this.clockNow();

    // Update live derived remaining
    if (this.state.phaseEndsAt) {
      const rem = (Date.parse(this.state.phaseEndsAt) - nowMs) / 1000;
      this.state.phaseRemainingSec = Math.max(0, rem);

      // Phase-specific transitions strictly driven by server clock
      if (this.state.phase === 'intro') {
        // Inside final 7 seconds of the 180s intro: focus Power Stone WITHOUT adding extra seconds!
        if (rem <= this.state.revealDurationSec && this.state.activeStoneId !== 'power') {
          this.state.activeStoneId = 'power';
          await this.persistAndEmit();
        }
        if (rem <= 0) {
          await this.finishOpeningAndStartRound(1, 'scheduler');
        }
      } else if (this.state.phase === 'intermission') {
        const nextRound = Math.min(6, this.state.currentRound + 1);
        const nextMeta = INFINITY_STONES[nextRound - 1];
        // For scheduled break countdowns, reveal happens INSIDE the final 7 seconds of the break!
        if (rem <= this.state.revealDurationSec) {
          await this.beginRevealPhase(nextRound, rem, 'scheduler');
        } else if (nextMeta && this.state.nextStoneId !== nextMeta.id) {
          this.state.nextStoneId = nextMeta.id;
          await this.persistAndEmit();
        }
      } else if (this.state.phase === 'reveal') {
        if (rem <= 0) {
          const targetRound = Math.max(1, Math.min(6, this.state.currentRound + 1));
          const roundToOpen = this.state.currentRound === 0 ? 1 : targetRound;
          await this.finishOpeningAndStartRound(roundToOpen, 'scheduler');
        }
      } else if (this.state.phase === 'snap') {
        if (rem <= 0) {
          await this.completeSnapToResults('scheduler');
        }
      }
    }
  }

  private async beginRevealPhase(
    round: number,
    durationSec: number,
    actor: string
  ): Promise<void> {
    if (this.transitionLock) return;
    this.transitionLock = true;
    try {
      const stone = INFINITY_STONES[round - 1];
      if (!stone) return;
      const nowMs = this.clockNow();
      const dur = Math.max(0.5, durationSec);
      this.state.phase = 'reveal';
      this.state.activeStoneId = stone.id;
      this.state.nextStoneId = stone.id;
      this.state.phaseStartedAt = new Date(nowMs).toISOString();
      this.state.phaseEndsAt = new Date(nowMs + dur * 1000).toISOString();
      this.state.phaseDurationSec = dur;
      this.state.phaseRemainingSec = dur;
      this.state.paused = false;
      this.state.pausedAt = null;
      this.issueCue('stone_reveal', { round, stoneId: stone.id, major: true });
      await this.cb.logActivity(
        actor,
        'session',
        `Stone reveal: ${stone.name} (Round ${round}/6)`,
        `Started ${dur.toFixed(1)}s reveal animation`
      );
      await this.persistAndEmit();
    } finally {
      this.transitionLock = false;
    }
  }

  private async finishOpeningAndStartRound(round: number, actor: string): Promise<void> {
    if (this.transitionLock) return;
    this.transitionLock = true;
    try {
      // Idempotency guard against duplicate openings from repeated clicks / ticks
      if (this.state.phase === 'trading' && this.state.currentRound === round) {
        return;
      }

      const stone = INFINITY_STONES[round - 1];
      if (!stone) return;
      const stocks = this.cb.getStocks();
      const nowIso = new Date(this.clockNow()).toISOString();

      // Snapshot Round 1 event opening prices once permanently
      const currentPriceMap = Object.fromEntries(
        stocks.map((s) => [s.symbol, round2(s.currentPrice)])
      ) as Record<StockSymbol, number>;

      if (round === 1 && !this.state.eventOpeningPrices) {
        this.state.eventOpeningPrices = { ...currentPriceMap };
      }

      // Carry forward closing prices of previous round into this round's opening snapshot
      const prevSnap = this.state.roundSnapshots.find((sn) => sn.round === round - 1);
      const carryForwardPrices =
        round > 1 && prevSnap ? { ...prevSnap.closingPrices } : round === 1 ? currentPriceMap : null;

      this.state.roundOpeningPrices = carryForwardPrices
        ? { ...carryForwardPrices }
        : { ...currentPriceMap };

      this.state.enabled = true;
      this.state.phase = 'trading';
      this.state.currentRound = round;
      this.state.stagedRound = null;
      if (!this.state.acquiredStones.includes(stone.id)) {
        this.state.acquiredStones = [...this.state.acquiredStones, stone.id];
      }
      this.state.activeStoneId = stone.id;
      this.state.nextStoneId = INFINITY_STONES[round]?.id ?? null;
      this.state.phaseStartedAt = nowIso;
      this.state.phaseEndsAt = null;
      const roundDur = Math.max(60, Math.round(this.state.roundDurationSec || 600));
      this.state.phaseDurationSec = roundDur;
      this.state.phaseRemainingSec = roundDur;
      this.state.paused = false;
      this.state.pausedAt = null;

      // Open the underlying trading market with its FULL 10-min (or configured) duration
      await this.cb.openRoundMarket(round, carryForwardPrices, roundDur, actor);

      // Ring opening bell ONCE per round
      if (!this.state.openingBellRoundIds.includes(round)) {
        this.state.openingBellRoundIds = [...this.state.openingBellRoundIds, round];
        this.issueCue('opening_bell', { round, stoneId: stone.id, major: true });
      }

      await this.cb.logActivity(
        actor,
        'session',
        `Opened Round ${round}/6 (${stone.name} Stone)`,
        `Started full trading duration; prices carried forward`
      );
      await this.persistAndEmit();
    } finally {
      this.transitionLock = false;
    }
  }

  // Called by MarketEngine whenever a round closes (timer hits 0 or manual close)
  public async onMarketClosed(actor: string): Promise<void> {
    if (!this.state.enabled || this.state.phase === 'standby' || this.state.phase === 'results' || this.state.phase === 'snap') {
      return;
    }
    const round = Math.max(1, Math.min(6, this.state.currentRound || 1));
    const stone = INFINITY_STONES[round - 1];
    const nowIso = new Date(this.clockNow()).toISOString();
    const stocks = this.cb.getStocks();

    const openingPrices: Record<StockSymbol, number> =
      this.state.roundOpeningPrices ??
      (Object.fromEntries(stocks.map((s) => [s.symbol, round2(s.openingPrice)])) as Record<
        StockSymbol,
        number
      >);

    const closingPrices = Object.fromEntries(
      stocks.map((s) => [s.symbol, round2(s.currentPrice)])
    ) as Record<StockSymbol, number>;

    const calc = computeRoundResults(stocks, openingPrices);

    // Save immutable round snapshot (overwrite only if same round wasn't already sealed)
    if (!this.state.roundSnapshots.some((sn) => sn.round === round)) {
      const snap: RoundSnapshot = {
        round,
        stoneId: stone.id,
        stoneName: stone.name,
        sessionId: this.cb.getSessionId(),
        openedAt: this.state.phaseStartedAt ?? nowIso,
        closedAt: nowIso,
        openingPrices,
        closingPrices,
        stocks: calc.results,
        strongest: calc.strongest,
        weakest: calc.weakest,
        isAllFlat: calc.isAllFlat,
      };
      this.state.roundSnapshots = [...this.state.roundSnapshots, snap].sort(
        (a, b) => a.round - b.round
      );
    }

    // Ring closing bell ONCE per round
    if (!this.state.closingBellRoundIds.includes(round)) {
      this.state.closingBellRoundIds = [...this.state.closingBellRoundIds, round];
      this.issueCue('closing_bell', { round, stoneId: stone.id, major: true });
    }

    this.state.paused = false;
    this.state.pausedAt = null;
    this.state.stagedRound = null;
    this.state.phaseStartedAt = nowIso;
    this.state.phaseEndsAt = null;

    if (round >= 6) {
      // Round 6 complete: compute final event results but HOLD with all 6 stones lit until Trigger Snap!
      const eventOpen = this.state.eventOpeningPrices ?? openingPrices;
      const finalCalc = computeRoundResults(stocks, eventOpen);
      this.state.finalEventResults = {
        completedAt: nowIso,
        stocks: finalCalc.results,
        strongest: finalCalc.strongest,
        weakest: finalCalc.weakest,
        isAllFlat: finalCalc.isAllFlat,
      };
      this.state.phase = 'post_round_6';
      this.state.nextStoneId = null;
      this.state.phaseDurationSec = 0;
      this.state.phaseRemainingSec = 0;
      await this.cb.logActivity(
        actor,
        'session',
        'Round 6 complete — Awaiting Trigger Snap',
        'All 6 stones lit. Final prices and history saved safely.'
      );
    } else {
      // Intermission (default host-controlled hold "AWAITING NEXT OPENING")
      const nextStone = INFINITY_STONES[round];
      this.state.phase = 'intermission';
      this.state.nextStoneId = nextStone?.id ?? null;
      this.state.phaseDurationSec = this.state.intermissionDefaultSec;
      this.state.phaseRemainingSec = this.state.intermissionDefaultSec;
      await this.cb.logActivity(
        actor,
        'session',
        `Round ${round} complete — Intermission`,
        `Snapshot saved. Holding for Round ${round + 1} (${nextStone?.name ?? ''})`
      );
    }

    await this.persistAndEmit();
  }

  public notifyNewsPublished(headline: string, major: boolean): void {
    if (!this.state.enabled) return;
    if (this.state.phase === 'trading') {
      this.issueCue('news_alert', {
        round: this.state.currentRound,
        major,
        payload: { headline },
      });
    }
  }

  // ========================
  // HOST ACTIONS
  // ========================

  public async setStandby(actor: string): Promise<InfinityShowDoc> {
    const nowIso = new Date(this.clockNow()).toISOString();
    this.state.enabled = true;
    this.state.phase = 'standby';
    this.state.activeStoneId = null;
    this.state.nextStoneId = 'power';
    this.state.phaseStartedAt = nowIso;
    this.state.phaseEndsAt = null;
    this.state.phaseDurationSec = this.state.introDurationSec;
    this.state.phaseRemainingSec = this.state.introDurationSec;
    this.state.paused = false;
    this.state.pausedAt = null;
    await this.cb.logActivity(actor, 'session', 'Entered Infinity standby', 'Ready for 3-minute intro');
    await this.persistAndEmit();
    return this.getPublicState();
  }

  public async startThreeMinuteIntro(
    actor: string,
    overrideDurationSec?: number
  ): Promise<InfinityShowDoc> {
    if (this.state.phase === 'intro') {
      return this.getPublicState(); // Prevent duplicate starts
    }
    const dur = Math.max(10, Math.round(overrideDurationSec ?? this.state.introDurationSec ?? 90));
    const nowMs = this.clockNow();
    this.state.enabled = true;
    this.state.phase = 'intro';
    this.state.currentRound = 0;
    this.state.acquiredStones = [];
    this.state.activeStoneId = null;
    this.state.nextStoneId = 'power';
    this.state.introDurationSec = dur;
    this.state.phaseDurationSec = dur;
    this.state.phaseRemainingSec = dur;
    this.state.phaseStartedAt = new Date(nowMs).toISOString();
    this.state.phaseEndsAt = new Date(nowMs + dur * 1000).toISOString();
    this.state.paused = false;
    this.state.pausedAt = null;
    this.state.snapCompletedAt = null;
    this.state.lastTransitionId = `intro-${crypto.randomUUID().slice(0, 8)}`;

    // Note: No extra SFX cues during 03:00 -> 00:00 (uploaded intro audio ONLY until opening bell!)
    await this.cb.logActivity(
      actor,
      'session',
      'Started 3-minute intro countdown',
      `Exact ${dur}s countdown running; Power Stone reveal begins inside final 7s`
    );
    await this.persistAndEmit();
    return this.getPublicState();
  }

  public async startBreakCountdown(
    durationSec: number | undefined,
    actor: string
  ): Promise<InfinityShowDoc> {
    if (this.state.phase !== 'intermission') {
      throw new Error('Break countdown can only be started during an intermission.');
    }
    const dur = Math.max(10, Math.round(durationSec ?? this.state.intermissionDefaultSec));
    const nowMs = this.clockNow();
    this.state.intermissionDefaultSec = dur;
    this.state.phaseDurationSec = dur;
    this.state.phaseRemainingSec = dur;
    this.state.phaseStartedAt = new Date(nowMs).toISOString();
    this.state.phaseEndsAt = new Date(nowMs + dur * 1000).toISOString();
    this.state.paused = false;
    this.state.pausedAt = null;
    await this.cb.logActivity(
      actor,
      'session',
      'Started break countdown',
      `${dur}s intermission; Round ${this.state.currentRound + 1} reveal runs in the final 7s`
    );
    await this.persistAndEmit();
    return this.getPublicState();
  }

  public async setIntermissionDuration(durationSec: number, actor: string): Promise<InfinityShowDoc> {
    const dur = Math.max(10, Math.round(durationSec));
    this.state.intermissionDefaultSec = dur;
    if (this.state.phase === 'intermission' && !this.state.phaseEndsAt) {
      this.state.phaseDurationSec = dur;
      this.state.phaseRemainingSec = dur;
    }
    await this.cb.logActivity(actor, 'settings', 'Updated intermission duration', `${dur}s default`);
    await this.persistAndEmit();
    return this.getPublicState();
  }

  public async holdOrResume(hold: boolean, actor: string): Promise<InfinityShowDoc> {
    const nowMs = this.clockNow();
    if (hold) {
      if (this.state.paused) return this.getPublicState();
      this.state.paused = true;
      this.state.pausedAt = new Date(nowMs).toISOString();
      if (this.state.phaseEndsAt) {
        this.state.phaseRemainingSec = Math.max(0, (Date.parse(this.state.phaseEndsAt) - nowMs) / 1000);
        this.state.phaseEndsAt = null;
      }
      if (this.state.phase === 'trading') {
        await this.cb.pauseRoundMarket(actor);
      }
      await this.cb.logActivity(actor, 'session', `Held phase (${this.state.phase})`, 'Scheduled cues paused');
    } else {
      if (!this.state.paused) return this.getPublicState();
      this.state.paused = false;
      this.state.pausedAt = null;
      if (
        (this.state.phase === 'intro' ||
          this.state.phase === 'reveal' ||
          this.state.phase === 'intermission' ||
          this.state.phase === 'snap') &&
        this.state.phaseRemainingSec > 0
      ) {
        this.state.phaseEndsAt = new Date(nowMs + this.state.phaseRemainingSec * 1000).toISOString();
      }
      if (this.state.phase === 'trading') {
        await this.cb.resumeRoundMarket(actor);
      }
      await this.cb.logActivity(actor, 'session', `Resumed phase (${this.state.phase})`, 'Scheduled cues resumed');
    }
    await this.persistAndEmit();
    return this.getPublicState();
  }

  public async setRoundDuration(durationSec: number, actor: string): Promise<InfinityShowDoc> {
    const dur = Math.max(60, Math.round(durationSec));
    this.state.roundDurationSec = dur;
    if (this.cb.getSessionStatus() === 'ready') {
      await this.cb.setCurrentRoundDuration(dur, actor);
    }
    await this.cb.logActivity(actor, 'settings', 'Updated default round duration', `${Math.round(dur / 60)}m (${dur}s) per round`);
    await this.persistAndEmit();
    return this.getPublicState();
  }

  /**
   * "Go to Next Round" — advances cleanly to Round N (10:00 timer, carried-forward prices)
   * WITHOUT starting the trading market yet!
   */
  public async stageNextRound(actor: string): Promise<InfinityShowDoc> {
    const targetRound = this.state.currentRound === 0 ? 1 : this.state.currentRound + 1;
    if (targetRound > 6) {
      throw new Error('All 6 rounds are already complete. Proceed to Trigger Snap.');
    }
    const stone = INFINITY_STONES[targetRound - 1];
    if (!stone) {
      throw new Error('Invalid round number.');
    }
    const prevSnap = this.state.roundSnapshots.find((sn) => sn.round === targetRound - 1);
    const carryForwardPrices = prevSnap ? { ...prevSnap.closingPrices } : null;
    const roundDur = Math.max(60, Math.round(this.state.roundDurationSec || 600));

    this.state.enabled = true;
    this.state.paused = false;
    this.state.pausedAt = null;
    this.state.phaseEndsAt = null;
    this.state.stagedRound = targetRound;
    this.state.nextStoneId = stone.id;
    if (this.state.phase !== 'intermission' && this.state.currentRound > 0) {
      this.state.phase = 'intermission';
    } else if (this.state.currentRound === 0) {
      this.state.phase = 'standby';
    }

    await this.cb.prepareRoundMarket(targetRound, carryForwardPrices, roundDur, actor);
    await this.cb.logActivity(
      actor,
      'session',
      `Moved to Round ${targetRound} (${stone.name} Stone)`,
      `Ready at ${Math.round(roundDur / 60)}:00 — market NOT started yet`
    );
    await this.persistAndEmit();
    return this.getPublicState();
  }

  public async openNextRound(skipReveal: boolean, actor: string): Promise<InfinityShowDoc> {
    if (this.state.phase === 'reveal') {
      return this.getPublicState(); // Prevent duplicate clicks mid-reveal
    }
    if (this.state.phase === 'trading' && this.cb.getSessionRemainingSec() > 0) {
      return this.getPublicState(); // Prevent duplicate clicks during active trading
    }
    const nextRound =
      this.state.stagedRound && this.state.stagedRound >= 1 && this.state.stagedRound <= 6
        ? this.state.stagedRound
        : this.state.currentRound === 0
          ? 1
          : this.state.currentRound + 1;
    if (nextRound > 6) {
      throw new Error('All 6 rounds are already complete. Proceed to Trigger Snap.');
    }
    this.state.enabled = true;
    this.state.stagedRound = nextRound;
    if (skipReveal) {
      await this.finishOpeningAndStartRound(nextRound, actor);
    } else {
      await this.beginRevealPhase(nextRound, this.state.revealDurationSec, actor);
    }
    return this.getPublicState();
  }

  public async skipTransition(actor: string): Promise<InfinityShowDoc> {
    if (this.state.phase === 'intro') {
      await this.finishOpeningAndStartRound(1, actor);
    } else if (this.state.phase === 'reveal') {
      const round = this.state.currentRound === 0 ? 1 : Math.min(6, this.state.currentRound + 1);
      await this.finishOpeningAndStartRound(round, actor);
    } else if (this.state.phase === 'intermission') {
      const round = Math.min(6, this.state.currentRound + 1);
      await this.finishOpeningAndStartRound(round, actor);
    } else if (this.state.phase === 'snap') {
      await this.completeSnapToResults(actor);
    }
    return this.getPublicState();
  }

  public async triggerSnap(confirmed: boolean, actor: string): Promise<InfinityShowDoc> {
    if (!confirmed) {
      throw new Error('Explicit confirmation required to trigger The Snap.');
    }
    if (this.state.phase === 'snap' || this.state.phase === 'results') {
      return this.getPublicState(); // Prevent repeat!
    }
    if (this.state.phase !== 'post_round_6' && this.state.currentRound < 6) {
      throw new Error('The Snap can only be triggered after Round 6 closes.');
    }
    const nowMs = this.clockNow();
    const dur = this.state.snapDurationSec || 14;
    this.state.phase = 'snap';
    this.state.phaseStartedAt = new Date(nowMs).toISOString();
    this.state.phaseEndsAt = new Date(nowMs + dur * 1000).toISOString();
    this.state.phaseDurationSec = dur;
    this.state.phaseRemainingSec = dur;
    this.state.paused = false;
    this.state.pausedAt = null;
    this.issueCue('snap', { round: 6, major: true });
    await this.cb.logActivity(actor, 'session', 'Triggered THE SNAP finale', `Running ${dur}s finale sequence`);
    await this.persistAndEmit();
    return this.getPublicState();
  }

  private async completeSnapToResults(actor: string): Promise<void> {
    if (this.state.phase === 'results') return;
    const nowIso = new Date(this.clockNow()).toISOString();

    if (!this.state.finalEventResults) {
      const stocks = this.cb.getStocks();
      const eventOpen =
        this.state.eventOpeningPrices ??
        (Object.fromEntries(stocks.map((s) => [s.symbol, round2(s.openingPrice)])) as Record<
          StockSymbol,
          number
        >);
      const calc = computeRoundResults(stocks, eventOpen);
      this.state.finalEventResults = {
        completedAt: nowIso,
        stocks: calc.results,
        strongest: calc.strongest,
        weakest: calc.weakest,
        isAllFlat: calc.isAllFlat,
      };
    }

    this.state.phase = 'results';
    this.state.snapCompletedAt = nowIso;
    this.state.phaseEndsAt = null;
    this.state.phaseRemainingSec = 0;
    this.state.paused = false;
    this.issueCue('results_fade', { major: true });
    await this.cb.logActivity(actor, 'session', 'Revealed final event results', 'Saved data intact; no Snap replay on reconnect');
    await this.persistAndEmit();
  }

  public async showResultsNow(actor: string): Promise<InfinityShowDoc> {
    await this.completeSnapToResults(actor);
    return this.getPublicState();
  }

  public async returnToStandardDashboard(enabled: boolean, actor: string): Promise<InfinityShowDoc> {
    this.state.enabled = enabled;
    await this.cb.logActivity(
      actor,
      'settings',
      enabled ? 'Enabled Infinity War show mode' : 'Returned to standard dashboard',
      enabled ? 'Projector displays Infinity experience' : 'Safe fallback to standard market dashboard without losing data'
    );
    await this.persistAndEmit();
    return this.getPublicState();
  }

  public async setLowMotion(lowMotion: boolean, actor: string): Promise<InfinityShowDoc> {
    this.state.lowMotion = lowMotion;
    await this.cb.logActivity(actor, 'settings', 'Updated low-motion mode', lowMotion ? 'Enabled' : 'Disabled');
    await this.persistAndEmit();
    return this.getPublicState();
  }

  public async setMutedByHost(muted: boolean, actor: string): Promise<InfinityShowDoc> {
    this.state.mutedByHost = muted;
    if (muted) {
      this.issueCue('stop_all');
    }
    await this.cb.logActivity(actor, 'settings', muted ? 'Muted venue projector' : 'Unmuted venue projector', 'Audio control updated by host');
    await this.persistAndEmit();
    return this.getPublicState();
  }

  public async setRoundMusicMutedByHost(muted: boolean, actor: string): Promise<InfinityShowDoc> {
    this.state.roundMusicMutedByHost = muted;
    await this.cb.logActivity(
      actor,
      'settings',
      muted ? 'Muted round background music' : 'Unmuted round background music',
      'Looping market track toggled by host'
    );
    await this.persistAndEmit();
    return this.getPublicState();
  }

  public async triggerSoundTest(actor: string): Promise<void> {
    this.issueCue('sound_test', { major: false });
    await this.cb.logActivity(actor, 'settings', 'Sound test cue sent', 'Triggered brief non-musical test chime on projector');
  }

  public async stopAllAudio(actor: string): Promise<void> {
    this.issueCue('stop_all', { major: false });
    await this.cb.logActivity(actor, 'settings', 'Stop all sound triggered', 'Silenced projector audio immediately');
  }

  public async resetShowOnly(actor: string): Promise<InfinityShowDoc> {
    this.state = this.createInitialState();
    await this.cb.logActivity(actor, 'session', 'Reset Infinity show sequence', 'Returned to standby (round history in DB untouched)');
    await this.persistAndEmit();
    return this.getPublicState();
  }

  // ========================
  // ISOLATED REHEARSAL MODE (Short timers, sample data, NEVER touches live session!)
  // ========================

  public startRehearsal(opts: {
    introDurationSec?: number;
    tradingDurationSec?: number;
    intermissionDurationSec?: number;
    revealDurationSec?: number;
  } = {}): RehearsalState {
    const nowMs = this.clockNow();
    const introDur = Math.max(8, Math.round(opts.introDurationSec ?? 12));
    const tradeDur = Math.max(8, Math.round(opts.tradingDurationSec ?? 12));
    const interDur = Math.max(8, Math.round(opts.intermissionDurationSec ?? 10));
    const revealDur = Math.max(3, Math.round(opts.revealDurationSec ?? 5));

    const sampleStocks = [
      { symbol: 'GOOGLE' as StockSymbol, name: 'Google (Alphabet)', color: '#3b82f6', price: 1750 },
      { symbol: 'FEDERALBNK' as StockSymbol, name: 'Federal Bank', color: '#eab308', price: 1550 },
      { symbol: 'NVDA' as StockSymbol, name: 'NVIDIA', color: '#22c55e', price: 1950 },
      { symbol: 'NTPC' as StockSymbol, name: 'NTPC', color: '#06b6d4', price: 1650 },
      { symbol: 'TATAMOTORS' as StockSymbol, name: 'Tata Motors', color: '#a855f7', price: 1850 },
    ];

    const eventOpening = Object.fromEntries(sampleStocks.map((s) => [s.symbol, s.price])) as Record<
      StockSymbol,
      number
    >;

    this.rehearsal = {
      active: true,
      phase: 'intro',
      currentRound: 0,
      acquiredStones: [],
      activeStoneId: null,
      nextStoneId: 'power',
      phaseStartedAt: new Date(nowMs).toISOString(),
      phaseEndsAt: new Date(nowMs + introDur * 1000).toISOString(),
      phaseDurationSec: introDur,
      phaseRemainingSec: introDur,
      paused: false,
      tradingDurationSec: tradeDur,
      introDurationSec: introDur,
      intermissionDurationSec: interDur,
      revealDurationSec: revealDur,
      snapDurationSec: 14,
      tradingRemainingSec: tradeDur,
      stocks: sampleStocks.map((s) => ({
        symbol: s.symbol,
        name: s.name,
        color: s.color,
        openingPrice: s.price,
        currentPrice: s.price,
        change: 0,
        percentChange: 0,
      })),
      eventOpeningPrices: eventOpening,
      roundSnapshots: [],
      finalEventResults: null,
      lastCue: null,
      updatedAt: new Date(nowMs).toISOString(),
    };

    if (this.rehearsalTimer) clearInterval(this.rehearsalTimer);
    this.rehearsalTimer = setInterval(() => this.tickRehearsal(), 500);
    this.emitRehearsal();
    return this.getRehearsalState()!;
  }

  public advanceRehearsal(): RehearsalState | null {
    if (!this.rehearsal) return null;
    const nowMs = this.clockNow();
    const r = this.rehearsal;
    if (r.phase === 'intro' || r.phase === 'reveal' || r.phase === 'intermission') {
      r.phaseEndsAt = new Date(nowMs).toISOString();
      this.tickRehearsal();
    } else if (r.phase === 'trading') {
      this.closeRehearsalRound();
    } else if (r.phase === 'post_round_6') {
      r.phase = 'snap';
      r.phaseStartedAt = new Date(nowMs).toISOString();
      r.phaseEndsAt = new Date(nowMs + r.snapDurationSec * 1000).toISOString();
      r.phaseDurationSec = r.snapDurationSec;
      r.phaseRemainingSec = r.snapDurationSec;
      r.lastCue = { id: `reh-snap-${crypto.randomUUID().slice(0, 6)}`, type: 'snap', issuedAt: new Date(nowMs).toISOString(), major: true };
      this.emitRehearsal();
    } else if (r.phase === 'snap') {
      r.phase = 'results';
      r.phaseEndsAt = null;
      r.phaseRemainingSec = 0;
      this.emitRehearsal();
    }
    return this.getRehearsalState();
  }

  public stopRehearsal(): void {
    if (this.rehearsalTimer) {
      clearInterval(this.rehearsalTimer);
      this.rehearsalTimer = null;
    }
    this.rehearsal = null;
    this.emitRehearsal();
  }

  private emitRehearsal(): void {
    this.io?.to('public').emit('infinity:rehearsal', this.getRehearsalState());
    this.io?.to('host').emit('infinity:rehearsal', this.getRehearsalState());
  }

  private tickRehearsal(): void {
    const r = this.rehearsal;
    if (!r || r.paused) return;
    const nowMs = this.clockNow();

    if (r.phaseEndsAt) {
      const rem = Math.max(0, (Date.parse(r.phaseEndsAt) - nowMs) / 1000);
      r.phaseRemainingSec = Math.round(rem * 10) / 10;

      if (r.phase === 'intro' && rem <= r.revealDurationSec) {
        r.activeStoneId = 'power';
      }

      if (r.phase === 'trading') {
        r.tradingRemainingSec = Math.round(rem);
        // Gentle sample price wiggle strictly inside rehearsal sandbox
        for (const s of r.stocks) {
          const delta = (Math.random() - 0.48) * 18;
          s.currentPrice = Math.max(100, round2(s.currentPrice + delta));
          s.change = round2(s.currentPrice - s.openingPrice);
          s.percentChange = s.openingPrice > 0 ? round2((s.change / s.openingPrice) * 100) : 0;
        }
      }

      if (rem <= 0) {
        if (r.phase === 'intro') {
          this.openRehearsalRound(1);
        } else if (r.phase === 'intermission') {
          const next = r.currentRound + 1;
          r.phase = 'reveal';
          r.activeStoneId = INFINITY_STONES[next - 1].id;
          r.phaseDurationSec = r.revealDurationSec;
          r.phaseRemainingSec = r.revealDurationSec;
          r.phaseEndsAt = new Date(nowMs + r.revealDurationSec * 1000).toISOString();
        } else if (r.phase === 'reveal') {
          this.openRehearsalRound(r.currentRound + 1);
        } else if (r.phase === 'trading') {
          this.closeRehearsalRound();
        } else if (r.phase === 'snap') {
          r.phase = 'results';
          r.phaseEndsAt = null;
          r.phaseRemainingSec = 0;
        }
      }
      r.updatedAt = new Date(nowMs).toISOString();
      this.emitRehearsal();
    }
  }

  private openRehearsalRound(round: number): void {
    const r = this.rehearsal;
    if (!r || round > 6) return;
    const nowMs = this.clockNow();
    const stone = INFINITY_STONES[round - 1];
    r.phase = 'trading';
    r.currentRound = round;
    if (!r.acquiredStones.includes(stone.id)) r.acquiredStones.push(stone.id);
    r.activeStoneId = stone.id;
    r.nextStoneId = INFINITY_STONES[round]?.id ?? null;
    for (const s of r.stocks) {
      s.openingPrice = s.currentPrice;
      s.change = 0;
      s.percentChange = 0;
    }
    r.tradingRemainingSec = r.tradingDurationSec;
    r.phaseDurationSec = r.tradingDurationSec;
    r.phaseRemainingSec = r.tradingDurationSec;
    r.phaseEndsAt = new Date(nowMs + r.tradingDurationSec * 1000).toISOString();
    r.lastCue = {
      id: `reh-open-${round}-${crypto.randomUUID().slice(0, 6)}`,
      type: 'opening_bell',
      round,
      stoneId: stone.id,
      issuedAt: new Date(nowMs).toISOString(),
    };
  }

  private closeRehearsalRound(): void {
    const r = this.rehearsal;
    if (!r) return;
    const nowIso = new Date(this.clockNow()).toISOString();
    const stone = INFINITY_STONES[r.currentRound - 1];
    const openMap = Object.fromEntries(r.stocks.map((s) => [s.symbol, s.openingPrice])) as Record<
      StockSymbol,
      number
    >;
    const closeMap = Object.fromEntries(r.stocks.map((s) => [s.symbol, s.currentPrice])) as Record<
      StockSymbol,
      number
    >;
    const calc = computeRoundResults(r.stocks, openMap);
    r.roundSnapshots.push({
      round: r.currentRound,
      stoneId: stone.id,
      stoneName: stone.name,
      sessionId: 'rehearsal-sandbox',
      openedAt: r.phaseStartedAt ?? nowIso,
      closedAt: nowIso,
      openingPrices: openMap,
      closingPrices: closeMap,
      stocks: calc.results,
      strongest: calc.strongest,
      weakest: calc.weakest,
      isAllFlat: calc.isAllFlat,
    });
    if (r.currentRound >= 6) {
      const fin = computeRoundResults(r.stocks, r.eventOpeningPrices);
      r.finalEventResults = {
        completedAt: nowIso,
        stocks: fin.results,
        strongest: fin.strongest,
        weakest: fin.weakest,
        isAllFlat: fin.isAllFlat,
      };
      r.phase = 'post_round_6';
      r.phaseEndsAt = null;
      r.phaseRemainingSec = 0;
    } else {
      r.phase = 'intermission';
      r.phaseDurationSec = r.intermissionDurationSec;
      r.phaseRemainingSec = r.intermissionDurationSec;
      r.phaseEndsAt = new Date(this.clockNow() + r.intermissionDurationSec * 1000).toISOString();
    }
    this.emitRehearsal();
  }
}

export const infinityShow = new InfinityShowController();
