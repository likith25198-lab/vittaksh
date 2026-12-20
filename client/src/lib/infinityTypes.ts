import type { StockSymbol } from '../types';

export type InfinityStoneId = 'power' | 'space' | 'reality' | 'soul' | 'time' | 'mind';

export type InfinityPhase =
  | 'standard'
  | 'standby'
  | 'intro'
  | 'reveal'
  | 'trading'
  | 'intermission'
  | 'post_round_6'
  | 'snap'
  | 'results';

export interface InfinityStoneMeta {
  round: number;
  id: InfinityStoneId;
  name: string;
  color: string;
  accentHex: string;
  signatureLabel: string;
  soundHint: string;
}

export const INFINITY_STONES: InfinityStoneMeta[] = [
  { round: 1, id: 'power', name: 'Power', color: 'violet', accentHex: '#a855f7', signatureLabel: 'Violet Core Ripple', soundHint: 'Uploaded intro until opening bell' },
  { round: 2, id: 'space', name: 'Space', color: 'blue', accentHex: '#3b82f6', signatureLabel: 'Blue Portal Warp', soundHint: 'Spatial whoosh' },
  { round: 3, id: 'reality', name: 'Reality', color: 'crimson', accentHex: '#ef4444', signatureLabel: 'Fractured Star Field', soundHint: 'Digital fracture' },
  { round: 4, id: 'soul', name: 'Soul', color: 'amber', accentHex: '#f97316', signatureLabel: 'Ember Convergence', soundHint: 'Two soft heartbeats' },
  { round: 5, id: 'time', name: 'Time', color: 'emerald', accentHex: '#22c55e', signatureLabel: 'Reversed Engraved Rings', soundHint: 'Reversed ticks & lock click' },
  { round: 6, id: 'mind', name: 'Mind', color: 'gold', accentHex: '#eab308', signatureLabel: 'Golden Ray Convergence', soundHint: 'Rising shimmer' },
];

export const STONE_BY_ID: Record<InfinityStoneId, InfinityStoneMeta> = Object.fromEntries(
  INFINITY_STONES.map((s) => [s.id, s])
) as Record<InfinityStoneId, InfinityStoneMeta>;

export const INFINITY_BACKGROUNDS: Record<InfinityStoneId | 'intro' | 'snap', string> = {
  intro: '/images/backgrounds/gauntlet-empty.jpg',
  snap: '/images/backgrounds/gauntlet-full.jpg',
  power: '/images/backgrounds/power.jpg',
  space: '/images/backgrounds/space.jpg',
  reality: '/images/backgrounds/reality.jpg',
  soul: '/images/backgrounds/soul.jpg',
  time: '/images/backgrounds/time.jpg',
  mind: '/images/backgrounds/mind.jpg',
};

export interface RoundStockResult {
  symbol: StockSymbol;
  name: string;
  openingPrice: number;
  closingPrice: number;
  change: number;
  percentChange: number;
}

export interface RoundSnapshot {
  round: number;
  stoneId: InfinityStoneId;
  stoneName: string;
  sessionId: string;
  openedAt: string;
  closedAt: string;
  openingPrices: Record<StockSymbol, number>;
  closingPrices: Record<StockSymbol, number>;
  stocks: RoundStockResult[];
  strongest: RoundStockResult[];
  weakest: RoundStockResult[];
  isAllFlat: boolean;
}

export interface ShowCue {
  id: string;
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

export interface InfinityShowState {
  id: string;
  enabled: boolean;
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
  pausedAt: string | null;
  intermissionDefaultSec: number;
  intermissionAutoCountdown: boolean;
  roundDurationSec?: number;
  stagedRound?: number | null;
  revealDurationSec: number;
  introDurationSec: number;
  snapDurationSec: number;
  snapCompletedAt: string | null;
  lowMotion: boolean;
  lastCue: ShowCue | null;
  cueHistory: string[];
  openingBellRoundIds: number[];
  closingBellRoundIds: number[];
  eventOpeningPrices: Record<StockSymbol, number> | null;
  roundOpeningPrices: Record<StockSymbol, number> | null;
  roundSnapshots: RoundSnapshot[];
  finalEventResults: {
    completedAt: string;
    stocks: RoundStockResult[];
    strongest: RoundStockResult[];
    weakest: RoundStockResult[];
    isAllFlat: boolean;
  } | null;
  mutedByHost: boolean;
  roundMusicMutedByHost?: boolean;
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
  finalEventResults: InfinityShowState['finalEventResults'];
  lastCue: ShowCue | null;
  updatedAt: string;
}

export interface TrackCuePoint {
  id: 'intro' | 'break1' | 'break2' | 'break3' | 'break4' | 'break5' | 'results';
  label: string;
  startSec: number;
  endSec: number;
}
