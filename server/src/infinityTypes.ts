import type { StockSymbol } from './types.js';

export type InfinityStoneId = 'power' | 'space' | 'reality' | 'soul' | 'time' | 'mind';

export type InfinityPhase =
  | 'standard' // Normal existing dashboard mode (no Infinity sequence overlay)
  | 'standby' // Pre-show standby screen before Round 1
  | 'intro' // Exact 180s countdown (Power Stone reveal inside final 7s)
  | 'reveal' // 7-second stone reveal for rounds 2-6
  | 'trading' // Active round trading (mirrors market open/paused)
  | 'intermission' // Between rounds 1..5 (closes round, shows snapshot, hold or countdown)
  | 'post_round_6' // Round 6 closed, all 6 stones lit, awaiting Trigger Snap confirmation
  | 'snap' // ~14s Snap finale sequence (converge -> snap -> dust -> 2s black -> results)
  | 'results'; // Final saved event results (Round 1 open vs Round 6 close)

export interface InfinityStoneMeta {
  round: number; // 1..6
  id: InfinityStoneId;
  name: string;
  color: string;
  accentHex: string;
  signatureLabel: string;
  soundHint: string;
}

export const INFINITY_STONES: InfinityStoneMeta[] = [
  {
    round: 1,
    id: 'power',
    name: 'Power',
    color: 'violet',
    accentHex: '#a855f7',
    signatureLabel: 'Violet Core Ripple',
    soundHint: 'Uploaded intro until opening bell',
  },
  {
    round: 2,
    id: 'space',
    name: 'Space',
    color: 'blue',
    accentHex: '#3b82f6',
    signatureLabel: 'Blue Portal Warp',
    soundHint: 'Spatial whoosh',
  },
  {
    round: 3,
    id: 'reality',
    name: 'Reality',
    color: 'crimson',
    accentHex: '#ef4444',
    signatureLabel: 'Fractured Star Field',
    soundHint: 'Digital fracture',
  },
  {
    round: 4,
    id: 'soul',
    name: 'Soul',
    color: 'amber',
    accentHex: '#f97316',
    signatureLabel: 'Ember Convergence',
    soundHint: 'Two soft heartbeats',
  },
  {
    round: 5,
    id: 'time',
    name: 'Time',
    color: 'emerald',
    accentHex: '#22c55e',
    signatureLabel: 'Reversed Engraved Rings',
    soundHint: 'Reversed ticks & lock click',
  },
  {
    round: 6,
    id: 'mind',
    name: 'Mind',
    color: 'gold',
    accentHex: '#eab308',
    signatureLabel: 'Golden Ray Convergence',
    soundHint: 'Rising shimmer',
  },
];

export interface RoundStockResult {
  symbol: StockSymbol;
  name: string;
  openingPrice: number;
  closingPrice: number;
  change: number;
  percentChange: number;
}

export interface RoundSnapshot {
  round: number; // 1..6
  stoneId: InfinityStoneId;
  stoneName: string;
  sessionId: string;
  openedAt: string;
  closedAt: string;
  openingPrices: Record<StockSymbol, number>;
  closingPrices: Record<StockSymbol, number>;
  stocks: RoundStockResult[];
  strongest: RoundStockResult[]; // Array handles ties honestly!
  weakest: RoundStockResult[]; // Array handles ties honestly!
  isAllFlat: boolean;
}

export interface ShowCue {
  id: string; // Unique cue ID so reconnects never replay old one-shot sounds
  type:
    | 'opening_bell'
    | 'closing_bell'
    | 'stone_reveal'
    | 'snap'
    | 'results_fade'
    | 'news_alert'
    | 'countdown_tick'
    | 'stop_all'
    | 'sound_test';
  round?: number;
  stoneId?: InfinityStoneId;
  issuedAt: string;
  major?: boolean;
  payload?: Record<string, unknown>;
}

export interface AudioReadinessReport {
  clientId: string;
  label: string;
  enabled: boolean;
  trackLoaded: boolean;
  trackName: string | null;
  trackDurationSec: number | null;
  shortTrackWarning: boolean;
  muted: boolean;
  uploadedOnly: boolean;
  musicVolume: number;
  sfxVolume: number;
  needsReselect: boolean;
  playbackBlocked: boolean;
  updatedAt: string;
}

export interface InfinityShowDoc {
  id: string; // 'live-show-state'
  enabled: boolean; // false => normal dashboard view
  phase: InfinityPhase;
  currentRound: number; // 1..6 (0 before intro completes)
  acquiredStones: InfinityStoneId[];
  activeStoneId: InfinityStoneId | null;
  nextStoneId: InfinityStoneId | null;
  phaseStartedAt: string | null;
  phaseEndsAt: string | null; // Authoritative server end time when running
  phaseDurationSec: number;
  phaseRemainingSec: number; // Derived or frozen value when paused/held
  paused: boolean;
  pausedAt: string | null;
  intermissionDefaultSec: number; // default 90
  intermissionAutoCountdown: boolean; // false => host-controlled hold "AWAITING NEXT OPENING"
  roundDurationSec?: number; // default 600 (10 minutes) applied to every round
  stagedRound?: number | null; // next round prepared & ready (market NOT started yet)
  revealDurationSec: number; // fixed 7s (shortened in rehearsal if desired)
  introDurationSec: number; // exact 180s (shortened in rehearsal)
  snapDurationSec: number; // ~14s
  snapCompletedAt: string | null;
  lowMotion: boolean;
  lastCue: ShowCue | null;
  cueHistory: string[]; // Recent unique cue IDs
  openingBellRoundIds: number[]; // Guarantees opening bell fires ONCE per round
  closingBellRoundIds: number[]; // Guarantees closing bell fires ONCE per round
  eventOpeningPrices: Record<StockSymbol, number> | null; // Round 1 opening snapshot
  roundOpeningPrices: Record<StockSymbol, number> | null; // Current round opening snapshot
  roundSnapshots: RoundSnapshot[];
  finalEventResults: {
    completedAt: string;
    stocks: RoundStockResult[];
    strongest: RoundStockResult[];
    weakest: RoundStockResult[];
    isAllFlat: boolean;
  } | null;
  mutedByHost: boolean;
  roundMusicMutedByHost?: boolean; // Host can independently mute/unmute looping round music
  lastTransitionId: string | null;
  updatedAt: string;
}

export interface RehearsalState {
  active: boolean;
  phase: InfinityPhase;
  currentRound: number;
  acquiredStones: InfinityStoneId[];
  activeStoneId: InfinityStoneId | null;
  nextStoneId: InfinityStoneId | null;
  phaseStartedAt: string | null;
  phaseEndsAt: string | null;
  phaseDurationSec: number;
  phaseRemainingSec: number;
  paused: boolean;
  tradingDurationSec: number;
  introDurationSec: number;
  intermissionDurationSec: number;
  revealDurationSec: number;
  snapDurationSec: number;
  tradingRemainingSec: number;
  stocks: Array<{
    symbol: StockSymbol;
    name: string;
    color: string;
    openingPrice: number;
    currentPrice: number;
    change: number;
    percentChange: number;
  }>;
  eventOpeningPrices: Record<StockSymbol, number>;
  roundSnapshots: RoundSnapshot[];
  finalEventResults: InfinityShowDoc['finalEventResults'];
  lastCue: ShowCue | null;
  updatedAt: string;
}
