import { Router } from 'express';
import { marketEngine } from '../engine/MarketEngine.js';
import { getLanAddresses } from '../utils/network.js';
import { config } from '../config.js';
import { db } from '../db/store.js';

export const publicRouter = Router();

publicRouter.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'vittaksh-virtual-stock-exchange',
    dbBackend: db.backend,
    serverTime: new Date().toISOString(),
  });
});

// Strictly read-only public state: NEVER returns impacts, drafts, targets, directions, or host logs
publicRouter.get('/state', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(marketEngine.getPublicState());
});

publicRouter.get('/network-info', (_req, res) => {
  res.json({
    port: config.port,
    lanAddresses: getLanAddresses(),
    displayPath: '/display',
  });
});
