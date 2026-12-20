import { Router } from 'express';
import { z } from 'zod';
import { requireHostAuth, type AuthedRequest } from '../middleware/auth.js';
import { marketEngine } from '../engine/MarketEngine.js';
import { infinityShow } from '../engine/InfinityShowController.js';
import { db } from '../db/store.js';
import { toCsv } from '../utils/csv.js';
import { STOCK_SYMBOLS } from '../db/seed.js';
import { getLanAddresses } from '../utils/network.js';
import { config } from '../config.js';
import {
  adjustPriceSchema,
  createSessionSchema,
  marketDirectionSchema,
  newsBodySchema,
  openingPriceSchema,
  operatingModeSchema,
  scenarioBodySchema,
  stockSymbolSchema,
  updateStockConfigSchema,
  volatilitySchema,
} from '../utils/validation.js';
import type { StockSymbol } from '../types.js';

export const hostRouter = Router();

const paramStr = (v: string | string[] | undefined): string =>
  Array.isArray(v) ? v[0] ?? '' : v ?? '';

// Protect EVERY route under /api/host
hostRouter.use(requireHostAuth);

hostRouter.get('/state', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(marketEngine.getHostSnapshot());
});

hostRouter.get('/network-info', (_req, res) => {
  res.json({
    port: config.port,
    lanAddresses: getLanAddresses(),
    displayPath: '/display',
  });
});

// ========================
// STOCK CONTROLS
// ========================

hostRouter.post('/stocks/:symbol/adjust', async (req: AuthedRequest, res) => {
  try {
    const sym = stockSymbolSchema.safeParse(req.params.symbol);
    if (!sym.success) {
      res.status(400).json({ error: 'Invalid stock symbol' });
      return;
    }
    const body = adjustPriceSchema.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: body.error.issues[0]?.message ?? 'Invalid adjustment input' });
      return;
    }

    const result = await marketEngine.adjustStockPrice({
      symbol: sym.data,
      ...body.data,
      actor: req.user!.username,
      source: 'manual',
    });

    res.json(result);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.patch('/stocks/:symbol', async (req: AuthedRequest, res) => {
  try {
    const sym = stockSymbolSchema.safeParse(req.params.symbol);
    if (!sym.success) {
      res.status(400).json({ error: 'Invalid stock symbol' });
      return;
    }
    const body = updateStockConfigSchema.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: body.error.issues[0]?.message ?? 'Invalid stock config' });
      return;
    }

    const stock = await marketEngine.updateStockConfig(sym.data, body.data, req.user!.username);
    res.json({ stock });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

const bulkModeSchema = z.object({
  mode: operatingModeSchema.optional(),
  direction: marketDirectionSchema.optional(),
  volatility: volatilitySchema.optional(),
  frozen: z.boolean().optional(),
});

hostRouter.post('/stocks/bulk', async (req: AuthedRequest, res) => {
  try {
    const parsed = bulkModeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid bulk update payload' });
      return;
    }
    await marketEngine.bulkSetMode(parsed.data, req.user!.username);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// ========================
// SESSION CONTROLS
// ========================

hostRouter.get('/sessions', async (_req, res) => {
  const sessions = await db.sessions.findAll();
  sessions.sort((a, b) => b.roundNumber - a.roundNumber || b.createdAt.localeCompare(a.createdAt));
  res.json({ sessions });
});

hostRouter.post('/sessions', async (req: AuthedRequest, res) => {
  try {
    const parsed = createSessionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid session data' });
      return;
    }
    const session = await marketEngine.createSession(parsed.data, req.user!.username);
    res.status(201).json({ session });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.post('/sessions/:id/activate', async (req: AuthedRequest, res) => {
  try {
    const session = await marketEngine.activateSessionById(paramStr(req.params.id), req.user!.username);
    res.json({ session });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

const sessionMetaPatch = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  durationSec: z.number().finite().min(30).max(14400).optional(),
  openingPrices: z.record(stockSymbolSchema, openingPriceSchema).optional(),
});

hostRouter.patch('/session/current', async (req: AuthedRequest, res) => {
  try {
    const parsed = sessionMetaPatch.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid session update' });
      return;
    }
    const session = await marketEngine.updateCurrentSessionMeta(parsed.data, req.user!.username);
    res.json({ session });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.post('/session/open', async (req: AuthedRequest, res) => {
  try {
    const session = await marketEngine.openMarket(req.user!.username);
    res.json({ session });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.post('/session/pause', async (req: AuthedRequest, res) => {
  try {
    const session = await marketEngine.pauseMarket(req.user!.username);
    res.json({ session });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.post('/session/resume', async (req: AuthedRequest, res) => {
  try {
    const session = await marketEngine.resumeMarket(req.user!.username);
    res.json({ session });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.post('/session/freeze', async (req: AuthedRequest, res) => {
  try {
    const frozen = Boolean(req.body?.frozen);
    const session = await marketEngine.setPricesFrozen(frozen, req.user!.username);
    res.json({ session });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.post('/session/close', async (req: AuthedRequest, res) => {
  try {
    const session = await marketEngine.closeMarket(req.user!.username);
    res.json({ session });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.post('/session/reset', async (req: AuthedRequest, res) => {
  try {
    const session = await marketEngine.resetMarket(req.user!.username);
    res.json({ session });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.post('/session/timer', async (req: AuthedRequest, res) => {
  try {
    const parsed = z.object({ deltaSec: z.number().finite().min(-3600).max(3600) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid timer adjustment' });
      return;
    }
    const session = await marketEngine.adjustTimer(parsed.data.deltaSec, req.user!.username);
    res.json({ session });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// ========================
// NEWS MANAGEMENT
// ========================

hostRouter.post('/news', async (req: AuthedRequest, res) => {
  try {
    const parsed = newsBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid news payload' });
      return;
    }
    const result = await marketEngine.upsertNews(null, parsed.data, req.user!.username);
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.put('/news/:id', async (req: AuthedRequest, res) => {
  try {
    const parsed = newsBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid news payload' });
      return;
    }
    const result = await marketEngine.upsertNews(paramStr(req.params.id), parsed.data, req.user!.username);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.post('/news/:id/publish', async (req: AuthedRequest, res) => {
  try {
    const news = await marketEngine.publishNews(paramStr(req.params.id), req.user!.username);
    res.json({ news });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.post('/news/:id/visibility', async (req: AuthedRequest, res) => {
  try {
    const hidden = Boolean(req.body?.hidden);
    const news = await marketEngine.setNewsHidden(paramStr(req.params.id), hidden, req.user!.username);
    res.json({ news });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.delete('/news/:id', async (req: AuthedRequest, res) => {
  try {
    const removed = await marketEngine.deleteNews(paramStr(req.params.id), req.user!.username);
    if (!removed) {
      res.status(404).json({ error: 'News item not found' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// ========================
// SCENARIOS
// ========================

hostRouter.post('/scenarios', async (req: AuthedRequest, res) => {
  try {
    const parsed = scenarioBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid scenario payload' });
      return;
    }
    const scenario = await marketEngine.upsertScenario(null, parsed.data, req.user!.username);
    res.status(201).json({ scenario });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.put('/scenarios/:id', async (req: AuthedRequest, res) => {
  try {
    const parsed = scenarioBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid scenario payload' });
      return;
    }
    const scenario = await marketEngine.upsertScenario(
      paramStr(req.params.id),
      parsed.data,
      req.user!.username
    );
    res.json({ scenario });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.post('/scenarios/:id/activate', async (req: AuthedRequest, res) => {
  try {
    const scenario = await marketEngine.activateScenario(paramStr(req.params.id), req.user!.username);
    res.json({ scenario });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.post('/scenarios/cancel-active', async (req: AuthedRequest, res) => {
  try {
    await marketEngine.cancelActiveScenario(req.user!.username);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.delete('/scenarios/:id', async (req: AuthedRequest, res) => {
  try {
    const removed = await marketEngine.deleteScenario(paramStr(req.params.id), req.user!.username);
    if (!removed) {
      res.status(404).json({ error: 'Scenario not found' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// ========================
// HISTORY, LOGS & EXPORTS
// ========================

hostRouter.get('/logs', async (req, res) => {
  const sessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId : undefined;
  const logs = sessionId
    ? await db.activityLogs.findBy({ sessionId })
    : await db.activityLogs.findAll();
  logs.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  res.json({ logs: logs.slice(0, 500) });
});

hostRouter.get('/sessions/:id/history', async (req, res) => {
  const session = await db.sessions.findById(req.params.id);
  if (!session) {
    res.status(404).json({ error: 'Session not found' });
    return;
  }
  const points = (await db.pricePoints.findBy({ sessionId: session.id })).sort(
    (a, b) => a.elapsedSec - b.elapsedSec || a.timestamp.localeCompare(b.timestamp)
  );
  const logs = (await db.activityLogs.findBy({ sessionId: session.id })).sort((a, b) =>
    b.timestamp.localeCompare(a.timestamp)
  );
  res.json({ session, points, logs });
});

hostRouter.get('/export/:sessionId/prices.csv', async (req, res) => {
  const session = await db.sessions.findById(req.params.sessionId);
  if (!session) {
    res.status(404).json({ error: 'Session not found' });
    return;
  }
  const points = (await db.pricePoints.findBy({ sessionId: session.id })).sort(
    (a, b) => a.elapsedSec - b.elapsedSec || a.timestamp.localeCompare(b.timestamp)
  );
  const csv = toCsv(
    ['Timestamp', 'Elapsed Seconds', 'Reason', ...STOCK_SYMBOLS],
    points.map((p) => [
      p.timestamp,
      p.elapsedSec,
      p.reason,
      ...STOCK_SYMBOLS.map((sym) => p.prices[sym] ?? ''),
    ])
  );
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="vittaksh-round-${session.roundNumber}-price-history.csv"`
  );
  res.send(csv);
});

hostRouter.get('/export/:sessionId/final.csv', async (req, res) => {
  const session = await db.sessions.findById(req.params.sessionId);
  if (!session) {
    res.status(404).json({ error: 'Session not found' });
    return;
  }
  const points = (await db.pricePoints.findBy({ sessionId: session.id })).sort(
    (a, b) => a.elapsedSec - b.elapsedSec
  );
  const stocks = await db.stocks.findAll();

  const rows = STOCK_SYMBOLS.map((sym: StockSymbol) => {
    const summaryItem = session.finalSummary?.stocks.find((s) => s.symbol === sym);
    if (summaryItem) {
      return [
        summaryItem.symbol,
        summaryItem.name,
        summaryItem.openingPrice.toFixed(2),
        summaryItem.closingPrice.toFixed(2),
        summaryItem.sessionHigh.toFixed(2),
        summaryItem.sessionLow.toFixed(2),
        summaryItem.change.toFixed(2),
        `${summaryItem.percentChange.toFixed(2)}%`,
      ];
    }
    const vals = points.map((p) => p.prices[sym]).filter((v) => Number.isFinite(v));
    const open = session.openingPrices[sym] ?? vals[0] ?? 0;
    const close = vals[vals.length - 1] ?? open;
    const high = vals.length ? Math.max(...vals) : open;
    const low = vals.length ? Math.min(...vals) : open;
    const diff = close - open;
    const pct = open > 0 ? (diff / open) * 100 : 0;
    const stockMeta = stocks.find((s) => s.symbol === sym);
    return [
      sym,
      stockMeta?.name ?? sym,
      open.toFixed(2),
      close.toFixed(2),
      high.toFixed(2),
      low.toFixed(2),
      diff.toFixed(2),
      `${pct.toFixed(2)}%`,
    ];
  });

  const csv = toCsv(
    [
      'Symbol',
      'Company',
      'Opening Price (INR)',
      'Closing/Current Price (INR)',
      'Session High (INR)',
      'Session Low (INR)',
      'Change (INR)',
      'Return (%)',
    ],
    rows
  );
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="vittaksh-round-${session.roundNumber}-final-prices.csv"`
  );
  res.send(csv);
});

hostRouter.get('/export/:sessionId/news.csv', async (req, res) => {
  const session = await db.sessions.findById(req.params.sessionId);
  if (!session) {
    res.status(404).json({ error: 'Session not found' });
    return;
  }
  const allNews = await db.news.findAll();
  const published = allNews
    .filter((n) => (n.status === 'published' || n.status === 'outdated') && n.publishedAt)
    .sort((a, b) => (a.publishedAt || '').localeCompare(b.publishedAt || ''));

  const csv = toCsv(
    ['Published At', 'Elapsed Sec', 'Category', 'Breaking', 'Stocks', 'Headline', 'Description'],
    published.map((n) => [
      n.publishedAt ?? '',
      n.publishedElapsedSec ?? '',
      n.category,
      n.isBreaking ? 'Yes' : 'No',
      n.stockSymbols.join(' | '),
      n.headline,
      n.description,
    ])
  );
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="vittaksh-round-${session.roundNumber}-news-history.csv"`
  );
  res.send(csv);
});

hostRouter.get('/export/:sessionId/summary.json', async (req, res) => {
  const session = await db.sessions.findById(req.params.sessionId);
  if (!session) {
    res.status(404).json({ error: 'Session not found' });
    return;
  }
  const logs = await db.activityLogs.findBy({ sessionId: session.id });
  const points = await db.pricePoints.findBy({ sessionId: session.id });
  const news = (await db.news.findAll()).filter(
    (n) => (n.status === 'published' || n.status === 'outdated') && n.publishedAt
  );
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="vittaksh-round-${session.roundNumber}-summary.json"`
  );
  res.json({
    session,
    totalPricePoints: points.length,
    publishedNewsCount: news.length,
    publishedNews: news.map((n) => ({
      headline: n.headline,
      description: n.description,
      publishedAt: n.publishedAt,
      publishedElapsedSec: n.publishedElapsedSec,
      stockSymbols: n.stockSymbols,
    })),
    activityLogs: logs.sort((a, b) => a.timestamp.localeCompare(b.timestamp)),
  });
});

// ========================
// SETTINGS
// ========================

const settingsPatchSchema = z.object({
  brandTitle: z.string().trim().min(2).max(80).optional(),
  eventSubtitle: z.string().trim().min(2).max(80).optional(),
  exchangeTitle: z.string().trim().min(2).max(100).optional(),
  simulationNotice: z.string().trim().min(4).max(240).optional(),
  autoCloseAtZero: z.boolean().optional(),
  displaySlug: z.string().trim().min(2).max(40).optional(),
});

hostRouter.put('/settings', async (req: AuthedRequest, res) => {
  try {
    const parsed = settingsPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid settings' });
      return;
    }
    const settings = await marketEngine.updateSettings(parsed.data, req.user!.username);
    res.json({ settings });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// ========================
// PROJECTOR CINEMATIC INTRO & INFINITY CONTROL CENTRE
// ========================

hostRouter.post('/display/intro', async (req: AuthedRequest, res) => {
  try {
    const action = req.body?.action === 'skip' ? 'skip' : 'play';
    await marketEngine.triggerDisplayIntro(action, req.user!.username);
    res.json({ ok: true, action });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.get('/infinity', (_req, res) => {
  res.json(infinityShow.getHostInfo());
});

hostRouter.post('/infinity/standby', async (req: AuthedRequest, res) => {
  try {
    const show = await infinityShow.setStandby(req.user!.username);
    res.json({ show });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.post('/infinity/start-intro', async (req: AuthedRequest, res) => {
  try {
    const durationSec =
      typeof req.body?.durationSec === 'number' && Number.isFinite(req.body.durationSec)
        ? req.body.durationSec
        : 90;
    const show = await infinityShow.startThreeMinuteIntro(req.user!.username, durationSec);
    res.json({ show });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.post('/infinity/start-break', async (req: AuthedRequest, res) => {
  try {
    const durationSec =
      typeof req.body?.durationSec === 'number' && Number.isFinite(req.body.durationSec)
        ? req.body.durationSec
        : undefined;
    const show = await infinityShow.startBreakCountdown(durationSec, req.user!.username);
    res.json({ show });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.post('/infinity/intermission-duration', async (req: AuthedRequest, res) => {
  try {
    const dur = Number(req.body?.durationSec);
    if (!Number.isFinite(dur) || dur < 10 || dur > 3600) {
      res.status(400).json({ error: 'Intermission duration must be 10–3600 seconds' });
      return;
    }
    const show = await infinityShow.setIntermissionDuration(dur, req.user!.username);
    res.json({ show });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.post('/infinity/hold', async (req: AuthedRequest, res) => {
  try {
    const hold = Boolean(req.body?.hold);
    const show = await infinityShow.holdOrResume(hold, req.user!.username);
    res.json({ show });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.post('/infinity/stage-next', async (req: AuthedRequest, res) => {
  try {
    const show = await infinityShow.stageNextRound(req.user!.username);
    res.json({ show });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.post('/infinity/round-duration', async (req: AuthedRequest, res) => {
  try {
    const dur = Number(req.body?.durationSec);
    if (!Number.isFinite(dur) || dur < 60 || dur > 7200) {
      res.status(400).json({ error: 'Round duration must be 60–7200 seconds (1–120 minutes)' });
      return;
    }
    const show = await infinityShow.setRoundDuration(dur, req.user!.username);
    res.json({ show });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.post('/infinity/open-next', async (req: AuthedRequest, res) => {
  try {
    const skipReveal = Boolean(req.body?.skipReveal);
    const show = await infinityShow.openNextRound(skipReveal, req.user!.username);
    res.json({ show });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.post('/infinity/skip', async (req: AuthedRequest, res) => {
  try {
    const show = await infinityShow.skipTransition(req.user!.username);
    res.json({ show });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.post('/infinity/trigger-snap', async (req: AuthedRequest, res) => {
  try {
    const show = await infinityShow.triggerSnap(Boolean(req.body?.confirmed), req.user!.username);
    res.json({ show });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.post('/infinity/show-results', async (req: AuthedRequest, res) => {
  try {
    const show = await infinityShow.showResultsNow(req.user!.username);
    res.json({ show });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.post('/infinity/mode', async (req: AuthedRequest, res) => {
  try {
    const enabled = Boolean(req.body?.enabled);
    const show = await infinityShow.returnToStandardDashboard(enabled, req.user!.username);
    res.json({ show });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.post('/infinity/low-motion', async (req: AuthedRequest, res) => {
  try {
    const show = await infinityShow.setLowMotion(Boolean(req.body?.lowMotion), req.user!.username);
    res.json({ show });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.post('/infinity/mute', async (req: AuthedRequest, res) => {
  try {
    const show = await infinityShow.setMutedByHost(Boolean(req.body?.muted), req.user!.username);
    res.json({ show });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.post('/infinity/mute-round-music', async (req: AuthedRequest, res) => {
  try {
    const show = await infinityShow.setRoundMusicMutedByHost(
      Boolean(req.body?.muted),
      req.user!.username
    );
    res.json({ show });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

hostRouter.post('/infinity/sound-test', async (req: AuthedRequest, res) => {
  await infinityShow.triggerSoundTest(req.user!.username);
  res.json({ ok: true });
});

hostRouter.post('/infinity/stop-sound', async (req: AuthedRequest, res) => {
  await infinityShow.stopAllAudio(req.user!.username);
  res.json({ ok: true });
});

hostRouter.post('/infinity/reset-show', async (req: AuthedRequest, res) => {
  const show = await infinityShow.resetShowOnly(req.user!.username);
  res.json({ show });
});

hostRouter.post('/infinity/reset-event', async (req: AuthedRequest, res) => {
  try {
    const session = await marketEngine.resetFullEvent(req.user!.username);
    res.json({ session, show: infinityShow.getPublicState() });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// Isolated Rehearsal Sandbox (does NOT touch live competition data!)
hostRouter.post('/infinity/rehearsal/start', (req, res) => {
  const rehearsal = infinityShow.startRehearsal({
    introDurationSec: Number(req.body?.introDurationSec) || 12,
    tradingDurationSec: Number(req.body?.tradingDurationSec) || 12,
    intermissionDurationSec: Number(req.body?.intermissionDurationSec) || 10,
    revealDurationSec: Number(req.body?.revealDurationSec) || 5,
  });
  res.json({ rehearsal });
});

hostRouter.post('/infinity/rehearsal/advance', (_req, res) => {
  const rehearsal = infinityShow.advanceRehearsal();
  res.json({ rehearsal });
});

hostRouter.post('/infinity/rehearsal/stop', (_req, res) => {
  infinityShow.stopRehearsal();
  res.json({ ok: true });
});
