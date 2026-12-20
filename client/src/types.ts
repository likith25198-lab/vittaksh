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

export const STOCK_SYMBOLS: StockSymbol[] = [
  'GOOGLE',
  'FEDERALBNK',
  'NVDA',
  'NTPC',
  'TATAMOTORS',
];

export const STOCK_COLORS: Record<StockSymbol, string> = {
  GOOGLE: '#3b82f6',
  FEDERALBNK: '#eab308',
  NVDA: '#22c55e',
  NTPC: '#06b6d4',
  TATAMOTORS: '#a855f7',
};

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

export interface PricePoint {
  id: string;
  sessionId: string;
  timestamp: string;
  elapsedSec: number;
  reason: string;
  prices: Record<StockSymbol, number>;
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

export interface FinalSummary {
  stocks: SessionStockSnapshot[];
  topGainer: SessionStockSnapshot | null;
  topLoser: SessionStockSnapshot | null;
  completedAt: string;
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
    finalSummary: FinalSummary | null;
  };
  stocks: PublicStockState[];
  history: PricePoint[];
  news: PublicNewsItem[];
  infinityShow?: import('./lib/infinityTypes').InfinityShowState;
  rehearsal?: import('./lib/infinityTypes').RehearsalState | null;
}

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
  followUp?: {
    targetPrice: number;
    durationSec: number;
    delaySec: number;
    volatility: VolatilityLevel;
    afterAction: 'hold' | 'auto';
    label?: string;
  } | null;
}

export interface HostStockConfig {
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

export interface NewsStockImpact {
  symbol: StockSymbol;
  impactType: NewsImpactType;
  value: number;
  reactionMode: 'instant' | 'gradual';
  delaySec: number;
  durationSec: number;
  volatility: VolatilityLevel;
  afterAction: 'hold' | 'auto';
}

export interface HostNewsItem {
  id: string;
  sessionId: string | null;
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
  impacts: NewsStockImpact[];
}

export interface ScenarioStockAction {
  symbol: StockSymbol;
  enabled: boolean;
  actionType: 'target' | 'percent' | 'fixed' | 'auto_mode';
  value: number;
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

export interface MarketScenario {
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

export interface TradingSessionRecord {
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
  finalSummary: FinalSummary | null;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityLog {
  id: string;
  sessionId: string | null;
  actor: string;
  category: string;
  action: string;
  details: string;
  timestamp: string;
}

export interface AppSettings {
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

export interface HostState {
  serverTime: string;
  dbBackend: 'mongodb' | 'file';
  dbConnectionDetail: string;
  settings: AppSettings;
  session: TradingSessionRecord;
  stocks: HostStockConfig[];
  history: PricePoint[];
  news: HostNewsItem[];
  scenarios: MarketScenario[];
  infinity?: {
    show: import('./lib/infinityTypes').InfinityShowState;
    projectorCount: number;
    projectors: import('./lib/infinityTypes').AudioReadinessReport[];
    rehearsal: import('./lib/infinityTypes').RehearsalState | null;
  };
}

export interface HostUser {
  userId: string;
  username: string;
  displayName: string;
  role: 'admin' | 'host';
}
