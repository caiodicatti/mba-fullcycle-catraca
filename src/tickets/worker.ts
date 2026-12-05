import type { FastifyBaseLogger } from 'fastify';
import type { Db } from '../db.js';
import type { TicketStatus } from './types.js';

export const GATEWAY_TICK_MS = 200;

/**
 * Applies every gateway answer that is due (R08): pending tickets whose `gateway_respond_at`
 * has passed become `confirmed` (approved) or `declined` (declined — the seat is released).
 *
 * The `status = 'pending'` condition is the R11 guarantee: a ticket already `cancelled`/
 * `refunded` (F06) — or changed concurrently — is never touched (Postgres re-checks the WHERE
 * clause after waiting on a row lock). Returns the updated tickets.
 */
export async function processDueTickets(db: Db): Promise<Array<{ id: string; status: TicketStatus }>> {
  const { rows } = await db.query<{ id: string; status: TicketStatus }>(
    `UPDATE tickets
        SET status = CASE gateway_result WHEN 'approved' THEN 'confirmed' ELSE 'declined' END,
            updated_at = now()
      WHERE status = 'pending' AND gateway_respond_at <= clock_timestamp()
      RETURNING id, status`,
  );
  return rows;
}

/**
 * Starts the gateway worker: every `intervalMs` (default 200 ms) runs `processDueTickets`.
 * Ticks never overlap. Returns a stop function that resolves once the worker is idle.
 */
export function startGatewayWorker(
  db: Db,
  opts: { intervalMs?: number; log?: FastifyBaseLogger } = {},
): () => Promise<void> {
  const intervalMs = opts.intervalMs ?? GATEWAY_TICK_MS;
  let stopped = false;
  let timer: NodeJS.Timeout | null = null;
  let running: Promise<void> = Promise.resolve();

  const tick = async () => {
    try {
      const updated = await processDueTickets(db);
      if (updated.length > 0) opts.log?.info({ updated }, 'gateway answers applied');
    } catch (err) {
      opts.log?.error({ err }, 'gateway worker tick failed');
    }
  };

  const schedule = () => {
    if (stopped) return;
    timer = setTimeout(() => {
      running = tick().finally(schedule);
    }, intervalMs);
  };
  schedule();

  return async () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    await running;
  };
}
