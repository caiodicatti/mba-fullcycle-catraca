import { EVENT_COLUMNS, type EventRow, type Queryable, toEvent } from '../events/repo.js';
import type { Event } from '../events/types.js';

export interface SeatStats {
  capacity: number;
  /** Pending + confirmed tickets (R05). */
  occupied: number;
  /** capacity − occupied (never negative); 0 when the event is cancelled (R05). */
  available: number;
}

/** Counts occupied seats (pending + confirmed) of an event. Use the locking tx when inside one. */
export async function countOccupied(db: Queryable, eventId: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM tickets WHERE event_id = $1 AND status IN ('pending', 'confirmed')`,
    [eventId],
  );
  return rows[0].n;
}

function available(capacity: number, occupied: number, status: string): number {
  return status === 'cancelled' ? 0 : Math.max(0, capacity - occupied);
}

/** Seat stats of an event (R05), always computed from `tickets`. Null when the event does not exist. */
export async function getSeatStats(db: Queryable, eventId: string): Promise<SeatStats | null> {
  const { rows } = await db.query<{ capacity: number; status: string; occupied: number }>(
    `SELECT e.capacity, e.status,
            (SELECT count(*)::int FROM tickets t
              WHERE t.event_id = e.id AND t.status IN ('pending', 'confirmed')) AS occupied
       FROM events e WHERE e.id = $1`,
    [eventId],
  );
  const row = rows[0];
  if (!row) return null;
  return { capacity: row.capacity, occupied: row.occupied, available: available(row.capacity, row.occupied, row.status) };
}

/** Available seats (R05) for many events in one query. Unknown ids are absent from the map. */
export async function availableSeatsMap(db: Queryable, eventIds: readonly string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (eventIds.length === 0) return map;
  const { rows } = await db.query<{ id: string; capacity: number; status: string; occupied: number }>(
    `SELECT e.id, e.capacity, e.status, count(t.id)::int AS occupied
       FROM events e
       LEFT JOIN tickets t ON t.event_id = e.id AND t.status IN ('pending', 'confirmed')
      WHERE e.id = ANY($1::text[])
      GROUP BY e.id`,
    [eventIds],
  );
  for (const r of rows) map.set(r.id, available(r.capacity, r.occupied, r.status));
  return map;
}

export type EventForSale = Event & { availableSeats: number };

const FOR_SALE_SQL = `
  SELECT ${EVENT_COLUMNS
    .split(',')
    .map((c) => `e.${c.trim()}`)
    .join(', ')},
         (SELECT count(*)::int FROM tickets t
           WHERE t.event_id = e.id AND t.status IN ('pending', 'confirmed')) AS occupied
    FROM events e
   WHERE e.status = 'published'`;

type ForSaleRow = EventRow & { occupied: number };

function toForSale(row: ForSaleRow): EventForSale {
  const event = toEvent(row);
  return { ...event, availableSeats: available(event.capacity, row.occupied, event.status) };
}

/** Events on sale (published, not cancelled — R02), ordered by start date, with available seats (R05). */
export async function listEventsForSale(db: Queryable): Promise<EventForSale[]> {
  const { rows } = await db.query<ForSaleRow>(`${FOR_SALE_SQL} ORDER BY e.starts_at, e.created_at`);
  return rows.map(toForSale);
}

/** One event on sale with its available seats, or null (unknown, draft or cancelled). */
export async function getEventForSale(db: Queryable, eventId: string): Promise<EventForSale | null> {
  const { rows } = await db.query<ForSaleRow>(`${FOR_SALE_SQL} AND e.id = $1`, [eventId]);
  return rows[0] ? toForSale(rows[0]) : null;
}
