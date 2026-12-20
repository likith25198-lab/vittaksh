import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { config } from '../config.js';
import { db } from './store.js';
import type {
  AppSettingsDoc,
  MarketDirection,
  MarketNewsDoc,
  MarketScenarioDoc,
  NewsImpactDoc,
  PricePointDoc,
  ScenarioStockAction,
  StockConfigDoc,
  StockSymbol,
  TradingSessionDoc,
  VolatilityLevel,
} from '../types.js';

export const STOCK_SYMBOLS: StockSymbol[] = [
  'GOOGLE',
  'FEDERALBNK',
  'NVDA',
  'NTPC',
  'TATAMOTORS',
];

export const DEFAULT_STOCKS: Array<{
  symbol: StockSymbol;
  name: string;
  shortName: string;
  sector: string;
  color: string;
  order: number;
  openingPrice: number;
  direction: MarketDirection;
  volatility: VolatilityLevel;
}> = [
  {
    symbol: 'GOOGLE',
    name: 'Google (Alphabet)',
    shortName: 'Google',
    sector: 'Technology',
    color: '#3b82f6', // Blue
    order: 1,
    openingPrice: 1750,
    direction: 'bullish',
    volatility: 'low',
  },
  {
    symbol: 'FEDERALBNK',
    name: 'Federal Bank',
    shortName: 'Federal Bank',
    sector: 'Banking',
    color: '#eab308', // Yellow
    order: 2,
    openingPrice: 1550,
    direction: 'neutral',
    volatility: 'medium',
  },
  {
    symbol: 'NVDA',
    name: 'NVIDIA',
    shortName: 'NVIDIA',
    sector: 'Semiconductors',
    color: '#22c55e', // Green
    order: 3,
    openingPrice: 1950,
    direction: 'bullish',
    volatility: 'high',
  },
  {
    symbol: 'NTPC',
    name: 'NTPC',
    shortName: 'NTPC',
    sector: 'Energy & Power',
    color: '#06b6d4', // Cyan
    order: 4,
    openingPrice: 1650,
    direction: 'neutral',
    volatility: 'low',
  },
  {
    symbol: 'TATAMOTORS',
    name: 'Tata Motors',
    shortName: 'Tata Motors',
    sector: 'Automotive',
    color: '#a855f7', // Purple
    order: 5,
    openingPrice: 1850,
    direction: 'neutral',
    volatility: 'medium',
  },
];

function makeActions(
  overrides: Partial<Record<StockSymbol, Partial<ScenarioStockAction>>>
): ScenarioStockAction[] {
  return STOCK_SYMBOLS.map((symbol) => ({
    symbol,
    enabled: true,
    actionType: 'percent',
    value: 0,
    durationSec: 60,
    delaySec: 0,
    direction: 'neutral',
    volatility: 'medium',
    afterAction: 'auto',
    followUp: null,
    ...(overrides[symbol] || {}),
  }));
}

function buildPresetScenarios(): MarketScenarioDoc[] {
  const now = new Date().toISOString();
  const base = {
    isPreset: true,
    scheduledAtElapsedSec: null,
    scheduledSessionId: null,
    activatedCount: 0,
    lastActivatedAt: null,
    createdAt: now,
    updatedAt: now,
  };

  return [
    {
      ...base,
      id: 'scenario-market-rally',
      name: 'Market Rally',
      slug: 'market-rally',
      description: 'Broad-based institutional buying lifts all five equities across sectors.',
      tag: 'Bullish',
      includeNews: true,
      newsHeadline: 'Strong domestic liquidity sparks broad-based market rally',
      newsDescription:
        'Institutional inflows push benchmark sentiment higher as technology, banking, energy and auto stocks post synchronized gains.',
      newsIsBreaking: true,
      actions: makeActions({
        GOOGLE: { value: 6, durationSec: 90, direction: 'bullish', volatility: 'medium' },
        FEDERALBNK: { value: 5, durationSec: 90, direction: 'bullish', volatility: 'medium' },
        NVDA: { value: 9, durationSec: 90, direction: 'strong_bullish', volatility: 'high' },
        NTPC: { value: 4.5, durationSec: 90, direction: 'bullish', volatility: 'low' },
        TATAMOTORS: { value: 6.5, durationSec: 90, direction: 'bullish', volatility: 'medium' },
      }),
    },
    {
      ...base,
      id: 'scenario-market-crash',
      name: 'Market Crash',
      slug: 'market-crash',
      description: 'Sharp risk-off selloff triggers steep declines across the entire board.',
      tag: 'Bearish',
      includeNews: true,
      newsHeadline: 'Global risk-off wave triggers steep selloff across equities',
      newsDescription:
        'Sudden liquidity tightening and weak global cues prompt aggressive profit-booking across all listed counters.',
      newsIsBreaking: true,
      actions: makeActions({
        GOOGLE: { value: -9, durationSec: 60, direction: 'strong_bearish', volatility: 'high' },
        FEDERALBNK: { value: -11, durationSec: 60, direction: 'strong_bearish', volatility: 'high' },
        NVDA: { value: -14, durationSec: 60, direction: 'strong_bearish', volatility: 'high' },
        NTPC: { value: -6, durationSec: 60, direction: 'bearish', volatility: 'medium' },
        TATAMOTORS: { value: -10, durationSec: 60, direction: 'strong_bearish', volatility: 'high' },
      }),
    },
    {
      ...base,
      id: 'scenario-sector-boom',
      name: 'Sector Boom',
      slug: 'sector-boom',
      description: 'AI and clean-energy demand surge drives breakout rallies in tech and power.',
      tag: 'Sector',
      includeNews: true,
      newsHeadline: 'AI data-center and grid expansion boom accelerates capital spending',
      newsDescription:
        'New hyperscale computing contracts spur surging demand for AI semiconductors, cloud platforms and utility power capacity.',
      newsIsBreaking: true,
      actions: makeActions({
        GOOGLE: { value: 8, durationSec: 75, direction: 'strong_bullish', volatility: 'medium' },
        FEDERALBNK: { value: 2, durationSec: 75, direction: 'neutral', volatility: 'low' },
        NVDA: { value: 14, durationSec: 75, direction: 'strong_bullish', volatility: 'high' },
        NTPC: { value: 10, durationSec: 75, direction: 'strong_bullish', volatility: 'medium' },
        TATAMOTORS: { value: 1, durationSec: 75, direction: 'neutral', volatility: 'low' },
      }),
    },
    {
      ...base,
      id: 'scenario-corporate-scandal',
      name: 'Corporate Scandal',
      slug: 'corporate-scandal',
      description: 'Regulatory probe weighs sharply on an automotive leader with spillover effect.',
      tag: 'Event Risk',
      includeNews: true,
      newsHeadline: 'Regulatory audit launched into EV supplier disclosures',
      newsDescription:
        'Authorities seek clarification on vendor compliance filings; analysts watch automotive and lending exposure closely.',
      newsIsBreaking: true,
      actions: makeActions({
        GOOGLE: { value: -1, durationSec: 60, direction: 'neutral', volatility: 'low' },
        FEDERALBNK: { value: -3.5, durationSec: 60, direction: 'bearish', volatility: 'medium' },
        NVDA: { value: -0.5, durationSec: 60, direction: 'neutral', volatility: 'low' },
        NTPC: { value: 0.5, durationSec: 60, direction: 'neutral', volatility: 'low' },
        TATAMOTORS: { value: -13, durationSec: 60, direction: 'strong_bearish', volatility: 'high' },
      }),
    },
    {
      ...base,
      id: 'scenario-positive-earnings',
      name: 'Positive Earnings Announcement',
      slug: 'positive-earnings',
      description: 'Upbeat quarterly profit beats lift bellwethers led by tech and banking.',
      tag: 'Earnings',
      includeNews: true,
      newsHeadline: 'Quarterly earnings surpass Street estimates across major counters',
      newsDescription:
        'Strong operating margins, healthy credit growth and resilient enterprise demand drive upward guidance revisions.',
      newsIsBreaking: false,
      actions: makeActions({
        GOOGLE: { value: 7, durationSec: 60, direction: 'bullish', volatility: 'medium' },
        FEDERALBNK: { value: 6, durationSec: 60, direction: 'bullish', volatility: 'medium' },
        NVDA: { value: 10, durationSec: 60, direction: 'strong_bullish', volatility: 'high' },
        NTPC: { value: 4, durationSec: 60, direction: 'bullish', volatility: 'low' },
        TATAMOTORS: { value: 5, durationSec: 60, direction: 'bullish', volatility: 'medium' },
      }),
    },
    {
      ...base,
      id: 'scenario-negative-earnings',
      name: 'Negative Earnings Announcement',
      slug: 'negative-earnings',
      description: 'Margin compression and cautious guidance trigger broad repricing lower.',
      tag: 'Earnings',
      includeNews: true,
      newsHeadline: 'Earnings miss forecasts as input costs weigh on quarterly margins',
      newsDescription:
        'Management flags cautious near-term order visibility, prompting analysts to trim forward earnings projections.',
      newsIsBreaking: false,
      actions: makeActions({
        GOOGLE: { value: -5, durationSec: 60, direction: 'bearish', volatility: 'medium' },
        FEDERALBNK: { value: -4.5, durationSec: 60, direction: 'bearish', volatility: 'medium' },
        NVDA: { value: -8, durationSec: 60, direction: 'strong_bearish', volatility: 'high' },
        NTPC: { value: -3, durationSec: 60, direction: 'bearish', volatility: 'low' },
        TATAMOTORS: { value: -6.5, durationSec: 60, direction: 'bearish', volatility: 'medium' },
      }),
    },
    {
      ...base,
      id: 'scenario-economic-uncertainty',
      name: 'Economic Uncertainty',
      slug: 'economic-uncertainty',
      description: 'Macro ambiguity shifts stocks to choppy sideways-to-soft trading.',
      tag: 'Macro',
      includeNews: true,
      newsHeadline: 'Central bank commentary keeps rate-path outlook uncertain',
      newsDescription:
        'Mixed inflation prints leave market participants divided on the timing of future policy adjustments.',
      newsIsBreaking: false,
      actions: makeActions({
        GOOGLE: { actionType: 'auto_mode', direction: 'neutral', volatility: 'high' },
        FEDERALBNK: { actionType: 'auto_mode', direction: 'bearish', volatility: 'high' },
        NVDA: { actionType: 'auto_mode', direction: 'neutral', volatility: 'high' },
        NTPC: { actionType: 'auto_mode', direction: 'neutral', volatility: 'medium' },
        TATAMOTORS: { actionType: 'auto_mode', direction: 'bearish', volatility: 'high' },
      }),
    },
    {
      ...base,
      id: 'scenario-market-recovery',
      name: 'Market Recovery',
      slug: 'market-recovery',
      description: 'Value buyers step back in, steadily rebuilding prices after a downturn.',
      tag: 'Rebound',
      includeNews: true,
      newsHeadline: 'Value buying fuels steady rebound from session lows',
      newsDescription:
        'Long-term desks accumulate quality large caps as volatility cools and market breadth turns decisively positive.',
      newsIsBreaking: false,
      actions: makeActions({
        GOOGLE: { value: 5.5, durationSec: 90, direction: 'bullish', volatility: 'low' },
        FEDERALBNK: { value: 6, durationSec: 90, direction: 'bullish', volatility: 'medium' },
        NVDA: { value: 8, durationSec: 90, direction: 'bullish', volatility: 'medium' },
        NTPC: { value: 4, durationSec: 90, direction: 'bullish', volatility: 'low' },
        TATAMOTORS: { value: 6.5, durationSec: 90, direction: 'bullish', volatility: 'medium' },
      }),
    },
    {
      ...base,
      id: 'scenario-high-volatility',
      name: 'High-Volatility Market',
      slug: 'high-volatility',
      description: 'Switches all five stocks into high-volatility dynamic fluctuation mode.',
      tag: 'Volatility',
      includeNews: true,
      newsHeadline: 'Intraday swings widen sharply amid heavy positioning changes',
      newsDescription:
        'Rapid sector rotation and event-driven flows lead to heightened two-way price swings across all counters.',
      newsIsBreaking: true,
      actions: makeActions({
        GOOGLE: { actionType: 'auto_mode', direction: 'neutral', volatility: 'high' },
        FEDERALBNK: { actionType: 'auto_mode', direction: 'neutral', volatility: 'high' },
        NVDA: { actionType: 'auto_mode', direction: 'strong_bullish', volatility: 'high' },
        NTPC: { actionType: 'auto_mode', direction: 'neutral', volatility: 'high' },
        TATAMOTORS: { actionType: 'auto_mode', direction: 'bearish', volatility: 'high' },
      }),
    },
    {
      ...base,
      id: 'scenario-rally-correction',
      name: 'Rally Followed by a Correction',
      slug: 'rally-correction',
      description:
        'Two-phase move: sharp 60s breakout rally followed automatically by a 60s profit-taking correction.',
      tag: 'Multi-Phase',
      includeNews: true,
      newsHeadline: 'Momentum surge drives breakout as traders brace for profit-taking',
      newsDescription:
        'Aggressive buying pushes stocks rapidly higher, though valuation watchers warn of possible near-term mean reversion.',
      newsIsBreaking: true,
      actions: makeActions({
        GOOGLE: {
          value: 7,
          durationSec: 60,
          volatility: 'medium',
          afterAction: 'auto',
          followUp: {
            enabled: true,
            actionType: 'percent',
            value: -5,
            durationSec: 60,
            delaySec: 6,
            volatility: 'medium',
            afterAction: 'auto',
          },
        },
        FEDERALBNK: {
          value: 5.5,
          durationSec: 60,
          volatility: 'medium',
          afterAction: 'auto',
          followUp: {
            enabled: true,
            actionType: 'percent',
            value: -4,
            durationSec: 60,
            delaySec: 6,
            volatility: 'medium',
            afterAction: 'auto',
          },
        },
        NVDA: {
          value: 11,
          durationSec: 60,
          volatility: 'high',
          afterAction: 'auto',
          followUp: {
            enabled: true,
            actionType: 'percent',
            value: -8,
            durationSec: 60,
            delaySec: 6,
            volatility: 'high',
            afterAction: 'auto',
          },
        },
        NTPC: {
          value: 4.5,
          durationSec: 60,
          volatility: 'low',
          afterAction: 'auto',
          followUp: {
            enabled: true,
            actionType: 'percent',
            value: -3,
            durationSec: 60,
            delaySec: 6,
            volatility: 'low',
            afterAction: 'auto',
          },
        },
        TATAMOTORS: {
          value: 6.5,
          durationSec: 60,
          volatility: 'medium',
          afterAction: 'auto',
          followUp: {
            enabled: true,
            actionType: 'percent',
            value: -5.5,
            durationSec: 60,
            delaySec: 6,
            volatility: 'medium',
            afterAction: 'auto',
          },
        },
      }),
    },
  ];
}

export async function seedDatabase(): Promise<void> {
  const now = new Date().toISOString();

  // 1. Default Host User
  const existingUsers = await db.hostUsers.findAll();
  if (existingUsers.length === 0) {
    const hash = await bcrypt.hash(config.defaultHostPassword, 10);
    await db.hostUsers.upsert({
      id: 'host-default-admin',
      username: config.defaultHostUsername,
      displayName: 'Event Organizer',
      passwordHash: hash,
      role: 'admin',
      createdAt: now,
      updatedAt: now,
    });
    console.log(`[Seed] Created default host account "${config.defaultHostUsername}"`);
  }

  // 2. App Settings
  const existingSettings = await db.settings.findById('default-settings');
  if (!existingSettings) {
    const settings: AppSettingsDoc = {
      id: 'default-settings',
      brandTitle: 'Vittaksh 2026',
      eventSubtitle: 'Vittaksh 2026',
      exchangeTitle: 'Virtual Stock Exchange',
      simulationNotice:
        'SIMULATED MARKET DATA — All prices are fictional and organizer-controlled for competition use.',
      defaultTickMs: 2000,
      displaySlug: config.publicDisplaySlug,
      autoCloseAtZero: true,
      updatedAt: now,
    };
    await db.settings.upsert(settings);
  }

  // 3. Five Stocks
  const existingStocks = await db.stocks.findAll();
  if (existingStocks.length === 0) {
    for (const s of DEFAULT_STOCKS) {
      const doc: StockConfigDoc = {
        id: `stock-${s.symbol}`,
        symbol: s.symbol,
        name: s.name,
        shortName: s.shortName,
        sector: s.sector,
        color: s.color,
        order: s.order,
        openingPrice: s.openingPrice,
        currentPrice: s.openingPrice,
        previousPrice: s.openingPrice,
        sessionHigh: s.openingPrice,
        sessionLow: s.openingPrice,
        frozen: false,
        mode: 'auto',
        direction: s.direction,
        volatility: s.volatility,
        activeTarget: null,
        revision: 1,
        updatedAt: now,
      };
      await db.stocks.upsert(doc);
    }
    console.log('[Seed] Created 5 default stocks');
  }

  // 4. Current Trading Session
  const existingSessions = await db.sessions.findAll();
  let currentSession = existingSessions.find((s) => s.isCurrent) ?? null;
  if (!currentSession) {
    const openingPrices = Object.fromEntries(
      DEFAULT_STOCKS.map((s) => [s.symbol, s.openingPrice])
    ) as Record<StockSymbol, number>;
    const initialModes = Object.fromEntries(
      DEFAULT_STOCKS.map((s) => [
        s.symbol,
        { mode: 'auto' as const, direction: s.direction, volatility: s.volatility },
      ])
    ) as TradingSessionDoc['initialModes'];

    currentSession = {
      id: `session-round-1-${crypto.randomBytes(3).toString('hex')}`,
      name: 'Round 1 — Opening Bell',
      roundNumber: 1,
      durationSec: 10 * 60,
      remainingSec: 10 * 60,
      elapsedSec: 0,
      status: 'ready',
      pricesFrozen: false,
      isCurrent: true,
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
    await db.sessions.upsert(currentSession);

    const initialPoint: PricePointDoc = {
      id: `pt-${crypto.randomUUID()}`,
      sessionId: currentSession.id,
      timestamp: now,
      elapsedSec: 0,
      reason: 'open',
      prices: { ...openingPrices },
    };
    await db.pricePoints.upsert(initialPoint);
    console.log('[Seed] Created initial trading round');
  }

  // 5. Market Scenario Presets (10 editable presets)
  const existingScenarios = await db.scenarios.findAll();
  if (existingScenarios.length === 0) {
    for (const sc of buildPresetScenarios()) {
      await db.scenarios.upsert(sc);
    }
    console.log('[Seed] Created 10 editable market scenario presets');
  }

  // 6. Sample Fictional News Items (including prompt's exact renewable energy scenario)
  const existingNews = await db.news.findAll();
  if (existingNews.length === 0) {
    const sampleNews: Array<{ news: MarketNewsDoc; impact: NewsImpactDoc }> = [
      {
        news: {
          id: 'news-renewable-infra',
          sessionId: null,
          headline:
            'Government announces increased investment in renewable energy infrastructure.',
          description:
            'A multi-year capital allocation plan aims to expand grid-scale solar, transmission corridors and industrial electrification capacity across the country.',
          category: 'Policy & Energy',
          isBreaking: true,
          status: 'scheduled',
          stockSymbols: ['FEDERALBNK', 'NVDA', 'NTPC', 'TATAMOTORS'],
          impactMode: 'automatic',
          scheduleMode: 'elapsed',
          scheduledAtElapsedSec: 60,
          sequenceOrder: 1,
          publishedAt: null,
          publishedElapsedSec: null,
          hiddenFromDisplay: false,
          triggeredByScenarioId: null,
          createdAt: now,
          updatedAt: now,
        },
        impact: {
          id: 'impact-news-renewable-infra',
          newsId: 'news-renewable-infra',
          impacts: [
            {
              symbol: 'GOOGLE',
              impactType: 'none',
              value: 0,
              reactionMode: 'gradual',
              delaySec: 15,
              durationSec: 90,
              volatility: 'low',
              afterAction: 'auto',
            },
            {
              symbol: 'FEDERALBNK',
              impactType: 'percent',
              value: 2,
              reactionMode: 'gradual',
              delaySec: 15,
              durationSec: 90,
              volatility: 'low',
              afterAction: 'auto',
            },
            {
              symbol: 'NVDA',
              impactType: 'percent',
              value: 3,
              reactionMode: 'gradual',
              delaySec: 15,
              durationSec: 90,
              volatility: 'medium',
              afterAction: 'auto',
            },
            {
              symbol: 'NTPC',
              impactType: 'percent',
              value: 12,
              reactionMode: 'gradual',
              delaySec: 15,
              durationSec: 90,
              volatility: 'medium',
              afterAction: 'auto',
            },
            {
              symbol: 'TATAMOTORS',
              impactType: 'percent',
              value: -4,
              reactionMode: 'gradual',
              delaySec: 15,
              durationSec: 90,
              volatility: 'medium',
              afterAction: 'auto',
            },
          ],
          updatedAt: now,
        },
      },
      {
        news: {
          id: 'news-ai-chip-demand',
          sessionId: null,
          headline:
            'Global cloud hyperscalers expand next-generation AI accelerator orders.',
          description:
            'Industry briefings point to rising multi-quarter server budgets as enterprise AI adoption accelerates across cloud computing and analytics.',
          category: 'Technology',
          isBreaking: true,
          status: 'draft',
          stockSymbols: ['GOOGLE', 'NVDA'],
          impactMode: 'automatic',
          scheduleMode: 'manual',
          scheduledAtElapsedSec: null,
          sequenceOrder: 2,
          publishedAt: null,
          publishedElapsedSec: null,
          hiddenFromDisplay: false,
          triggeredByScenarioId: null,
          createdAt: now,
          updatedAt: now,
        },
        impact: {
          id: 'impact-news-ai-chip-demand',
          newsId: 'news-ai-chip-demand',
          impacts: [
            {
              symbol: 'GOOGLE',
              impactType: 'percent',
              value: 4.5,
              reactionMode: 'gradual',
              delaySec: 10,
              durationSec: 60,
              volatility: 'medium',
              afterAction: 'auto',
            },
            {
              symbol: 'NVDA',
              impactType: 'percent',
              value: 8.5,
              reactionMode: 'gradual',
              delaySec: 5,
              durationSec: 75,
              volatility: 'high',
              afterAction: 'auto',
            },
          ],
          updatedAt: now,
        },
      },
      {
        news: {
          id: 'news-banking-credit',
          sessionId: null,
          headline:
            'Regional private banks report resilient retail deposit growth and stable NPAs.',
          description:
            'Quarterly system disclosures highlight disciplined underwriting standards and stronger demand for SME working-capital lines.',
          category: 'Banking & Finance',
          isBreaking: false,
          status: 'draft',
          stockSymbols: ['FEDERALBNK'],
          impactMode: 'automatic',
          scheduleMode: 'manual',
          scheduledAtElapsedSec: null,
          sequenceOrder: 3,
          publishedAt: null,
          publishedElapsedSec: null,
          hiddenFromDisplay: false,
          triggeredByScenarioId: null,
          createdAt: now,
          updatedAt: now,
        },
        impact: {
          id: 'impact-news-banking-credit',
          newsId: 'news-banking-credit',
          impacts: [
            {
              symbol: 'FEDERALBNK',
              impactType: 'fixed',
              value: 85,
              reactionMode: 'gradual',
              delaySec: 6,
              durationSec: 60,
              volatility: 'low',
              afterAction: 'auto',
            },
          ],
          updatedAt: now,
        },
      },
    ];

    for (const item of sampleNews) {
      await db.news.upsert(item.news);
      await db.newsImpacts.upsert(item.impact);
    }
    console.log('[Seed] Created sample fictional news announcements & private impacts');
  }
}
