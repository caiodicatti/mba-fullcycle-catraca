import type { Db, DbClient } from '../db.js';
import { withTx } from '../db.js';
import { getOwnedEvent } from '../events/repo.js';
import type { Event } from '../events/types.js';

export const MSG_ONLY_PUBLISHED_CANCEL = 'Somente eventos publicados podem ser cancelados';
export const MSG_ALREADY_CANCELLED = 'Evento já cancelado';

export type CancelResult =
  | { ok: true; refunded: number; cancelled: number }
  | { ok: false; error: 'not_found' }
  | { ok: false; error: 'not_published'; message: string };

/**
 * Cancels an event whose row is already locked (`FOR UPDATE`) by `tx` (R11). Only published
 * events can be cancelled. In the same transaction: event → `cancelled` (+ `cancelled_at`),
 * confirmed tickets → `refunded`, pending tickets → `cancelled`. Declined tickets are kept.
 * The gateway worker only touches `status='pending'`, so a late answer changes nothing.
 */
export async function cancelLockedEvent(tx: DbClient, event: Event): Promise<CancelResult> {
  if (event.status !== 'published') {
    return {
      ok: false,
      error: 'not_published',
      message: event.status === 'cancelled' ? MSG_ALREADY_CANCELLED : MSG_ONLY_PUBLISHED_CANCEL,
    };
  }
  await tx.query(
    `UPDATE events SET status = 'cancelled', cancelled_at = now(), updated_at = now() WHERE id = $1`,
    [event.id],
  );
  const refunded = await tx.query(
    `UPDATE tickets SET status = 'refunded', updated_at = now() WHERE event_id = $1 AND status = 'confirmed'`,
    [event.id],
  );
  const cancelled = await tx.query(
    `UPDATE tickets SET status = 'cancelled', updated_at = now() WHERE event_id = $1 AND status = 'pending'`,
    [event.id],
  );
  return { ok: true, refunded: refunded.rowCount ?? 0, cancelled: cancelled.rowCount ?? 0 };
}

/** Standalone version (own transaction + lock), scoped to the owner `organizerId` (R13). */
export async function cancelEvent(db: Db, eventId: string, organizerId: number): Promise<CancelResult> {
  return withTx(db, async (tx) => {
    const event = await getOwnedEvent(tx, eventId, organizerId, { forUpdate: true });
    if (!event) return { ok: false, error: 'not_found' } as const;
    return cancelLockedEvent(tx, event);
  });
}
