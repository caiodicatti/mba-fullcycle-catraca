import type { Queryable } from '../events/repo.js';

/** Event panel numbers (R12). */
export interface Panel {
  confirmed: number;
  pending: number;
  checkins: number;
  available: number;
  revenueCents: number;
  refunded: number;
}

const EMPTY_PANEL: Panel = { confirmed: 0, pending: 0, checkins: 0, available: 0, revenueCents: 0, refunded: 0 };

interface PanelRow {
  capacity: number;
  status: string;
  confirmed: number;
  pending: number;
  checkins: number;
  refunded: number;
  /** bigint → string from pg (avoids int overflow). */
  revenue_cents: string | number;
}

/**
 * Panel of an event (R12, F07), computed on every call from `tickets` in a single aggregate
 * query (no denormalized counters — AGENTS.md rule 2). Rendered by `src/events/sections/panel.ts`.
 *
 * - confirmed: `confirmed` tickets (including checked-in ones)
 * - pending: `pending` tickets
 * - checkins: `confirmed` tickets with `checked_in_at`
 * - available: R05 — capacity − (pending + confirmed), never negative, 0 when the event is cancelled
 * - revenueCents: sum of `price_cents` of `confirmed` tickets (price stored at purchase time, R03)
 * - refunded: `refunded` tickets
 *
 * Declined/cancelled tickets count nowhere. Unknown event → all zeros (callers check ownership first).
 */
export async function getPanel(db: Queryable, eventId: string): Promise<Panel> {
  const { rows } = await db.query<PanelRow>(
    `SELECT e.capacity, e.status,
            count(t.id) FILTER (WHERE t.status = 'confirmed')::int AS confirmed,
            count(t.id) FILTER (WHERE t.status = 'pending')::int AS pending,
            count(t.id) FILTER (WHERE t.status = 'confirmed' AND t.checked_in_at IS NOT NULL)::int AS checkins,
            count(t.id) FILTER (WHERE t.status = 'refunded')::int AS refunded,
            coalesce(sum(t.price_cents) FILTER (WHERE t.status = 'confirmed'), 0)::bigint AS revenue_cents
       FROM events e
       LEFT JOIN tickets t ON t.event_id = e.id
      WHERE e.id = $1
      GROUP BY e.id`,
    [eventId],
  );
  const row = rows[0];
  if (!row) return { ...EMPTY_PANEL };
  const occupied = row.pending + row.confirmed;
  return {
    confirmed: row.confirmed,
    pending: row.pending,
    checkins: row.checkins,
    available: row.status === 'cancelled' ? 0 : Math.max(0, row.capacity - occupied),
    revenueCents: Number(row.revenue_cents),
    refunded: row.refunded,
  };
}
