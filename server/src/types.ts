export type MarketStatus = 'ready' | 'open' | 'paused' | 'closed';

export type OperatingMode = 'manual' | 'auto' | 'target';

export type MarketDirection =
  | 'strong_bullish'
  | 'bullish'
  | 'neutral'
  | 'bearish'
  | 'strong_bearish';

export type VolatilityLevel = 'low' | 'medium' | 'high';

export type StockSymbol = 'GOOGLE' | 'FEDERALBNK' | 'NVDA' | 'NTPC' | 'TATAMOTORS';

export type NewsStatus = 'draft' | 'scheduled' | 'published' | 'outdated';

export type NewsImpactMode = 'manual' | 'automatic';

export type NewsImpactType = 'none' | 'percent' | 'fixed' | 'target';

export interface ActiveTargetMovement {
  id: string;
  targetPrice: number;
  startPrice: number;
  totalDurationSec: number;
  elapsedSec: number;
  delayRemainingSec: number;
  volatility: VolatilityLevel;
  afterAction: 'hold' | 'auto';
  source: 'manual' | 'news' | 'scenario';
  label?: string;
  startedAt: string;
  // Optional follow-up target (e.g. Rally followed by correction)
  followUp?: {
    targetPrice: number;
    durationSec: number;
    delaySec: number;
    volatility: VolatilityLevel;
    afterAction: 'hold' | 'auto';
    label?: string;
  } | null;
}

export interface HostUserDoc {
  id: string;
  username: string;
  displayName: string;
  passwordHash: string;
  role: 'admin' | 'host';
  createdAt: string;
  updatedAt: string;
}

export interface StockConfigDoc {
  id: string;
  symbol: StockSymbol;
  name: string;
  shortName: string;
  sector: string;
  color: string;
  order: number;
  openingPrice: number;
  currentPrice: number;
  previousPrice: number;
  sessionHigh: number;
  sessionLow: number;
  frozen: boolean;
  mode: OperatingMode;
  direction: MarketDirection;
  volatility: VolatilityLevel;
  activeTarget: ActiveTargetMovement | null;
  revision: number;
  updatedAt: string;
}

export interface SessionStockSnapshot {
  symbol: StockSymbol;
  name: string;
  openingPrice: number;
  closingPrice: number;
  sessionHigh: number;
  sessionLow: number;
  change: number;
  percentChange: number;
}

export interface TradingSessionDoc {
  id: string;
  name: string;
  roundNumber: number;
  durationSec: number;
  remainingSec: number;
  elapsedSec: number;
  status: MarketStatus;
  pricesFrozen: boolean;
  isCurrent: boolean;
  openingPrices: Record<StockSymbol, number>;
  initialModes: Record<
    StockSymbol,
    { mode: OperatingMode; direction: MarketDirection; volatility: VolatilityLevel }
  >;
  startedAt: string | null;
  endedAt: string | null;
  activeScenarioId: string | null;
  activeScenarioName: string | null;
  finalSummary: {
    stocks: SessionStockSnapshot[];
    topGainer: SessionStockSnapshot | null;
    topLoser: SessionStockSnapshot | null;
    completedAt: string;
  } | null;
  createdAt: string;
  updatedAt: string;
}

export interface PricePointDoc {
  id: string;
  sessionId: string;
  timestamp: string;
  elapsedSec: number;
  reason: 'tick' | 'open' | 'manual' | 'news' | 'scenario' | 'close' | 'reset';
  prices: Record<StockSymbol, number>;
}

export interface NewsStockImpact {
  symbol: StockSymbol;
  impactType: NewsImpactType;
  value: number; // percent (e.g. 12 or -4), fixed ₹, or exact target price
  reactionMode: 'instant' | 'gradual';
  delaySec: number;
  durationSec: number;
  volatility: VolatilityLevel;
  afterAction: 'hold' | 'auto';
}

export interface NewsImpactDoc {
  id: string;
  newsId: string;
  impacts: NewsStockImpact[];
  updatedAt: string;
}

export interface MarketNewsDoc {
  id: string;
  sessionId: string | null; // null means available in any session / template
  headline: string;
  description: string;
  category: string;
  isBreaking: boolean;
  status: NewsStatus;
  stockSymbols: StockSymbol[];
  impactMode: NewsImpactMode;
  scheduleMode: 'manual' | 'elapsed' | 'sequence';
  scheduledAtElapsedSec: number | null;
  sequenceOrder: number | null;
  publishedAt: string | null;
  publishedElapsedSec: number | null;
  hiddenFromDisplay: boolean;
  triggeredByScenarioId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ScenarioStockAction {
  symbol: StockSymbol;
  enabled: boolean;
  actionType: 'target' | 'percent' | 'fixed' | 'auto_mode';
  value: number; // target price, percent delta, or fixed ₹ delta
  durationSec: number;
  delaySec: number;
  direction: MarketDirection;
  volatility: VolatilityLevel;
  afterAction: 'hold' | 'auto';
  followUp?: {
    enabled: boolean;
    actionType: 'percent' | 'fixed' | 'target';
    value: number;
    durationSec: number;
    delaySec: number;
    volatility: VolatilityLevel;
    afterAction: 'hold' | 'auto';
  } | null;
}

export interface MarketScenarioDoc {
  id: string;
  name: string;
  slug: string;
  description: string;
  tag: string;
  isPreset: boolean;
  includeNews: boolean;
  newsHeadline: string;
  newsDescription: string;
  newsIsBreaking: boolean;
  actions: ScenarioStockAction[];
  scheduledAtElapsedSec: number | null;
  scheduledSessionId: string | null;
  activatedCount: number;
  lastActivatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ScheduledEventDoc {
  id: string;
  sessionId: string;
  eventType: 'news' | 'scenario' | 'target_followup';
  refId: string;
  label: string;
  triggerAtElapsedSec: number;
  status: 'pending' | 'executed' | 'cancelled';
  payload?: Record<string, unknown>;
  executedAt: string | null;
  createdAt: string;
}

export interface ActivityLogDoc {
  id: string;
  sessionId: string | null;
  actor: string;
  category:
    | 'session'
    | 'price'
    | 'mode'
    | 'news'
    | 'scenario'
    | 'auth'
    | 'settings';
  action: string;
  details: string;
  metadata?: Record<string, unknown>;
  timestamp: string;
}

export interface AppSettingsDoc {
  id: string;
  brandTitle: string;
  eventSubtitle: string;
  exchangeTitle: string;
  simulationNotice: string;
  defaultTickMs: number;
  displaySlug: string;
  autoCloseAtZero: boolean;
  updatedAt: string;
}

// Public read-only payloads (NEVER expose hidden impacts, drafts, targets, modes, or directions)
export interface PublicStockState {
  symbol: StockSymbol;
  name: string;
  shortName: string;
  sector: string;
  color: string;
  order: number;
  openingPrice: number;
  currentPrice: number;
  previousPrice: number;
  change: number;
  percentChange: number;
  sessionHigh: number;
  sessionLow: number;
  lastTickDelta: number;
  frozen: boolean;
}

export interface PublicNewsItem {
  id: string;
  headline: string;
  description: string;
  category: string;
  isBreaking: boolean;
  stockSymbols: StockSymbol[];
  publishedAt: string;
  publishedElapsedSec: number | null;
  hiddenFromDisplay: boolean;
}

export interface PublicMarketState {
  serverTime: string;
  settings: {
    brandTitle: string;
    eventSubtitle: string;
    exchangeTitle: string;
    simulationNotice: string;
  };
  session: {
    id: string;
    name: string;
    roundNumber: number;
    durationSec: number;
    remainingSec: number;
    elapsedSec: number;
    status: MarketStatus;
    pricesFrozen: boolean;
    startedAt: string | null;
    endedAt: string | null;
    finalSummary: TradingSessionDoc['finalSummary'];
  };
  stocks: PublicStockState[];
  history: PricePointDoc[];
  news: PublicNewsItem[];
  infinityShow?: import('./infinityTypes.js').InfinityShowDoc;
  rehearsal?: import('./infinityTypes.js').RehearsalState | null;
}
