import { z } from 'zod';

export const stockSymbolSchema = z.enum([
  'GOOGLE',
  'FEDERALBNK',
  'NVDA',
  'NTPC',
  'TATAMOTORS',
]);

export const operatingModeSchema = z.enum(['manual', 'auto', 'target']);

export const marketDirectionSchema = z.enum([
  'strong_bullish',
  'bullish',
  'neutral',
  'bearish',
  'strong_bearish',
]);

export const volatilitySchema = z.enum(['low', 'medium', 'high']);

export const openingPriceSchema = z
  .number()
  .finite()
  .min(1500, 'Opening price must be at least ₹1,500')
  .max(2000, 'Opening price must not exceed ₹2,000');

export const adjustPriceSchema = z.object({
  method: z.enum(['exact', 'fixed', 'percent', 'target']),
  value: z.number().finite(),
  durationSec: z.number().finite().min(0).max(3600).optional().default(60),
  delaySec: z.number().finite().min(0).max(1800).optional().default(0),
  volatility: volatilitySchema.optional().default('medium'),
  afterAction: z.enum(['hold', 'auto']).optional().default('hold'),
  expectedRevision: z.number().int().optional(),
  overrideExisting: z.boolean().optional().default(true),
});

export const updateStockConfigSchema = z.object({
  openingPrice: openingPriceSchema.optional(),
  mode: operatingModeSchema.optional(),
  direction: marketDirectionSchema.optional(),
  volatility: volatilitySchema.optional(),
  frozen: z.boolean().optional(),
  cancelTarget: z.boolean().optional(),
});

export const newsImpactItemSchema = z.object({
  symbol: stockSymbolSchema,
  impactType: z.enum(['none', 'percent', 'fixed', 'target']),
  value: z.number().finite(),
  reactionMode: z.enum(['instant', 'gradual']).default('gradual'),
  delaySec: z.number().finite().min(0).max(1800).default(0),
  durationSec: z.number().finite().min(2).max(3600).default(60),
  volatility: volatilitySchema.default('medium'),
  afterAction: z.enum(['hold', 'auto']).default('auto'),
});

export const newsBodySchema = z.object({
  headline: z.string().trim().min(3).max(240),
  description: z.string().trim().min(3).max(1500),
  category: z.string().trim().min(1).max(60).optional().default('Market Update'),
  isBreaking: z.boolean().optional().default(false),
  stockSymbols: z.array(stockSymbolSchema).optional().default([]),
  impactMode: z.enum(['manual', 'automatic']).optional().default('manual'),
  scheduleMode: z.enum(['manual', 'elapsed', 'sequence']).optional().default('manual'),
  scheduledAtElapsedSec: z.number().finite().min(0).max(86400).nullable().optional().default(null),
  sequenceOrder: z.number().int().min(1).max(999).nullable().optional().default(null),
  impacts: z.array(newsImpactItemSchema).optional().default([]),
  publishNow: z.boolean().optional().default(false),
  saveAsScheduled: z.boolean().optional().default(false),
  sessionId: z.string().nullable().optional().default(null),
});

export const scenarioActionSchema = z.object({
  symbol: stockSymbolSchema,
  enabled: z.boolean().default(true),
  actionType: z.enum(['target', 'percent', 'fixed', 'auto_mode']),
  value: z.number().finite().default(0),
  durationSec: z.number().finite().min(0).max(3600).default(60),
  delaySec: z.number().finite().min(0).max(1800).default(0),
  direction: marketDirectionSchema.default('neutral'),
  volatility: volatilitySchema.default('medium'),
  afterAction: z.enum(['hold', 'auto']).default('auto'),
  followUp: z
    .object({
      enabled: z.boolean().default(false),
      actionType: z.enum(['percent', 'fixed', 'target']).default('percent'),
      value: z.number().finite().default(0),
      durationSec: z.number().finite().min(2).max(3600).default(60),
      delaySec: z.number().finite().min(0).max(1800).default(0),
      volatility: volatilitySchema.default('medium'),
      afterAction: z.enum(['hold', 'auto']).default('auto'),
    })
    .nullable()
    .optional(),
});

export const scenarioBodySchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).optional().default(''),
  tag: z.string().trim().max(40).optional().default('Custom'),
  includeNews: z.boolean().optional().default(false),
  newsHeadline: z.string().trim().max(240).optional().default(''),
  newsDescription: z.string().trim().max(1500).optional().default(''),
  newsIsBreaking: z.boolean().optional().default(false),
  actions: z.array(scenarioActionSchema).min(1).max(5),
  scheduledAtElapsedSec: z.number().finite().min(0).max(86400).nullable().optional().default(null),
  scheduledSessionId: z.string().nullable().optional().default(null),
});

export const createSessionSchema = z.object({
  name: z.string().trim().min(2).max(120),
  durationSec: z.number().finite().min(30).max(14400),
  openingPrices: z
    .record(stockSymbolSchema, openingPriceSchema)
    .optional(),
  initialModes: z
    .record(
      stockSymbolSchema,
      z.object({
        mode: operatingModeSchema,
        direction: marketDirectionSchema,
        volatility: volatilitySchema,
      })
    )
    .optional(),
  makeCurrent: z.boolean().optional().default(true),
});
