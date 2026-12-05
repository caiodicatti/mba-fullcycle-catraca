import { randomBytes } from 'node:crypto';
import type { Db, DbClient } from '../db.js';
import type { Event, EventStatus } from './types.js';
import type { EventInput } from './validate.js';

/** Anything with `query` (pool or a transaction client). */
export type Queryable = Db | DbClient;

export interface EventRow {
  id: string;
  organizer_id: number;
  name: string;
  starts_at: Date;
  venue: string;
  capacity: number;
  price_cents: number;
  status: EventStatus;
  created_at: Date;
  updated_at: Date;
  published_at: Date | null;
  cancelled_at: Date | null;
}

export const EVENT_COLUMNS =
  'id, organizer_id, name, starts_at, venue, capacity, price_cents, status, created_at, updated_at, published_at, cancelled_at';

export function toEvent(row: EventRow): Event {
  return {
    id: row.id,
    organizerId: row.organizer_id,
    name: row.name,
    startsAt: row.starts_at,
    venue: row.venue,
    capacity: row.capacity,
    priceCents: row.price_cents,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    publishedAt: row.published_at,
    cancelledAt: row.cancelled_at,
  };
}

const BASE36 = '0123456789abcdefghijklmnopqrstuvwxyz';

/** `evt_` + 10 random base36 characters. */
export function newEventId(): string {
  const bytes = randomBytes(10);
  let s = '';
  for (const b of bytes) s += BASE36[b % 36];
  return `evt_${s}`;
}

export async function createEvent(db: Queryable, organizerId: number, input: EventInput): Promise<Event> {
  const { rows } = await db.query<EventRow>(
    `INSERT INTO events (id, organizer_id, name, starts_at, venue, capacity, price_cents)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING ${EVENT_COLUMNS}`,
    [newEventId(), organizerId, input.name, input.startsAt, input.venue, input.capacity, input.priceCents],
  );
  return toEvent(rows[0]);
}

export async function getEventById(db: Queryable, id: string): Promise<Event | null> {
  const { rows } = await db.query<EventRow>(`SELECT ${EVENT_COLUMNS} FROM events WHERE id = $1`, [id]);
  return rows[0] ? toEvent(rows[0]) : null;
}

/**
 * The event only if it belongs to `organizerId` (R13). With `forUpdate`, locks the row
 * (call inside a transaction).
 */
export async function getOwnedEvent(
  db: Queryable,
  id: string,
  organizerId: number,
  opts: { forUpdate?: boolean } = {},
): Promise<Event | null> {
  const { rows } = await db.query<EventRow>(
    `SELECT ${EVENT_COLUMNS} FROM events WHERE id = $1 AND organizer_id = $2${opts.forUpdate ? ' FOR UPDATE' : ''}`,
    [id, organizerId],
  );
  return rows[0] ? toEvent(rows[0]) : null;
}

export async function listByOrganizer(db: Queryable, organizerId: number): Promise<Event[]> {
  const { rows } = await db.query<EventRow>(
    `SELECT ${EVENT_COLUMNS} FROM events WHERE organizer_id = $1 ORDER BY starts_at, created_at`,
    [organizerId],
  );
  return rows.map(toEvent);
}

/** Overwrites the editable fields. Caller is responsible for locking/state checks. */
export async function updateEvent(db: Queryable, id: string, input: EventInput): Promise<Event> {
  const { rows } = await db.query<EventRow>(
    `UPDATE events
        SET name = $2, starts_at = $3, venue = $4, capacity = $5, price_cents = $6, updated_at = now()
      WHERE id = $1
      RETURNING ${EVENT_COLUMNS}`,
    [id, input.name, input.startsAt, input.venue, input.capacity, input.priceCents],
  );
  return toEvent(rows[0]);
}

/** draft → published, atomically. Returns null when the event is not an owned draft. */
export async function publishEvent(db: Queryable, id: string, organizerId: number): Promise<Event | null> {
  const { rows } = await db.query<EventRow>(
    `UPDATE events
        SET status = 'published', published_at = now(), updated_at = now()
      WHERE id = $1 AND organizer_id = $2 AND status = 'draft'
      RETURNING ${EVENT_COLUMNS}`,
    [id, organizerId],
  );
  return rows[0] ? toEvent(rows[0]) : null;
}
