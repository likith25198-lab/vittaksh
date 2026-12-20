import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { db } from '../db/store.js';
import { marketEngine } from '../engine/MarketEngine.js';
import { requireHostAuth, signHostToken, type AuthedRequest } from '../middleware/auth.js';
import { config } from '../config.js';

export const authRouter = Router();

const loginLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 25,
  message: { error: 'Too many login attempts. Please wait a minute.' },
  standardHeaders: true,
  legacyHeaders: false,
});

const loginSchema = z.object({
  username: z.string().trim().min(1),
  password: z.string().min(1),
});

authRouter.post('/login', loginLimiter, async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }

    const user = await db.hostUsers.findOne({ username: parsed.data.username });
    if (!user) {
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    const valid = await bcrypt.compare(parsed.data.password, user.passwordHash);
    if (!valid) {
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    const token = signHostToken({
      userId: user.id,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
    });

    res.cookie('vittaksh_host_token', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.nodeEnv === 'production' && req.secure,
      maxAge: 24 * 60 * 60 * 1000,
    });

    await db.activityLogs.upsert({
      id: `log-${crypto.randomUUID()}`,
      sessionId: marketEngine.getCurrentSession()?.id ?? null,
      actor: user.username,
      category: 'auth',
      action: 'Host login',
      details: `${user.displayName} signed in to Host Control Panel`,
      timestamp: new Date().toISOString(),
    });

    res.json({
      token,
      user: {
        userId: user.id,
        username: user.username,
        displayName: user.displayName,
        role: user.role,
      },
    });
  } catch (err) {
    console.error('[Auth] Login error:', err);
    res.status(500).json({ error: 'Internal authentication error.' });
  }
});

authRouter.post('/logout', (_req, res) => {
  res.clearCookie('vittaksh_host_token');
  res.json({ ok: true });
});

authRouter.get('/me', requireHostAuth, (req: AuthedRequest, res) => {
  res.json({ user: req.user });
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(6, 'New password must be at least 6 characters'),
});

authRouter.post('/change-password', requireHostAuth, async (req: AuthedRequest, res) => {
  try {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' });
      return;
    }

    const user = await db.hostUsers.findById(req.user!.userId);
    if (!user) {
      res.status(404).json({ error: 'Host user not found' });
      return;
    }

    const valid = await bcrypt.compare(parsed.data.currentPassword, user.passwordHash);
    if (!valid) {
      res.status(400).json({ error: 'Current password is incorrect' });
      return;
    }

    const nextHash = await bcrypt.hash(parsed.data.newPassword, 10);
    await db.hostUsers.updateById(user.id, {
      passwordHash: nextHash,
      updatedAt: new Date().toISOString(),
    });

    res.json({ ok: true, message: 'Password updated successfully.' });
  } catch (err) {
    console.error('[Auth] Change password error:', err);
    res.status(500).json({ error: 'Failed to update password' });
  }
});
