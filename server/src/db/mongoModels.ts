import mongoose, { Schema } from 'mongoose';

const genericOptions = { versionKey: false, minimize: false } as const;

const HostUserSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    username: { type: String, required: true, unique: true },
    displayName: { type: String, required: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['admin', 'host'], default: 'host' },
    createdAt: { type: String, required: true },
    updatedAt: { type: String, required: true },
  },
  genericOptions
);

const StockConfigSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    symbol: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    shortName: { type: String, required: true },
    sector: { type: String, required: true },
    color: { type: String, required: true },
    order: { type: Number, required: true },
    openingPrice: { type: Number, required: true },
    currentPrice: { type: Number, required: true },
    previousPrice: { type: Number, required: true },
    sessionHigh: { type: Number, required: true },
    sessionLow: { type: Number, required: true },
    frozen: { type: Boolean, default: false },
    mode: { type: String, enum: ['manual', 'auto', 'target'], default: 'auto' },
    direction: { type: String, default: 'neutral' },
    volatility: { type: String, enum: ['low', 'medium', 'high'], default: 'medium' },
    activeTarget: { type: Schema.Types.Mixed, default: null },
    revision: { type: Number, default: 1 },
    updatedAt: { type: String, required: true },
  },
  genericOptions
);

const TradingSessionSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    roundNumber: { type: Number, required: true },
    durationSec: { type: Number, required: true },
    remainingSec: { type: Number, required: true },
    elapsedSec: { type: Number, required: true },
    status: { type: String, enum: ['ready', 'open', 'paused', 'closed'], default: 'ready' },
    pricesFrozen: { type: Boolean, default: false },
    isCurrent: { type: Boolean, default: false, index: true },
    openingPrices: { type: Schema.Types.Mixed, required: true },
    initialModes: { type: Schema.Types.Mixed, required: true },
    startedAt: { type: String, default: null },
    endedAt: { type: String, default: null },
    activeScenarioId: { type: String, default: null },
    activeScenarioName: { type: String, default: null },
    finalSummary: { type: Schema.Types.Mixed, default: null },
    createdAt: { type: String, required: true },
    updatedAt: { type: String, required: true },
  },
  genericOptions
);

const PricePointSchema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    sessionId: { type: String, required: true, index: true },
    timestamp: { type: String, required: true },
    elapsedSec: { type: Number, required: true, index: true },
    reason: { type: String, required: true },
    prices: { type: Schema.Types.Mixed, required: true },
  },
  genericOptions
);

const MarketNewsSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    sessionId: { type: String, default: null, index: true },
    headline: { type: String, required: true },
    description: { type: String, required: true },
    category: { type: String, default: 'Market Update' },
    isBreaking: { type: Boolean, default: false },
    status: { type: String, enum: ['draft', 'scheduled', 'published', 'outdated'], default: 'draft' },
    stockSymbols: { type: [String], default: [] },
    impactMode: { type: String, enum: ['manual', 'automatic'], default: 'manual' },
    scheduleMode: { type: String, enum: ['manual', 'elapsed', 'sequence'], default: 'manual' },
    scheduledAtElapsedSec: { type: Number, default: null },
    sequenceOrder: { type: Number, default: null },
    publishedAt: { type: String, default: null },
    publishedElapsedSec: { type: Number, default: null },
    hiddenFromDisplay: { type: Boolean, default: false },
    triggeredByScenarioId: { type: String, default: null },
    createdAt: { type: String, required: true },
    updatedAt: { type: String, required: true },
  },
  genericOptions
);

const NewsImpactSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    newsId: { type: String, required: true, unique: true, index: true },
    impacts: { type: [Schema.Types.Mixed], default: [] },
    updatedAt: { type: String, required: true },
  },
  genericOptions
);

const MarketScenarioSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    slug: { type: String, required: true },
    description: { type: String, default: '' },
    tag: { type: String, default: 'Preset' },
    isPreset: { type: Boolean, default: false },
    includeNews: { type: Boolean, default: false },
    newsHeadline: { type: String, default: '' },
    newsDescription: { type: String, default: '' },
    newsIsBreaking: { type: Boolean, default: false },
    actions: { type: [Schema.Types.Mixed], default: [] },
    scheduledAtElapsedSec: { type: Number, default: null },
    scheduledSessionId: { type: String, default: null },
    activatedCount: { type: Number, default: 0 },
    lastActivatedAt: { type: String, default: null },
    createdAt: { type: String, required: true },
    updatedAt: { type: String, required: true },
  },
  genericOptions
);

const ScheduledEventSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    sessionId: { type: String, required: true, index: true },
    eventType: { type: String, required: true },
    refId: { type: String, required: true },
    label: { type: String, required: true },
    triggerAtElapsedSec: { type: Number, required: true },
    status: { type: String, enum: ['pending', 'executed', 'cancelled'], default: 'pending' },
    payload: { type: Schema.Types.Mixed, default: {} },
    executedAt: { type: String, default: null },
    createdAt: { type: String, required: true },
  },
  genericOptions
);

const ActivityLogSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    sessionId: { type: String, default: null, index: true },
    actor: { type: String, required: true },
    category: { type: String, required: true },
    action: { type: String, required: true },
    details: { type: String, required: true },
    metadata: { type: Schema.Types.Mixed, default: {} },
    timestamp: { type: String, required: true, index: true },
  },
  genericOptions
);

const AppSettingsSchema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    brandTitle: { type: String, required: true },
    eventSubtitle: { type: String, required: true },
    exchangeTitle: { type: String, required: true },
    simulationNotice: { type: String, required: true },
    defaultTickMs: { type: Number, default: 2000 },
    displaySlug: { type: String, default: 'live' },
    autoCloseAtZero: { type: Boolean, default: true },
    updatedAt: { type: String, required: true },
  },
  genericOptions
);

const InfinityShowSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    enabled: { type: Boolean, default: true },
    phase: { type: String, default: 'standby' },
    currentRound: { type: Number, default: 0 },
    acquiredStones: { type: [String], default: [] },
    activeStoneId: { type: String, default: null },
    nextStoneId: { type: String, default: 'power' },
    phaseStartedAt: { type: String, default: null },
    phaseEndsAt: { type: String, default: null },
    phaseDurationSec: { type: Number, default: 180 },
    phaseRemainingSec: { type: Number, default: 180 },
    paused: { type: Boolean, default: false },
    pausedAt: { type: String, default: null },
    intermissionDefaultSec: { type: Number, default: 90 },
    intermissionAutoCountdown: { type: Boolean, default: false },
    revealDurationSec: { type: Number, default: 7 },
    introDurationSec: { type: Number, default: 180 },
    snapDurationSec: { type: Number, default: 14 },
    snapCompletedAt: { type: String, default: null },
    lowMotion: { type: Boolean, default: false },
    lastCue: { type: Schema.Types.Mixed, default: null },
    cueHistory: { type: [String], default: [] },
    openingBellRoundIds: { type: [Number], default: [] },
    closingBellRoundIds: { type: [Number], default: [] },
    eventOpeningPrices: { type: Schema.Types.Mixed, default: null },
    roundOpeningPrices: { type: Schema.Types.Mixed, default: null },
    roundSnapshots: { type: [Schema.Types.Mixed], default: [] },
    finalEventResults: { type: Schema.Types.Mixed, default: null },
    mutedByHost: { type: Boolean, default: false },
    lastTransitionId: { type: String, default: null },
    updatedAt: { type: String, required: true },
  },
  genericOptions
);

export const MongoModels = {
  hostUsers: mongoose.models.HostUser || mongoose.model('HostUser', HostUserSchema),
  stocks: mongoose.models.StockConfig || mongoose.model('StockConfig', StockConfigSchema),
  sessions: mongoose.models.TradingSession || mongoose.model('TradingSession', TradingSessionSchema),
  pricePoints: mongoose.models.PricePoint || mongoose.model('PricePoint', PricePointSchema),
  news: mongoose.models.MarketNews || mongoose.model('MarketNews', MarketNewsSchema),
  newsImpacts: mongoose.models.NewsImpact || mongoose.model('NewsImpact', NewsImpactSchema),
  scenarios: mongoose.models.MarketScenario || mongoose.model('MarketScenario', MarketScenarioSchema),
  scheduledEvents:
    mongoose.models.ScheduledEvent || mongoose.model('ScheduledEvent', ScheduledEventSchema),
  activityLogs: mongoose.models.ActivityLog || mongoose.model('ActivityLog', ActivityLogSchema),
  settings: mongoose.models.AppSettings || mongoose.model('AppSettings', AppSettingsSchema),
  showStates: mongoose.models.InfinityShow || mongoose.model('InfinityShow', InfinityShowSchema),
};
