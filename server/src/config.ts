import dotenv from 'dotenv';
import crypto from 'crypto';

dotenv.config();

export const config = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  mongodbUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/vittaksh_exchange',
  dbFallback: process.env.DB_FALLBACK !== 'false',
  dataDir: process.env.DATA_DIR || './data',
  jwtSecret:
    process.env.JWT_SECRET ||
    crypto.createHash('sha256').update(process.cwd() + '-vittaksh-dev').digest('hex'),
  defaultHostUsername: process.env.DEFAULT_HOST_USERNAME || 'organizer',
  defaultHostPassword: process.env.DEFAULT_HOST_PASSWORD || 'Vittaksh2026!',
  corsOrigin: process.env.CORS_ORIGIN || '*',
  publicDisplaySlug: process.env.PUBLIC_DISPLAY_SLUG || 'live',
};
