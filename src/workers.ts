import type { FastifyBaseLogger } from 'fastify';
import type { AppConfig } from './config.js';
import type { Db } from './db.js';

export interface WorkerDeps {
  db: Db;
  config: AppConfig;
  log: FastifyBaseLogger;
}

/** Stops a background worker (resolves once it is idle). */
export type StopWorker = () => Promise<void>;

/**
 * Starts the in-process background workers. F01 has none; later features
 * (e.g. the F03 gateway worker) start theirs here and return their stop functions.
 */
export function startWorkers(_deps: WorkerDeps): StopWorker[] {
  return [];
}
