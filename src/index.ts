import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import { buildServer } from './server';
import { config } from './config';

async function initSchema() {
  const schemaPath = path.resolve(__dirname, '..', 'db', 'schema.sql');
  if (!fs.existsSync(schemaPath)) return;

  const isLocalDb =
    config.databaseUrl.includes('localhost') ||
    config.databaseUrl.includes('127.0.0.1') ||
    config.databaseUrl.includes('sslmode=disable');

  const pool = new Pool({
    connectionString: config.databaseUrl,
    ...(config.nodeEnv === 'production' && !isLocalDb
      ? { ssl: { rejectUnauthorized: false } }
      : {}),
  });

  try {
    const sql = fs.readFileSync(schemaPath, 'utf8');
    await pool.query(sql);
  } catch (err) {
    console.error('Failed to initialize database schema:', err);
  } finally {
    await pool.end();
  }
}

async function start() {
  if (!config.useMemoryStore) {
    await initSchema();
  }

  const app = buildServer();

  app.listen({ port: config.port, host: '0.0.0.0' }, (err) => {
    if (err) {
      app.log.error(err);
      process.exit(1);
    }

    // Keep-alive: ping own health endpoint every 14 minutes to prevent
    // Render free tier from spinning down the server due to inactivity
    if (config.nodeEnv === 'production') {
      const KEEP_ALIVE_INTERVAL = 14 * 60 * 1000; // 14 minutes
      setInterval(async () => {
        try {
          await fetch(`http://127.0.0.1:${config.port}/health`);
        } catch {
          // Ignore errors — this is just a keep-alive ping
        }
      }, KEEP_ALIVE_INTERVAL);
    }
  });
}

start();
