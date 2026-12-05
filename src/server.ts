import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createPool } from './db.js';
import { runMigrations } from './migrate.js';
import { runSeed } from './seed.js';
import { startWorkers } from './workers.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const db = createPool(config.databaseUrl);
  const app = await buildApp({ db, config, logger: { level: config.logLevel } });

  const applied = await runMigrations(db);
  app.log.info({ applied }, 'migrations done');
  await runSeed(db);
  app.log.info('seed done');

  const stopWorkers = startWorkers({ db, config, log: app.log });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    app.log.info({ signal }, 'shutting down');
    try {
      await app.close();
      await Promise.all(stopWorkers.map((stop) => stop()));
      await db.end();
    } finally {
      process.exit(0);
    }
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));

  await app.listen({ port: config.port, host: config.host });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
