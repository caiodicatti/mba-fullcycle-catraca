import type { FastifyBaseLogger } from 'fastify';
import type { AppConfig } from './config.js';
import type { Db } from './db.js';
import { startGatewayWorker } from './tickets/worker.js';

export interface WorkerDeps {
  db: Db;
  config: AppConfig;
  log: FastifyBaseLogger;
}

/** Stops a background worker (resolves once it is idle). */
export type StopWorker = () => Promise<void>;

/**
 * Starts the in-process background workers (called from the boot in `server.ts`):
 * - F03 gateway worker (tick 200 ms), unless `GATEWAY_WORKER_ENABLED=false`.
 */
export function startWorkers(deps: WorkerDeps): StopWorker[] {
  const stops: StopWorker[] = [];
  if (deps.config.gatewayWorkerEnabled) {
    stops.push(startGatewayWorker(deps.db, { log: deps.log }));
    deps.log.info('gateway worker started');
  }
  return stops;
}
