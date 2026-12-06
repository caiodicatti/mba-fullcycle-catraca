import type { DbClient } from '../db.js';
import type { Event } from '../events/types.js';
import { findTicketByCode, TICKET_COLUMNS, type TicketRow, toTicket } from '../tickets/index.js';
import { type CheckinDecision, decideCheckin } from './decide.js';

/**
 * Performs a check-in of `code` at `event` inside the caller's transaction `tx`.
 * The caller must have locked the event row (`loadOwnedEvent(..., { db: tx, forUpdate: true })`),
 * so a concurrent cancellation (F06) is serialized with this check-in.
 *
 * The ticket row is locked (`FOR UPDATE`) when it belongs to the event, and the mark is a
 * conditional UPDATE (`checked_in_at IS NULL AND status = 'confirmed'`): two simultaneous
 * check-ins of the same code yield exactly one "Entrada liberada".
 */
export async function performCheckin(tx: DbClient, event: Event, rawCode: string): Promise<CheckinDecision> {
  const found = rawCode.trim() === '' ? null : await findTicketByCode(tx, rawCode);
  if (!found || found.eventId !== event.id) return decideCheckin({ event, ticket: found });

  const locked = await tx.query<TicketRow>(`SELECT ${TICKET_COLUMNS} FROM tickets WHERE id = $1 FOR UPDATE`, [
    found.id,
  ]);
  const ticket = locked.rows[0] ? toTicket(locked.rows[0]) : null;
  const decision = decideCheckin({ event, ticket });
  if (decision.outcome !== 'allowed' || !ticket) return decision;

  const marked = await tx.query(
    `UPDATE tickets SET checked_in_at = now(), updated_at = now()
      WHERE id = $1 AND event_id = $2 AND status = 'confirmed' AND checked_in_at IS NULL`,
    [ticket.id, event.id],
  );
  if (marked.rowCount === 1) return decision;

  // Defensive: the row changed despite the lock — decide again on the fresh state.
  const fresh = await tx.query<TicketRow>(`SELECT ${TICKET_COLUMNS} FROM tickets WHERE id = $1`, [ticket.id]);
  const again = decideCheckin({ event, ticket: fresh.rows[0] ? toTicket(fresh.rows[0]) : null });
  return again.outcome === 'allowed' ? decideCheckin({ event, ticket: { ...ticket, checkedInAt: new Date() } }) : again;
}
