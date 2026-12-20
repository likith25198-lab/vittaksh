import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { Server as SocketIOServer } from 'socket.io';
import { config } from './config.js';
import { db } from './db/store.js';
import { seedDatabase } from './db/seed.js';
import { marketEngine } from './engine/MarketEngine.js';
import { infinityShow } from './engine/InfinityShowController.js';
import { authRouter } from './routes/auth.js';
import { publicRouter } from './routes/public.js';
import { hostRouter } from './routes/host.js';
import { verifyHostToken } from './middleware/auth.js';
import { getLanAddresses } from './utils/network.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function bootstrap() {
  await db.connect();
  await seedDatabase();

  const app = express();
  const server = http.createServer(app);

  const corsOrigins =
    config.corsOrigin === '*'
      ? true
      : config.corsOrigin.split(',').map((o) => o.trim());

  app.use(
    helmet({
      contentSecurityPolicy: false, // Allows Vite/SPA scripts & Google Fonts in LAN setups
    })
  );
  app.use(
    cors({
      origin: corsOrigins,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  // API routes
  app.use('/api/public', publicRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/host', hostRouter);

  // Serve built frontend in production if present
  const clientDist = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io/')) {
        next();
        return;
      }
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  // Socket.IO real-time synchronization
  const io = new SocketIOServer(server, {
    cors: {
      origin: corsOrigins,
      credentials: true,
    },
    pingInterval: 10000,
    pingTimeout: 5000,
  });

  io.on('connection', (socket) => {
    // Every connected client safely joins the read-only public room
    socket.join('public');

    // Only verified JWT host clients may join the private host room
    const token =
      typeof socket.handshake.auth?.token === 'string'
        ? socket.handshake.auth.token
        : typeof socket.handshake.query?.token === 'string'
          ? socket.handshake.query.token
          : null;

    const hostUser = token ? verifyHostToken(token) : null;
    if (hostUser) {
      socket.join('host');
      socket.emit('host:state', marketEngine.getHostSnapshot());
    }

    // Send immediate authoritative snapshot so reconnecting displays catch up immediately
    socket.emit('market:state', marketEngine.getPublicState());

    let registeredProjectorId: string | null = null;
    socket.on('projector:register', (report: Record<string, unknown>) => {
      const clientId = typeof report?.clientId === 'string' ? report.clientId : socket.id;
      registeredProjectorId = clientId;
      infinityShow.registerProjector(clientId, report);
    });

    socket.on('projector:audio', (report: Record<string, unknown>) => {
      const clientId = typeof report?.clientId === 'string' ? report.clientId : registeredProjectorId ?? socket.id;
      registeredProjectorId = clientId;
      infinityShow.registerProjector(clientId, report);
    });

    socket.on('disconnect', () => {
      if (registeredProjectorId) {
        infinityShow.unregisterProjector(registeredProjectorId);
      }
    });

    socket.on('request:sync', () => {
      socket.emit('market:state', marketEngine.getPublicState());
      socket.emit('infinity:state', infinityShow.getPublicState());
      socket.emit('infinity:rehearsal', infinityShow.getRehearsalState());
      if (hostUser) {
        socket.emit('host:state', marketEngine.getHostSnapshot());
      }
    });
  });

  await marketEngine.init(io);

  server.listen(config.port, '0.0.0.0', () => {
    const lans = getLanAddresses();
    console.log('');
    console.log('===============================================================');
    console.log('  Vittaksh 2026 — Virtual Stock Exchange');
    console.log(`  Server listening on: http://localhost:${config.port}`);
    if (lans.length > 0) {
      console.log(`  LAN Projector URL:   http://${lans[0]}:${config.port}/display`);
      console.log(`  LAN Host Panel URL:  http://${lans[0]}:${config.port}/host`);
    }
    console.log(`  Database backend:    ${db.connectionDetail}`);
    console.log('===============================================================');
    console.log('');
  });

  const shutdown = () => {
    marketEngine.stopLoops(true);
    db.flushSync();
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('[Fatal] Server startup failed:', err);
  process.exit(1);
});
