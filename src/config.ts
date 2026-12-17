import 'dotenv/config';

const nodeEnv = process.env.NODE_ENV ?? 'development';
const hasDatabase = Boolean(process.env.DATABASE_URL?.trim());
const hasRedis = Boolean(process.env.REDIS_URL?.trim());
const useMemoryStore =
  process.env.USE_MEMORY_STORE === 'true' ||
  (!hasDatabase && (Boolean(process.env.VERCEL) || nodeEnv === 'production'));

export const config = {
  port: parseInt(process.env.PORT ?? '3000', 10),
  databaseUrl:
    process.env.DATABASE_URL ?? 'postgresql://ffp:ffp_dev_password@localhost:5432/feature_flags',
  redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6379',
  nodeEnv,
  isTest: nodeEnv === 'test',
  apiKey: process.env.API_KEY ?? 'dev-only-insecure-key',
  hasDatabase,
  hasRedis,
  useMemoryStore,
};
