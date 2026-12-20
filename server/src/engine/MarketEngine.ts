import crypto from 'crypto';
import type { Server as SocketIOServer } from 'socket.io';
import { db } from '../db/store.js';
import { STOCK_SYMBOLS } from '../db/seed.js';
import { infinityShow } from './InfinityShowController.js';
import type {
  ActiveTargetMovement,
  ActivityLogDoc,
  AppSettingsDoc,
  MarketDirection,
  MarketNewsDoc,
  MarketScenarioDoc,
  NewsImpactDoc,
  NewsStockImpact,
  OperatingMode,
  PricePointDoc,
  PublicMarketState,
  PublicNewsItem,
  PublicStockState,
  ScenarioStockAction,
  SessionStockSnapshot,
  StockConfigDoc,
  StockSymbol,
  TradingSessionDoc,
  VolatilityLevel,
} from '../types.js';

const MIN_PRICE = 1; // Always strictly positive
const TICK_INTERVAL_MS = 2000;

export function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

function clampPrice(val: number): number {
  if (!Number.isFinite(val)) return MIN_PRICE;
  return round2(Math.max(MIN_PRICE, val));
}

function gaussianRandom(): number {
  // Box-Muller transform for realistic smooth distribution
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

const DIRECTION_DRIFT_PCT: Record<MarketDirection, number> = {
  strong_bullish: 0.0042, // ~+0.42% mean drift per 2s tick
  bullish: 0.0018, // ~+0.18% mean drift per 2s tick
  neutral: 0.0,
  bearish: -0.0018,
  strong_bearish: -0.0042,
};

const VOLATILITY_SIGMA_PCT: Record<VolatilityLevel, number> = {
  low: 0.0018, // ~0.18% std dev per tick
  medium: 0.0045, // ~0.45% std dev per tick
  high: 0.0095, // ~0.95% std dev per tick
};

const TARGET_NOISE_SCALE: Record<VolatilityLevel, number> = {
  low: 0.0014,
  medium: 0.0036,
  high: 0.0072,
};

const MAX_AUTO_STEP_PCT: Record<VolatilityLevel, number> = {
  low: 0.008,
  medium: 0.018,
  high: 0.032,
};

export interface AdjustRequest {
  symbol: StockSymbol;
  method: 'exact' | 'fixed' | 'percent' | 'target';
  value: number;
  durationSec?: number;
  delaySec?: number;
  volatility?: VolatilityLevel;
  afterAction?: 'hold' | 'auto';
  expectedRevision?: number;
  overrideExisting?: boolean;
  actor: string;
  source?: 'manual' | 'news' | 'scenario';
  label?: string;
  followUp?: ActiveTargetMovement['followUp'];
}

export class MarketEngine {
  private io: SocketIOServer | null = null;
  private tickTimer: NodeJS.Timeout | null = null;
  private secondTimer: NodeJS.Timeout | null = null;
  private isTicking = false;
  private stocks: StockConfigDoc[] = [];
  private session!: TradingSessionDoc;
  private settings!: AppSettingsDoc;
  private history: PricePointDoc[] = [];
  private news: MarketNewsDoc[] = [];
  private newsImpacts: Map<string, NewsImpactDoc> = new Map();
  private scenarios: MarketScenarioDoc[] = [];
  private listenersReady = false;
  private secondCounter = 0;

  async init(io: SocketIOServer): Promise<void> {
    this.io = io;
    await this.reloadFromDb();
    await infinityShow.init(io, {
      getStocks: () => this.stocks,
      getSessionId: () => this.session.id,
      getSessionStatus: () => this.session.status,
      getSessionDurationSec: () => this.session.durationSec,
      getSessionRemainingSec: () => this.session.remainingSec,
      openRoundMarket: async (round, carryForwardPrices, defaultDurationSec, actor) => {
        await this.openRoundMarket(round, carryForwardPrices, defaultDurationSec, actor);
      },
      prepareRoundMarket: async (round, carryForwardPrices, durationSec, actor) => {
        await this.prepareRoundMarket(round, carryForwardPrices, durationSec, actor);
      },
      setCurrentRoundDuration: async (durationSec, actor) => {
        await this.setCurrentRoundDuration(durationSec, actor);
      },
      pauseRoundMarket: async (actor) => {
        if (this.session.status === 'open') {
          await this.pauseMarket(actor);
        }
      },
      resumeRoundMarket: async (actor) => {
        if (this.session.status === 'paused') {
          await this.resumeMarket(actor);
        }
      },
      closeRoundMarket: async (actor) => {
        if (this.session.status !== 'closed') {
          await this.closeMarket(actor);
        }
      },
      broadcastState: () => this.broadcastFullState(),
      logActivity: (actor, category, action, details, metadata) =>
        this.logActivity(actor, category, action, details, metadata),
    });
    this.startLoops();
    this.listenersReady = true;
    console.log(
      `[Engine] Ready — session "${this.session.name}" (${this.session.status}), ${this.stocks.length} stocks, ${this.history.length} history points`
    );
  }

  public async reloadFromDb(): Promise<void> {
    const [stocks, sessions, settings, news, impacts, scenarios] = await Promise.all([
      db.stocks.findAll(),
      db.sessions.findAll(),
      db.settings.findById('default-settings'),
      db.news.findAll(),
      db.newsImpacts.findAll(),
      db.scenarios.findAll(),
    ]);

    this.stocks = stocks.sort((a, b) => a.order - b.order);
    const current = sessions.find((s) => s.isCurrent) ?? sessions[0];
    if (!current) {
      throw new Error('No trading session found in database');
    }
    this.session = current;
    this.settings = settings ?? {
      id: 'default-settings',
      brandTitle: 'Vittaksh 2026',
      eventSubtitle: 'Vittaksh 2026',
      exchangeTitle: 'Virtual Stock Exchange',
      simulationNotice:
        'SIMULATED MARKET DATA — All prices are fictional and organizer-controlled for competition use.',
      defaultTickMs: 2000,
      displaySlug: 'live',
      autoCloseAtZero: true,
      updatedAt: new Date().toISOString(),
    };
    this.news = news;
    this.newsImpacts = new Map(impacts.map((imp) => [imp.newsId, imp]));
    this.scenarios = scenarios;

    const history = await db.pricePoints.findBy({ sessionId: this.session.id });
    this.history = history.sort((a, b) => a.elapsedSec - b.elapsedSec || a.timestamp.localeCompare(b.timestamp));
  }

  private startLoops(): void {
    this.stopLoops(false);
    // 1-second timer keeps countdown accurate and triggers market ticks every 2 seconds
    this.secondTimer = setInterval(() => {
      void this.onOneSecondElapsed();
    }, 1000);
  }

  public stopLoops(stopInfinity = false): void {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    if (this.secondTimer) {
      clearInterval(this.secondTimer);
      this.secondTimer = null;
    }
    if (stopInfinity) {
      infinityShow.stopLoop();
    }
  }

  private async onOneSecondElapsed(): Promise<void> {
    if (this.isTicking || this.session.status !== 'open') return;
    this.isTicking = true;
    try {
      this.secondCounter += 1;
      const now = new Date().toISOString();
      this.session.elapsedSec += 1;
      this.session.remainingSec = Math.max(0, this.session.remainingSec - 1);
      this.session.updatedAt = now;

      // Advance reaction delays & check scheduled news/scenarios even when timer ticks
      const shouldPriceTick = this.secondCounter % 2 === 0;

      if (!this.session.pricesFrozen) {
        // Count down 1s on active target reaction delays for accuracy
        for (const stock of this.stocks) {
          if (stock.frozen) continue;
          if (stock.mode === 'target' && stock.activeTarget && stock.activeTarget.delayRemainingSec > 0) {
            stock.activeTarget.delayRemainingSec = Math.max(0, stock.activeTarget.delayRemainingSec - 1);
            await db.stocks.upsert(stock);
          }
        }
      }

      // Trigger scheduled news & scheduled scenarios matching current elapsed time
      await this.processScheduledTriggers();

      // Every 2 seconds, execute price simulation tick if prices are not frozen
      if (shouldPriceTick && !this.session.pricesFrozen) {
        await this.executePriceTick(now);
      } else {
        await db.sessions.updateById(this.session.id, {
          elapsedSec: this.session.elapsedSec,
          remainingSec: this.session.remainingSec,
          updatedAt: now,
        });
        this.emitTimerTick();
      }

      // Auto-close when countdown hits zero
      if (this.session.remainingSec <= 0 && this.settings.autoCloseAtZero) {
        await this.closeMarket('system');
      }
    } catch (err) {
      console.error('[Engine] Error in tick loop:', err);
    } finally {
      this.isTicking = false;
    }
  }

  private async processScheduledTriggers(): Promise<void> {
    if (this.session.status !== 'open') return;

    // 1. Scheduled news by elapsed time
    const dueNews = this.news.filter(
      (n) =>
        n.status === 'scheduled' &&
        n.scheduleMode === 'elapsed' &&
        n.scheduledAtElapsedSec !== null &&
        this.session.elapsedSec >= n.scheduledAtElapsedSec &&
        (n.sessionId === null || n.sessionId === this.session.id)
    );

    for (const item of dueNews) {
      await this.publishNews(item.id, 'scheduler');
    }

    // 2. Scheduled scenarios by elapsed time
    const dueScenarios = this.scenarios.filter(
      (sc) =>
        sc.scheduledAtElapsedSec !== null &&
        this.session.elapsedSec >= sc.scheduledAtElapsedSec &&
        (sc.scheduledSessionId === null || sc.scheduledSessionId === this.session.id)
    );

    for (const sc of dueScenarios) {
      // Clear schedule before activating to avoid double firing
      sc.scheduledAtElapsedSec = null;
      await db.scenarios.updateById(sc.id, {
        scheduledAtElapsedSec: null,
        updatedAt: new Date().toISOString(),
      });
      await this.activateScenario(sc.id, 'scheduler');
    }
  }

  public async executePriceTick(timestamp = new Date().toISOString()): Promise<void> {
    if (this.session.status !== 'open' || this.session.pricesFrozen) return;

    const pricesSnapshot: Record<StockSymbol, number> = {} as Record<StockSymbol, number>;
    let anyChanged = false;

    for (const stock of this.stocks) {
      if (stock.frozen) {
        pricesSnapshot[stock.symbol] = stock.currentPrice;
        continue;
      }

      const prev = stock.currentPrice;
      let next = prev;

      if (stock.mode === 'manual') {
        next = prev;
      } else if (stock.mode === 'auto') {
        const drift = DIRECTION_DRIFT_PCT[stock.direction];
        const sigma = VOLATILITY_SIGMA_PCT[stock.volatility];
        const maxStep = MAX_AUTO_STEP_PCT[stock.volatility];
        let pctChange = drift + gaussianRandom() * sigma;
        pctChange = Math.max(-maxStep, Math.min(maxStep, pctChange));
        // Subtle mean-reversion guard if price gets extraordinarily low
        if (prev < 150 && pctChange < 0) {
          pctChange *= 0.25;
        }
        next = clampPrice(prev * (1 + pctChange));
      } else if (stock.mode === 'target' && stock.activeTarget) {
        const tgt = stock.activeTarget;
        if (tgt.delayRemainingSec > 0) {
          // Wait for delay while keeping price steady
          next = prev;
        } else {
          tgt.elapsedSec += 2;
          const remaining = Math.max(0, tgt.totalDurationSec - tgt.elapsedSec);

          if (remaining <= 0) {
            // Guarantee EXACT target arrival on completion
            next = clampPrice(tgt.targetPrice);

            // Check if there is a chained follow-up movement (e.g., rally followed by correction)
            if (tgt.followUp) {
              const fu = tgt.followUp;
              stock.activeTarget = {
                id: `tgt-${crypto.randomUUID()}`,
                targetPrice: clampPrice(fu.targetPrice),
                startPrice: next,
                totalDurationSec: Math.max(2, fu.durationSec),
                elapsedSec: 0,
                delayRemainingSec: Math.max(0, fu.delaySec),
                volatility: fu.volatility,
                afterAction: fu.afterAction,
                source: tgt.source,
                label: fu.label ?? `${tgt.label ?? 'Target'} — Phase 2`,
                startedAt: timestamp,
                followUp: null,
              };
            } else {
              const after = tgt.afterAction;
              stock.activeTarget = null;
              stock.mode = after === 'auto' ? 'auto' : 'manual';
            }
          } else {
            // Brownian-bridge style interpolation towards target price
            // Remaining fraction of steps: step takes 2s
            const stepsLeft = Math.max(1, (remaining + 2) / 2);
            const expectedStep = (tgt.targetPrice - prev) / stepsLeft;
            // Taper noise smoothly to 0 as progress approaches 100%
            const progress = Math.min(1, tgt.elapsedSec / Math.max(2, tgt.totalDurationSec));
            const bridgeScale = Math.sqrt(Math.max(0, 1 - progress * progress));
            const noisePct = gaussianRandom() * TARGET_NOISE_SCALE[tgt.volatility] * bridgeScale;
            const noiseAmount = prev * noisePct;
            // Keep noise from wildly fighting the final third of the move
            const maxAllowedNoise = Math.abs(tgt.targetPrice - tgt.startPrice) * 0.14 * bridgeScale + prev * 0.002 * bridgeScale;
            const clampedNoise = Math.max(-maxAllowedNoise, Math.min(maxAllowedNoise, noiseAmount));
            next = clampPrice(prev + expectedStep + clampedNoise);
          }
        }
      }

      stock.previousPrice = prev;
      stock.currentPrice = next;
      if (next > stock.sessionHigh) stock.sessionHigh = next;
      if (next < stock.sessionLow) stock.sessionLow = next;
      if (next !== prev || stock.activeTarget !== null) {
        anyChanged = true;
      }
      stock.revision += 1;
      stock.updatedAt = timestamp;
      pricesSnapshot[stock.symbol] = next;
    }

    // Record every tick snapshot in session history
    const point: PricePointDoc = {
      id: `pt-${crypto.randomUUID()}`,
      sessionId: this.session.id,
      timestamp,
      elapsedSec: this.session.elapsedSec,
      reason: 'tick',
      prices: pricesSnapshot,
    };
    this.history.push(point);

    // Persist asynchronously without blocking tick cadence
    await Promise.all([
      ...this.stocks.map((s) => db.stocks.upsert(s)),
      db.pricePoints.upsert(point),
      db.sessions.updateById(this.session.id, {
        elapsedSec: this.session.elapsedSec,
        remainingSec: this.session.remainingSec,
        updatedAt: timestamp,
      }),
    ]);

    if (anyChanged || this.listenersReady) {
      this.broadcastTick(point);
    }
  }

  private async recordInstantPoint(reason: PricePointDoc['reason']): Promise<PricePointDoc> {
    const now = new Date().toISOString();
    const prices = {} as Record<StockSymbol, number>;
    for (const s of this.stocks) {
      prices[s.symbol] = s.currentPrice;
    }
    const point: PricePointDoc = {
      id: `pt-${crypto.randomUUID()}`,
      sessionId: this.session.id,
      timestamp: now,
      elapsedSec: this.session.elapsedSec,
      reason,
      prices,
    };
    this.history.push(point);
    await db.pricePoints.upsert(point);
    return point;
  }

  public getPublicStocks(): PublicStockState[] {
    return this.stocks
      .slice()
      .sort((a, b) => a.order - b.order)
      .map((s) => {
        const change = round2(s.currentPrice - s.openingPrice);
        const percentChange =
          s.openingPrice > 0 ? round2(((s.currentPrice - s.openingPrice) / s.openingPrice) * 100) : 0;
        const lastTickDelta = round2(s.currentPrice - s.previousPrice);
        return {
          symbol: s.symbol,
          name: s.name,
          shortName: s.shortName,
          sector: s.sector,
          color: s.color,
          order: s.order,
          openingPrice: s.openingPrice,
          currentPrice: s.currentPrice,
          previousPrice: s.previousPrice,
          change,
          percentChange,
          sessionHigh: s.sessionHigh,
          sessionLow: s.sessionLow,
          lastTickDelta,
          frozen: s.frozen,
        };
      });
  }

  public getPublicNews(): PublicNewsItem[] {
    return this.news
      .filter((n) => n.status === 'published' && n.publishedAt !== null)
      .sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''))
      .map((n) => ({
        id: n.id,
        headline: n.headline,
        description: n.description,
        category: n.category,
        isBreaking: n.isBreaking,
        stockSymbols: n.stockSymbols,
        publishedAt: n.publishedAt!,
        publishedElapsedSec: n.publishedElapsedSec,
        hiddenFromDisplay: n.hiddenFromDisplay,
      }));
  }

  public getPublicState(): PublicMarketState {
    return {
      serverTime: new Date().toISOString(),
      settings: {
        brandTitle: this.settings.brandTitle,
        eventSubtitle: this.settings.eventSubtitle,
        exchangeTitle: this.settings.exchangeTitle,
        simulationNotice: this.settings.simulationNotice,
      },
      session: {
        id: this.session.id,
        name: this.session.name,
        roundNumber: this.session.roundNumber,
        durationSec: this.session.durationSec,
        remainingSec: this.session.remainingSec,
        elapsedSec: this.session.elapsedSec,
        status: this.session.status,
        pricesFrozen: this.session.pricesFrozen,
        startedAt: this.session.startedAt,
        endedAt: this.session.endedAt,
        finalSummary: this.session.finalSummary,
      },
      stocks: this.getPublicStocks(),
      history: this.history,
      news: this.getPublicNews(),
      infinityShow: infinityShow.getPublicState(),
      rehearsal: infinityShow.getRehearsalState(),
    };
  }

  public getHostSnapshot() {
    return {
      serverTime: new Date().toISOString(),
      dbBackend: db.backend,
      dbConnectionDetail: db.connectionDetail,
      settings: this.settings,
      session: this.session,
      stocks: this.stocks.slice().sort((a, b) => a.order - b.order),
      history: this.history,
      news: this.news
        .slice()
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((n) => ({
          ...n,
          impacts: this.newsImpacts.get(n.id)?.impacts ?? [],
        })),
      scenarios: this.scenarios.slice().sort((a, b) => Number(b.isPreset) - Number(a.isPreset) || a.name.localeCompare(b.name)),
      infinity: infinityShow.getHostInfo(),
    };
  }

  private emitTimerTick(): void {
    if (!this.io) return;
    const payload = {
      remainingSec: this.session.remainingSec,
      elapsedSec: this.session.elapsedSec,
      status: this.session.status,
      pricesFrozen: this.session.pricesFrozen,
      serverTime: new Date().toISOString(),
    };
    this.io.to('public').emit('market:timer', payload);
    this.io.to('host').emit('market:timer', payload);
  }

  private broadcastTick(point: PricePointDoc): void {
    if (!this.io) return;
    const publicPayload = {
      serverTime: new Date().toISOString(),
      session: {
        id: this.session.id,
        status: this.session.status,
        remainingSec: this.session.remainingSec,
        elapsedSec: this.session.elapsedSec,
        pricesFrozen: this.session.pricesFrozen,
      },
      stocks: this.getPublicStocks(),
      point,
    };
    this.io.to('public').emit('market:tick', publicPayload);

    this.io.to('host').emit('host:tick', {
      ...publicPayload,
      stocksFull: this.stocks.slice().sort((a, b) => a.order - b.order),
      activeScenarioName: this.session.activeScenarioName,
    });
  }

  public broadcastFullState(): void {
    if (!this.io) return;
    this.io.to('public').emit('market:state', this.getPublicState());
    this.io.to('host').emit('host:state', this.getHostSnapshot());
  }

  private async logActivity(
    actor: string,
    category: ActivityLogDoc['category'],
    action: string,
    details: string,
    metadata?: Record<string, unknown>
  ): Promise<void> {
    const entry: ActivityLogDoc = {
      id: `log-${crypto.randomUUID()}`,
      sessionId: this.session?.id ?? null,
      actor,
      category,
      action,
      details,
      metadata,
      timestamp: new Date().toISOString(),
    };
    await db.activityLogs.upsert(entry);
    this.io?.to('host').emit('host:log', entry);
  }

  private computeFinalSummary(): NonNullable<TradingSessionDoc['finalSummary']> {
    const stocks: SessionStockSnapshot[] = this.stocks
      .slice()
      .sort((a, b) => a.order - b.order)
      .map((s) => {
        const change = round2(s.currentPrice - s.openingPrice);
        const percentChange =
          s.openingPrice > 0 ? round2((change / s.openingPrice) * 100) : 0;
        return {
          symbol: s.symbol,
          name: s.name,
          openingPrice: s.openingPrice,
          closingPrice: s.currentPrice,
          sessionHigh: s.sessionHigh,
          sessionLow: s.sessionLow,
          change,
          percentChange,
        };
      });

    const sorted = [...stocks].sort((a, b) => b.percentChange - a.percentChange);
    return {
      stocks,
      topGainer: sorted[0] ?? null,
      topLoser: sorted[sorted.length - 1] ?? null,
      completedAt: new Date().toISOString(),
    };
  }

  // ========================
  // PRICE & STOCK CONTROLS
  // ========================

  public async adjustStockPrice(req: AdjustRequest): Promise<{
    stock: StockConfigDoc;
    preview: {
      currentPrice: number;
      newPrice: number;
      diff: number;
      percentChange: number;
      durationSec: number;
    };
  }> {
    const stock = this.stocks.find((s) => s.symbol === req.symbol);
    if (!stock) throw new Error(`Unknown stock symbol: ${req.symbol}`);

    if (req.expectedRevision !== undefined && req.expectedRevision !== stock.revision && !req.overrideExisting) {
      throw new Error('Stock state changed by another request. Please refresh and retry.');
    }

    const currentPrice = stock.currentPrice;
    let targetPrice = currentPrice;

    if (req.method === 'exact' || req.method === 'target') {
      targetPrice = clampPrice(req.value);
    } else if (req.method === 'fixed') {
      targetPrice = clampPrice(currentPrice + req.value);
    } else if (req.method === 'percent') {
      targetPrice = clampPrice(currentPrice * (1 + req.value / 100));
    }

    const diff = round2(targetPrice - currentPrice);
    const percentChange = currentPrice > 0 ? round2((diff / currentPrice) * 100) : 0;
    const now = new Date().toISOString();

    if (req.method === 'target') {
      const durationSec = Math.max(2, Math.round(req.durationSec ?? 60));
      const delaySec = Math.max(0, Math.round(req.delaySec ?? 0));

      // Single active instruction guarantee — replaces any existing target movement
      stock.mode = 'target';
      stock.activeTarget = {
        id: `tgt-${crypto.randomUUID()}`,
        targetPrice,
        startPrice: currentPrice,
        totalDurationSec: durationSec,
        elapsedSec: 0,
        delayRemainingSec: delaySec,
        volatility: req.volatility ?? stock.volatility,
        afterAction: req.afterAction ?? 'hold',
        source: req.source ?? 'manual',
        label: req.label ?? 'Target Adjustment',
        startedAt: now,
        followUp: req.followUp ?? null,
      };
      stock.revision += 1;
      stock.updatedAt = now;
      await db.stocks.upsert(stock);

      await this.logActivity(
        req.actor,
        'price',
        'Target movement set',
        `${stock.symbol}: ₹${currentPrice.toFixed(2)} → ₹${targetPrice.toFixed(2)} (${percentChange >= 0 ? '+' : ''}${percentChange}%) over ${durationSec}s${delaySec > 0 ? ` (delay ${delaySec}s)` : ''}`,
        { symbol: stock.symbol, method: req.method, targetPrice, durationSec, delaySec, source: req.source ?? 'manual' }
      );
      this.broadcastFullState();
      return {
        stock,
        preview: { currentPrice, newPrice: targetPrice, diff, percentChange, durationSec },
      };
    }

    // Immediate adjustment (exact, fixed, percent) — manual override clears any active automated target
    stock.previousPrice = currentPrice;
    stock.currentPrice = targetPrice;
    if (targetPrice > stock.sessionHigh) stock.sessionHigh = targetPrice;
    if (targetPrice < stock.sessionLow) stock.sessionLow = targetPrice;
    if (req.overrideExisting !== false) {
      stock.activeTarget = null;
      if (stock.mode === 'target') stock.mode = 'manual';
    }
    stock.revision += 1;
    stock.updatedAt = now;

    await db.stocks.upsert(stock);
    const point = await this.recordInstantPoint(
      req.source === 'news' ? 'news' : req.source === 'scenario' ? 'scenario' : 'manual'
    );

    await this.logActivity(
      req.actor,
      'price',
      `Price adjusted (${req.method})`,
      `${stock.symbol}: ₹${currentPrice.toFixed(2)} → ₹${targetPrice.toFixed(2)} (${diff >= 0 ? '+' : ''}₹${diff.toFixed(2)} / ${percentChange >= 0 ? '+' : ''}${percentChange}%)`,
      { symbol: stock.symbol, method: req.method, previousPrice: currentPrice, newPrice: targetPrice, source: req.source ?? 'manual' }
    );

    this.broadcastTick(point);
    return {
      stock,
      preview: { currentPrice, newPrice: targetPrice, diff, percentChange, durationSec: 0 },
    };
  }

  public async updateStockConfig(
    symbol: StockSymbol,
    patch: {
      openingPrice?: number;
      mode?: OperatingMode;
      direction?: MarketDirection;
      volatility?: VolatilityLevel;
      frozen?: boolean;
      cancelTarget?: boolean;
    },
    actor: string
  ): Promise<StockConfigDoc> {
    const stock = this.stocks.find((s) => s.symbol === symbol);
    if (!stock) throw new Error(`Unknown stock symbol: ${symbol}`);

    const now = new Date().toISOString();
    const notes: string[] = [];

    if (patch.openingPrice !== undefined) {
      if (this.session.status === 'open') {
        throw new Error('Opening prices can only be edited before the market opens or after reset.');
      }
      const nextOpen = clampPrice(patch.openingPrice);
      if (nextOpen < 1500 || nextOpen > 2000) {
        throw new Error('Opening price must be between ₹1,500 and ₹2,000.');
      }
      stock.openingPrice = nextOpen;
      stock.currentPrice = nextOpen;
      stock.previousPrice = nextOpen;
      stock.sessionHigh = nextOpen;
      stock.sessionLow = nextOpen;
      this.session.openingPrices[symbol] = nextOpen;
      await db.sessions.updateById(this.session.id, {
        openingPrices: this.session.openingPrices,
        updatedAt: now,
      });
      notes.push(`opening price ₹${nextOpen.toFixed(2)}`);
    }

    if (patch.cancelTarget) {
      stock.activeTarget = null;
      if (stock.mode === 'target') stock.mode = 'manual';
      notes.push('cancelled active target');
    }

    if (patch.mode !== undefined) {
      if (patch.mode !== 'target') {
        stock.activeTarget = null;
      }
      stock.mode = patch.mode;
      notes.push(`mode → ${patch.mode}`);
    }

    if (patch.direction !== undefined) {
      stock.direction = patch.direction;
      notes.push(`direction → ${patch.direction}`);
    }

    if (patch.volatility !== undefined) {
      stock.volatility = patch.volatility;
      if (stock.activeTarget) {
        stock.activeTarget.volatility = patch.volatility;
      }
      notes.push(`volatility → ${patch.volatility}`);
    }

    if (patch.frozen !== undefined) {
      stock.frozen = patch.frozen;
      notes.push(patch.frozen ? 'frozen' : 'resumed');
    }

    stock.revision += 1;
    stock.updatedAt = now;
    await db.stocks.upsert(stock);

    if (patch.openingPrice !== undefined) {
      if (this.history.length <= 1) {
        this.history = [];
        await db.pricePoints.deleteBy({ sessionId: this.session.id });
      }
      await this.recordInstantPoint('open');
    }

    await this.logActivity(
      actor,
      'mode',
      'Stock config updated',
      `${symbol}: ${notes.join(', ') || 'no change'}`,
      { symbol, patch }
    );

    this.broadcastFullState();
    return stock;
  }

  public async bulkSetMode(
    payload: {
      mode?: OperatingMode;
      direction?: MarketDirection;
      volatility?: VolatilityLevel;
      frozen?: boolean;
    },
    actor: string
  ): Promise<void> {
    const now = new Date().toISOString();
    for (const stock of this.stocks) {
      if (payload.mode !== undefined) {
        stock.mode = payload.mode;
        if (payload.mode !== 'target') stock.activeTarget = null;
      }
      if (payload.direction !== undefined) stock.direction = payload.direction;
      if (payload.volatility !== undefined) stock.volatility = payload.volatility;
      if (payload.frozen !== undefined) stock.frozen = payload.frozen;
      stock.revision += 1;
      stock.updatedAt = now;
      await db.stocks.upsert(stock);
    }

    await this.logActivity(
      actor,
      'mode',
      'Bulk stock update',
      `Applied to all 5 stocks: ${JSON.stringify(payload)}`,
      payload
    );
    this.broadcastFullState();
  }

  // ========================
  // SESSION LIFECYCLE
  // ========================

  public async openMarket(actor: string): Promise<TradingSessionDoc> {
    if (this.session.status === 'closed') {
      throw new Error('This trading session is already closed. Reset it or create a new round.');
    }
    const now = new Date().toISOString();
    this.session.status = 'open';
    this.session.pricesFrozen = false;
    if (!this.session.startedAt) {
      this.session.startedAt = now;
      // Record opening baseline if history is empty
      if (this.history.length === 0) {
        await this.recordInstantPoint('open');
      }
    }
    this.session.updatedAt = now;
    await db.sessions.upsert(this.session);

    await this.logActivity(
      actor,
      'session',
      'Market opened',
      `Opened "${this.session.name}" (${this.session.remainingSec}s remaining)`
    );
    this.broadcastFullState();
    return this.session;
  }

  public async pauseMarket(actor: string): Promise<TradingSessionDoc> {
    if (this.session.status !== 'open') {
      throw new Error('Market can only be paused while open.');
    }
    const now = new Date().toISOString();
    this.session.status = 'paused';
    this.session.updatedAt = now;
    await db.sessions.upsert(this.session);

    await this.logActivity(
      actor,
      'session',
      'Market paused',
      `Paused "${this.session.name}" at ${this.session.elapsedSec}s elapsed (${this.session.remainingSec}s left)`
    );
    this.broadcastFullState();
    return this.session;
  }

  public async resumeMarket(actor: string): Promise<TradingSessionDoc> {
    if (this.session.status !== 'paused') {
      throw new Error('Market can only be resumed from a paused state.');
    }
    const now = new Date().toISOString();
    this.session.status = 'open';
    this.session.updatedAt = now;
    await db.sessions.upsert(this.session);

    await this.logActivity(
      actor,
      'session',
      'Market resumed',
      `Resumed "${this.session.name}" with ${this.session.remainingSec}s remaining`
    );
    this.broadcastFullState();
    return this.session;
  }

  public async setPricesFrozen(frozen: boolean, actor: string): Promise<TradingSessionDoc> {
    const now = new Date().toISOString();
    this.session.pricesFrozen = frozen;
    this.session.updatedAt = now;
    await db.sessions.upsert(this.session);

    await this.logActivity(
      actor,
      'session',
      frozen ? 'Prices frozen' : 'Prices unfrozen',
      frozen
        ? 'Froze all stock price movements while countdown timer continues'
        : 'Resumed stock price movements'
    );
    this.broadcastFullState();
    return this.session;
  }

  public async closeMarket(actor: string): Promise<TradingSessionDoc> {
    if (this.session.status === 'closed') return this.session;
    const now = new Date().toISOString();

    // Stop all automated target movements
    for (const s of this.stocks) {
      s.activeTarget = null;
      s.updatedAt = now;
      await db.stocks.upsert(s);
    }

    this.session.status = 'closed';
    this.session.pricesFrozen = true;
    this.session.endedAt = now;
    this.session.activeScenarioId = null;
    this.session.activeScenarioName = null;
    this.session.finalSummary = this.computeFinalSummary();
    this.session.updatedAt = now;

    await this.recordInstantPoint('close');
    await db.sessions.upsert(this.session);

    await this.logActivity(
      actor,
      'session',
      'Market closed',
      `Closed "${this.session.name}". Top gainer: ${this.session.finalSummary.topGainer?.symbol ?? 'N/A'} (${this.session.finalSummary.topGainer?.percentChange ?? 0}%)`
    );
    await infinityShow.onMarketClosed(actor);
    this.broadcastFullState();
    return this.session;
  }

  /**
   * Opens Round N (1..6) inside the Infinity Exchange while preserving ALL price history
   * and carrying closing prices cleanly forward as the next round's opening snapshot.
   */
  /**
   * Prepare the next round WITHOUT starting the market timer or moving prices.
   * Carries forward closing prices as opening prices and resets timer to configured duration (default 10 min).
   */
  public async prepareRoundMarket(
    round: number,
    carryForwardPrices: Record<StockSymbol, number> | null,
    durationSec: number,
    actor: string
  ): Promise<TradingSessionDoc> {
    const now = new Date().toISOString();
    const targetDuration = Math.max(60, Math.round(durationSec || 600));
    const stoneNames = ['Power', 'Space', 'Reality', 'Soul', 'Time', 'Mind'];
    const stoneLabel = stoneNames[round - 1];

    for (const s of this.stocks) {
      const nextOpen =
        carryForwardPrices && Number.isFinite(carryForwardPrices[s.symbol])
          ? clampPrice(carryForwardPrices[s.symbol])
          : s.currentPrice;
      s.openingPrice = nextOpen;
      s.currentPrice = nextOpen;
      s.previousPrice = nextOpen;
      s.sessionHigh = nextOpen;
      s.sessionLow = nextOpen;
      s.activeTarget = null;
      s.frozen = false;
      s.revision += 1;
      s.updatedAt = now;
      this.session.openingPrices[s.symbol] = nextOpen;
      await db.stocks.upsert(s);
    }

    this.session.roundNumber = round;
    this.session.name = stoneLabel ? `Round ${round} — ${stoneLabel} Stone` : `Round ${round}`;
    this.session.status = 'ready';
    this.session.pricesFrozen = true;
    this.session.elapsedSec = 0;
    this.session.durationSec = targetDuration;
    this.session.remainingSec = targetDuration;
    this.session.startedAt = null;
    this.session.endedAt = null;
    this.session.finalSummary = null;
    this.session.updatedAt = now;

    await db.sessions.upsert(this.session);
    await this.logActivity(
      actor,
      'session',
      `Prepared Round ${round} (Ready)`,
      `Carried forward prices; timer set to ${Math.round(targetDuration / 60)}m (${targetDuration}s). Market NOT started yet.`
    );
    this.broadcastFullState();
    return this.session;
  }

  public async setCurrentRoundDuration(durationSec: number, actor: string): Promise<void> {
    const dur = Math.max(60, Math.round(durationSec));
    if (this.session.status === 'ready') {
      this.session.durationSec = dur;
      this.session.remainingSec = dur;
      this.session.updatedAt = new Date().toISOString();
      await db.sessions.upsert(this.session);
      await this.logActivity(
        actor,
        'settings',
        'Updated round duration',
        `Round ${this.session.roundNumber} timer set to ${Math.round(dur / 60)}m (${dur}s)`
      );
      this.broadcastFullState();
    }
  }

  public async openRoundMarket(
    round: number,
    carryForwardPrices: Record<StockSymbol, number> | null,
    defaultDurationSec: number,
    actor: string
  ): Promise<TradingSessionDoc> {
    const now = new Date().toISOString();
    const targetDuration = Math.max(60, Math.round(defaultDurationSec || 600));
    const alreadyStaged = this.session.status === 'ready' && this.session.roundNumber === round;

    if (!alreadyStaged) {
      for (const s of this.stocks) {
        const nextOpen =
          carryForwardPrices && Number.isFinite(carryForwardPrices[s.symbol])
            ? clampPrice(carryForwardPrices[s.symbol])
            : s.currentPrice;
        s.openingPrice = nextOpen;
        s.currentPrice = nextOpen;
        s.previousPrice = nextOpen;
        s.sessionHigh = Math.max(nextOpen, s.currentPrice);
        s.sessionLow = Math.min(nextOpen, s.currentPrice);
        s.activeTarget = null;
        s.frozen = false;
        s.revision += 1;
        s.updatedAt = now;
        this.session.openingPrices[s.symbol] = nextOpen;
        await db.stocks.upsert(s);
      }
    }

    // ALWAYS reset trading timer cleanly to configured round duration (default 10 min / 600s)
    this.session.roundNumber = round;
    const stoneNames = ['Power', 'Space', 'Reality', 'Soul', 'Time', 'Mind'];
    const stoneLabel = stoneNames[round - 1];
    this.session.name = stoneLabel ? `Round ${round} — ${stoneLabel} Stone` : `Round ${round}`;
    this.session.status = 'open';
    this.session.pricesFrozen = false;
    this.session.elapsedSec = alreadyStaged ? 0 : this.session.elapsedSec;
    this.session.durationSec = targetDuration;
    this.session.remainingSec = targetDuration;
    this.session.startedAt = now;
    this.session.endedAt = null;
    this.session.finalSummary = null;
    this.session.updatedAt = now;

    await this.recordInstantPoint('open');
    await db.sessions.upsert(this.session);

    await this.logActivity(
      actor,
      'session',
      `Round ${round} market opened`,
      `Carried forward prices; full ${Math.round(targetDuration / 60)}m (${targetDuration}s) trading timer started`
    );
    this.broadcastFullState();
    return this.session;
  }

  public async resetMarket(actor: string): Promise<TradingSessionDoc> {
    const now = new Date().toISOString();

    for (const s of this.stocks) {
      const openPrice = clampPrice(this.session.openingPrices[s.symbol] ?? s.openingPrice);
      const initMode = this.session.initialModes?.[s.symbol];
      s.openingPrice = openPrice;
      s.currentPrice = openPrice;
      s.previousPrice = openPrice;
      s.sessionHigh = openPrice;
      s.sessionLow = openPrice;
      s.frozen = false;
      s.activeTarget = null;
      if (initMode) {
        s.mode = initMode.mode;
        s.direction = initMode.direction;
        s.volatility = initMode.volatility;
      }
      s.revision += 1;
      s.updatedAt = now;
      await db.stocks.upsert(s);
    }

    // Clear price history for this session
    await db.pricePoints.deleteBy({ sessionId: this.session.id });
    this.history = [];

    // Restore published news items belonging to scheduled triggers back to scheduled if desired? Keep session clean:
    this.session.status = 'ready';
    this.session.pricesFrozen = false;
    this.session.elapsedSec = 0;
    this.session.remainingSec = this.session.durationSec;
    this.session.startedAt = null;
    this.session.endedAt = null;
    this.session.activeScenarioId = null;
    this.session.activeScenarioName = null;
    this.session.finalSummary = null;
    this.session.updatedAt = now;

    await db.sessions.upsert(this.session);
    await this.recordInstantPoint('reset');

    await this.logActivity(
      actor,
      'session',
      'Market reset',
      `Reset "${this.session.name}" to opening prices and cleared active chart`
    );
    this.broadcastFullState();
    return this.session;
  }

  /**
   * Complete Event Reset: restores default opening prices (₹1,500–₹2,000), clears chart history,
   * sets active session back to Round 1 Ready (10:00), and resets Infinity Show to Standby.
   */
  public async resetFullEvent(actor: string): Promise<TradingSessionDoc> {
    const now = new Date().toISOString();
    const { DEFAULT_STOCKS } = await import('../db/seed.js');
    const defaultsBySymbol = new Map(DEFAULT_STOCKS.map((d) => [d.symbol, d]));

    for (const s of this.stocks) {
      const def = defaultsBySymbol.get(s.symbol);
      const openPrice = clampPrice(def?.openingPrice ?? s.openingPrice);
      s.openingPrice = openPrice;
      s.currentPrice = openPrice;
      s.previousPrice = openPrice;
      s.sessionHigh = openPrice;
      s.sessionLow = openPrice;
      s.frozen = false;
      s.activeTarget = null;
      if (def) {
        s.mode = 'auto';
        s.direction = def.direction;
        s.volatility = def.volatility;
      }
      s.revision += 1;
      s.updatedAt = now;
      this.session.openingPrices[s.symbol] = openPrice;
      await db.stocks.upsert(s);
    }

    await db.pricePoints.deleteBy({ sessionId: this.session.id });
    this.history = [];

    this.session.roundNumber = 1;
    this.session.name = 'Round 1 — Power Stone';
    this.session.status = 'ready';
    this.session.pricesFrozen = false;
    this.session.elapsedSec = 0;
    this.session.durationSec = 600;
    this.session.remainingSec = 600;
    this.session.startedAt = null;
    this.session.endedAt = null;
    this.session.activeScenarioId = null;
    this.session.activeScenarioName = null;
    this.session.finalSummary = null;
    this.session.updatedAt = now;

    await db.sessions.upsert(this.session);
    await this.recordInstantPoint('reset');

    await infinityShow.resetShowOnly(actor);

    await this.logActivity(
      actor,
      'session',
      'Full event reset to Round 1',
      'Restored default opening prices, cleared chart history, reset timer to 10:00, and returned projector to Standby'
    );
    this.broadcastFullState();
    return this.session;
  }

  public async adjustTimer(deltaSec: number, actor: string): Promise<TradingSessionDoc> {
    if (this.session.status === 'closed') {
      throw new Error('Cannot adjust timer on a closed session.');
    }
    const nextRemaining = Math.max(10, this.session.remainingSec + Math.round(deltaSec));
    const appliedDelta = nextRemaining - this.session.remainingSec;
    this.session.remainingSec = nextRemaining;
    // Do NOT shrink durationSec permanently when using -60s during a live round!
    if (this.session.elapsedSec + nextRemaining > this.session.durationSec) {
      this.session.durationSec = this.session.elapsedSec + nextRemaining;
    }
    this.session.updatedAt = new Date().toISOString();
    await db.sessions.upsert(this.session);

    await this.logActivity(
      actor,
      'session',
      'Timer adjusted',
      `${appliedDelta >= 0 ? '+' : ''}${appliedDelta}s → ${this.session.remainingSec}s remaining`
    );
    this.broadcastFullState();
    return this.session;
  }

  public async createSession(
    input: {
      name: string;
      durationSec: number;
      openingPrices?: Partial<Record<StockSymbol, number>>;
      initialModes?: Partial<
        Record<StockSymbol, { mode: OperatingMode; direction: MarketDirection; volatility: VolatilityLevel }>
      >;
      makeCurrent?: boolean;
    },
    actor: string
  ): Promise<TradingSessionDoc> {
    const now = new Date().toISOString();
    const allSessions = await db.sessions.findAll();
    const maxRound = allSessions.reduce((m, s) => Math.max(m, s.roundNumber), 0);

    const openingPrices = {} as Record<StockSymbol, number>;
    const initialModes = {} as TradingSessionDoc['initialModes'];

    for (const s of this.stocks) {
      const provided = input.openingPrices?.[s.symbol];
      const price = provided !== undefined ? clampPrice(provided) : s.openingPrice;
      if (price < 1500 || price > 2000) {
        throw new Error(`Opening price for ${s.symbol} must be between ₹1,500 and ₹2,000.`);
      }
      openingPrices[s.symbol] = price;
      initialModes[s.symbol] = input.initialModes?.[s.symbol] ?? {
        mode: s.mode === 'target' ? 'auto' : s.mode,
        direction: s.direction,
        volatility: s.volatility,
      };
    }

    const session: TradingSessionDoc = {
      id: `session-round-${maxRound + 1}-${crypto.randomBytes(3).toString('hex')}`,
      name: input.name,
      roundNumber: maxRound + 1,
      durationSec: Math.round(input.durationSec),
      remainingSec: Math.round(input.durationSec),
      elapsedSec: 0,
      status: 'ready',
      pricesFrozen: false,
      isCurrent: Boolean(input.makeCurrent),
      openingPrices,
      initialModes,
      startedAt: null,
      endedAt: null,
      activeScenarioId: null,
      activeScenarioName: null,
      finalSummary: null,
      createdAt: now,
      updatedAt: now,
    };

    if (input.makeCurrent) {
      await this.switchToSession(session, actor, true);
    } else {
      await db.sessions.upsert(session);
      await this.logActivity(actor, 'session', 'Session created', `Created "${session.name}"`);
    }

    return session;
  }

  public async activateSessionById(sessionId: string, actor: string): Promise<TradingSessionDoc> {
    const target = await db.sessions.findById(sessionId);
    if (!target) throw new Error('Trading session not found');
    await this.switchToSession(target, actor, false);
    return this.session;
  }

  private async switchToSession(
    target: TradingSessionDoc,
    actor: string,
    isNew: boolean
  ): Promise<void> {
    const now = new Date().toISOString();
    const allSessions = await db.sessions.findAll();
    for (const s of allSessions) {
      if (s.isCurrent && s.id !== target.id) {
        s.isCurrent = false;
        // Pause if switching away from an open session
        if (s.status === 'open') s.status = 'paused';
        s.updatedAt = now;
        await db.sessions.upsert(s);
      }
    }

    target.isCurrent = true;
    target.updatedAt = now;
    await db.sessions.upsert(target);
    this.session = target;

    const existingHistory = await db.pricePoints.findBy({ sessionId: target.id });
    this.history = existingHistory.sort((a, b) => a.elapsedSec - b.elapsedSec);

    // Sync stock states to this session (last known point or opening prices)
    const lastPoint = this.history[this.history.length - 1];
    for (const s of this.stocks) {
      const openPrice = target.openingPrices[s.symbol] ?? s.openingPrice;
      const curPrice = lastPoint?.prices[s.symbol] ?? openPrice;
      const allPrices = this.history.map((pt) => pt.prices[s.symbol]).filter((v) => Number.isFinite(v));
      s.openingPrice = openPrice;
      s.currentPrice = curPrice;
      s.previousPrice = curPrice;
      s.sessionHigh = allPrices.length ? Math.max(...allPrices) : openPrice;
      s.sessionLow = allPrices.length ? Math.min(...allPrices) : openPrice;
      s.activeTarget = null;
      s.frozen = false;
      const im = target.initialModes?.[s.symbol];
      if (im) {
        s.mode = im.mode;
        s.direction = im.direction;
        s.volatility = im.volatility;
      }
      s.revision += 1;
      s.updatedAt = now;
      await db.stocks.upsert(s);
    }

    if (this.history.length === 0) {
      await this.recordInstantPoint('open');
    }

    await this.logActivity(
      actor,
      'session',
      isNew ? 'Session created & activated' : 'Switched trading session',
      `Active round is now "${target.name}"`
    );
    this.broadcastFullState();
  }

  public async updateCurrentSessionMeta(
    patch: {
      name?: string;
      durationSec?: number;
      openingPrices?: Partial<Record<StockSymbol, number>>;
    },
    actor: string
  ): Promise<TradingSessionDoc> {
    const now = new Date().toISOString();
    if (patch.name) this.session.name = patch.name;

    if (patch.durationSec !== undefined && this.session.status === 'ready') {
      this.session.durationSec = Math.round(patch.durationSec);
      this.session.remainingSec = Math.round(patch.durationSec);
    }

    if (patch.openingPrices) {
      if (this.session.status === 'open') {
        throw new Error('Opening prices can only be edited before the market opens.');
      }
      for (const symbol of STOCK_SYMBOLS) {
        const val = patch.openingPrices[symbol];
        if (val !== undefined) {
          const clamped = clampPrice(val);
          if (clamped < 1500 || clamped > 2000) {
            throw new Error(`Opening price for ${symbol} must be between ₹1,500 and ₹2,000.`);
          }
          this.session.openingPrices[symbol] = clamped;
          const stock = this.stocks.find((s) => s.symbol === symbol);
          if (stock) {
            stock.openingPrice = clamped;
            stock.currentPrice = clamped;
            stock.previousPrice = clamped;
            stock.sessionHigh = clamped;
            stock.sessionLow = clamped;
            stock.updatedAt = now;
            await db.stocks.upsert(stock);
          }
        }
      }
      await db.pricePoints.deleteBy({ sessionId: this.session.id });
      this.history = [];
      await this.recordInstantPoint('open');
    }

    this.session.updatedAt = now;
    await db.sessions.upsert(this.session);
    await this.logActivity(actor, 'session', 'Session updated', `Updated "${this.session.name}"`);
    this.broadcastFullState();
    return this.session;
  }

  // ========================
  // NEWS MANAGEMENT
  // ========================

  public async upsertNews(
    id: string | null,
    input: {
      headline: string;
      description: string;
      category: string;
      isBreaking: boolean;
      stockSymbols: StockSymbol[];
      impactMode: 'manual' | 'automatic';
      scheduleMode: 'manual' | 'elapsed' | 'sequence';
      scheduledAtElapsedSec: number | null;
      sequenceOrder: number | null;
      impacts: NewsStockImpact[];
      publishNow?: boolean;
      saveAsScheduled?: boolean;
      sessionId?: string | null;
    },
    actor: string
  ): Promise<{ news: MarketNewsDoc; impacts: NewsStockImpact[] }> {
    const now = new Date().toISOString();
    const existing = id ? this.news.find((n) => n.id === id) : null;

    if (existing && existing.status === 'published' && !input.publishNow) {
      // Allow editing display fields safely without re-triggering impacts
    }

    const newsId = existing?.id ?? `news-${crypto.randomUUID()}`;
    let status: MarketNewsDoc['status'] = existing?.status ?? 'draft';
    if (status !== 'published') {
      if (input.saveAsScheduled || (input.scheduleMode === 'elapsed' && input.scheduledAtElapsedSec !== null)) {
        status = 'scheduled';
      } else {
        status = 'draft';
      }
    }

    const doc: MarketNewsDoc = {
      id: newsId,
      sessionId: input.sessionId ?? existing?.sessionId ?? null,
      headline: input.headline,
      description: input.description,
      category: input.category,
      isBreaking: input.isBreaking,
      status,
      stockSymbols: input.stockSymbols,
      impactMode: input.impactMode,
      scheduleMode: input.scheduleMode,
      scheduledAtElapsedSec:
        input.scheduleMode === 'elapsed' ? input.scheduledAtElapsedSec : null,
      sequenceOrder: input.sequenceOrder ?? null,
      publishedAt: existing?.publishedAt ?? null,
      publishedElapsedSec: existing?.publishedElapsedSec ?? null,
      hiddenFromDisplay: existing?.hiddenFromDisplay ?? false,
      triggeredByScenarioId: existing?.triggeredByScenarioId ?? null,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    const impactDoc: NewsImpactDoc = {
      id: `impact-${newsId}`,
      newsId,
      impacts: input.impacts,
      updatedAt: now,
    };

    const idx = this.news.findIndex((n) => n.id === newsId);
    if (idx >= 0) this.news[idx] = doc;
    else this.news.push(doc);
    this.newsImpacts.set(newsId, impactDoc);

    await Promise.all([db.news.upsert(doc), db.newsImpacts.upsert(impactDoc)]);

    await this.logActivity(
      actor,
      'news',
      existing ? 'News updated' : 'News created',
      `"${doc.headline}" (${doc.impactMode}, ${doc.status})`
    );

    if (input.publishNow && doc.status !== 'published') {
      await this.publishNews(newsId, actor);
    } else {
      this.broadcastFullState();
    }

    return { news: doc, impacts: impactDoc.impacts };
  }

  public async publishNews(newsId: string, actor: string): Promise<MarketNewsDoc> {
    const item = this.news.find((n) => n.id === newsId);
    if (!item) throw new Error('News item not found');
    if (this.session.status === 'closed' && actor === 'scheduler') {
      return item;
    }

    const now = new Date().toISOString();
    item.status = 'published';
    item.publishedAt = now;
    item.publishedElapsedSec = this.session.elapsedSec;
    item.hiddenFromDisplay = false;
    item.updatedAt = now;
    await db.news.upsert(item);

    await this.logActivity(
      actor,
      'news',
      'News published',
      `"${item.headline}" (${item.impactMode} impact)`
    );

    // Emit immediate public breaking news event
    this.io?.to('public').emit('market:news', {
      id: item.id,
      headline: item.headline,
      description: item.description,
      category: item.category,
      isBreaking: item.isBreaking,
      stockSymbols: item.stockSymbols,
      publishedAt: item.publishedAt,
      publishedElapsedSec: item.publishedElapsedSec,
      hiddenFromDisplay: item.hiddenFromDisplay,
    } satisfies PublicNewsItem);
    infinityShow.notifyNewsPublished(item.headline, item.isBreaking);

    // Execute private automatic impacts if configured
    if (item.impactMode === 'automatic') {
      const impactDoc = this.newsImpacts.get(item.id);
      if (impactDoc) {
        for (const imp of impactDoc.impacts) {
          if (imp.impactType === 'none') continue;
          const stock = this.stocks.find((s) => s.symbol === imp.symbol);
          if (!stock) continue;

          if (imp.reactionMode === 'instant' && imp.delaySec <= 0) {
            await this.adjustStockPrice({
              symbol: imp.symbol,
              method:
                imp.impactType === 'percent'
                  ? 'percent'
                  : imp.impactType === 'fixed'
                    ? 'fixed'
                    : 'exact',
              value: imp.value,
              actor: `news:${actor}`,
              source: 'news',
              label: item.headline.slice(0, 60),
              overrideExisting: true,
            });
          } else {
            const targetValue =
              imp.impactType === 'target'
                ? clampPrice(imp.value)
                : imp.impactType === 'fixed'
                  ? clampPrice(stock.currentPrice + imp.value)
                  : clampPrice(stock.currentPrice * (1 + imp.value / 100));

            await this.adjustStockPrice({
              symbol: imp.symbol,
              method: 'target',
              value: targetValue,
              durationSec: imp.reactionMode === 'instant' ? 2 : Math.max(2, imp.durationSec),
              delaySec: Math.max(0, imp.delaySec),
              volatility: imp.volatility,
              afterAction: imp.afterAction,
              actor: `news:${actor}`,
              source: 'news',
              label: item.headline.slice(0, 60),
              overrideExisting: true,
            });
          }
        }
      }
    }

    this.broadcastFullState();
    return item;
  }

  public async setNewsHidden(newsId: string, hidden: boolean, actor: string): Promise<MarketNewsDoc> {
    const item = this.news.find((n) => n.id === newsId);
    if (!item) throw new Error('News item not found');
    item.hiddenFromDisplay = hidden;
    if (hidden && item.status === 'published') item.status = 'outdated';
    else if (!hidden && item.status === 'outdated') item.status = 'published';
    item.updatedAt = new Date().toISOString();
    await db.news.upsert(item);
    await this.logActivity(
      actor,
      'news',
      hidden ? 'News removed from display' : 'News restored to display',
      `"${item.headline}"`
    );
    this.broadcastFullState();
    return item;
  }

  public async deleteNews(newsId: string, actor: string): Promise<boolean> {
    const item = this.news.find((n) => n.id === newsId);
    if (!item) return false;
    this.news = this.news.filter((n) => n.id !== newsId);
    this.newsImpacts.delete(newsId);
    await Promise.all([db.news.deleteById(newsId), db.newsImpacts.deleteBy({ newsId })]);
    await this.logActivity(actor, 'news', 'News deleted', `"${item.headline}"`);
    this.broadcastFullState();
    return true;
  }

  // ========================
  // MARKET SCENARIOS
  // ========================

  public async upsertScenario(
    id: string | null,
    input: Omit<
      MarketScenarioDoc,
      'id' | 'slug' | 'isPreset' | 'activatedCount' | 'lastActivatedAt' | 'createdAt' | 'updatedAt'
    >,
    actor: string
  ): Promise<MarketScenarioDoc> {
    const now = new Date().toISOString();
    const existing = id ? this.scenarios.find((s) => s.id === id) : null;
    const scenarioId = existing?.id ?? `scenario-${crypto.randomUUID()}`;
    const doc: MarketScenarioDoc = {
      id: scenarioId,
      slug:
        existing?.slug ??
        input.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, ''),
      name: input.name,
      description: input.description,
      tag: input.tag,
      isPreset: existing?.isPreset ?? false,
      includeNews: input.includeNews,
      newsHeadline: input.newsHeadline,
      newsDescription: input.newsDescription,
      newsIsBreaking: input.newsIsBreaking,
      actions: input.actions,
      scheduledAtElapsedSec: input.scheduledAtElapsedSec,
      scheduledSessionId: input.scheduledSessionId,
      activatedCount: existing?.activatedCount ?? 0,
      lastActivatedAt: existing?.lastActivatedAt ?? null,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    const idx = this.scenarios.findIndex((s) => s.id === scenarioId);
    if (idx >= 0) this.scenarios[idx] = doc;
    else this.scenarios.push(doc);

    await db.scenarios.upsert(doc);
    await this.logActivity(
      actor,
      'scenario',
      existing ? 'Scenario updated' : 'Scenario created',
      `"${doc.name}"`
    );
    this.broadcastFullState();
    return doc;
  }

  public async deleteScenario(scenarioId: string, actor: string): Promise<boolean> {
    const sc = this.scenarios.find((s) => s.id === scenarioId);
    if (!sc) return false;
    this.scenarios = this.scenarios.filter((s) => s.id !== scenarioId);
    await db.scenarios.deleteById(scenarioId);
    await this.logActivity(actor, 'scenario', 'Scenario deleted', `"${sc.name}"`);
    this.broadcastFullState();
    return true;
  }

  public async activateScenario(scenarioId: string, actor: string): Promise<MarketScenarioDoc> {
    const sc = this.scenarios.find((s) => s.id === scenarioId);
    if (!sc) throw new Error('Scenario not found');
    const now = new Date().toISOString();

    // Optionally publish accompanying news announcement
    if (sc.includeNews && sc.newsHeadline.trim().length > 0) {
      const affectedSymbols = sc.actions.filter((a) => a.enabled).map((a) => a.symbol);
      const newsDoc: MarketNewsDoc = {
        id: `news-sc-${crypto.randomUUID()}`,
        sessionId: this.session.id,
        headline: sc.newsHeadline,
        description: sc.newsDescription || sc.description,
        category: sc.tag || 'Scenario Event',
        isBreaking: sc.newsIsBreaking,
        status: 'published',
        stockSymbols: affectedSymbols,
        impactMode: 'manual', // Impacts applied cleanly by scenario engine directly
        scheduleMode: 'manual',
        scheduledAtElapsedSec: null,
        sequenceOrder: null,
        publishedAt: now,
        publishedElapsedSec: this.session.elapsedSec,
        hiddenFromDisplay: false,
        triggeredByScenarioId: sc.id,
        createdAt: now,
        updatedAt: now,
      };
      this.news.push(newsDoc);
      await db.news.upsert(newsDoc);
      this.io?.to('public').emit('market:news', {
        id: newsDoc.id,
        headline: newsDoc.headline,
        description: newsDoc.description,
        category: newsDoc.category,
        isBreaking: newsDoc.isBreaking,
        stockSymbols: newsDoc.stockSymbols,
        publishedAt: newsDoc.publishedAt!,
        publishedElapsedSec: newsDoc.publishedElapsedSec,
        hiddenFromDisplay: false,
      } satisfies PublicNewsItem);
    }

    for (const action of sc.actions) {
      if (!action.enabled) continue;
      await this.applyScenarioAction(sc, action, actor);
    }

    sc.activatedCount += 1;
    sc.lastActivatedAt = now;
    sc.updatedAt = now;
    this.session.activeScenarioId = sc.id;
    this.session.activeScenarioName = sc.name;
    this.session.updatedAt = now;

    await Promise.all([
      db.scenarios.upsert(sc),
      db.sessions.updateById(this.session.id, {
        activeScenarioId: sc.id,
        activeScenarioName: sc.name,
        updatedAt: now,
      }),
    ]);

    await this.logActivity(actor, 'scenario', 'Scenario activated', `Activated "${sc.name}"`);
    this.broadcastFullState();
    return sc;
  }

  private async applyScenarioAction(
    sc: MarketScenarioDoc,
    action: ScenarioStockAction,
    actor: string
  ): Promise<void> {
    const stock = this.stocks.find((s) => s.symbol === action.symbol);
    if (!stock) return;

    if (action.actionType === 'auto_mode') {
      await this.updateStockConfig(
        action.symbol,
        {
          mode: 'auto',
          direction: action.direction,
          volatility: action.volatility,
          cancelTarget: true,
        },
        `scenario:${actor}`
      );
      return;
    }

    const computePrice = (base: number, type: 'target' | 'percent' | 'fixed', value: number) => {
      if (type === 'target') return clampPrice(value);
      if (type === 'fixed') return clampPrice(base + value);
      return clampPrice(base * (1 + value / 100));
    };

    const phase1Target = computePrice(stock.currentPrice, action.actionType, action.value);
    const followUp =
      action.followUp && action.followUp.enabled
        ? {
            targetPrice: computePrice(
              phase1Target,
              action.followUp.actionType,
              action.followUp.value
            ),
            durationSec: Math.max(2, action.followUp.durationSec),
            delaySec: Math.max(0, action.followUp.delaySec),
            volatility: action.followUp.volatility,
            afterAction: action.followUp.afterAction,
            label: `${sc.name} — Correction`,
          }
        : null;

    // Update stock's resting direction so if afterAction==='auto' it follows scenario mood
    stock.direction = action.direction;
    await db.stocks.upsert(stock);

    await this.adjustStockPrice({
      symbol: action.symbol,
      method: action.durationSec <= 0 ? 'exact' : 'target',
      value: phase1Target,
      durationSec: Math.max(2, action.durationSec),
      delaySec: Math.max(0, action.delaySec),
      volatility: action.volatility,
      afterAction: action.afterAction,
      actor: `scenario:${actor}`,
      source: 'scenario',
      label: sc.name,
      followUp,
      overrideExisting: true,
    });
  }

  public async cancelActiveScenario(actor: string): Promise<void> {
    const prevName = this.session.activeScenarioName;
    const now = new Date().toISOString();
    for (const s of this.stocks) {
      if (s.activeTarget && s.activeTarget.source === 'scenario') {
        s.activeTarget = null;
        s.mode = 'manual';
        s.revision += 1;
        s.updatedAt = now;
        await db.stocks.upsert(s);
      }
    }
    this.session.activeScenarioId = null;
    this.session.activeScenarioName = null;
    this.session.updatedAt = now;
    await db.sessions.updateById(this.session.id, {
      activeScenarioId: null,
      activeScenarioName: null,
      updatedAt: now,
    });

    await this.logActivity(
      actor,
      'scenario',
      'Scenario cancelled',
      prevName ? `Cancelled active scenario "${prevName}"` : 'Cleared active scenario movements'
    );
    this.broadcastFullState();
  }

  // ========================
  // SETTINGS
  // ========================

  public async updateSettings(
    patch: Partial<Pick<AppSettingsDoc, 'brandTitle' | 'eventSubtitle' | 'exchangeTitle' | 'simulationNotice' | 'autoCloseAtZero' | 'displaySlug'>>,
    actor: string
  ): Promise<AppSettingsDoc> {
    this.settings = {
      ...this.settings,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    await db.settings.upsert(this.settings);
    await this.logActivity(actor, 'settings', 'Settings updated', 'Updated application settings');
    this.broadcastFullState();
    return this.settings;
  }

  public async triggerDisplayIntro(
    action: 'play' | 'skip',
    actor: string
  ): Promise<void> {
    this.io?.to('public').emit('market:intro', {
      action,
      triggeredAt: new Date().toISOString(),
    });
    await this.logActivity(
      actor,
      'session',
      action === 'play' ? 'Opening intro triggered' : 'Opening intro skipped',
      action === 'play'
        ? 'Broadcast cinematic Infinity War opening intro to all connected projector displays'
        : 'Skipped opening intro on projector displays'
    );
  }

  public getCurrentSession(): TradingSessionDoc {
    return this.session;
  }
}

export const marketEngine = new MarketEngine();
