import type { Queryable } from '../events/repo.js';
import { TICKET_COLUMNS, type Ticket, type TicketRow, toTicket } from './types.js';

/** Ticket by id (any channel), or null. */
export async function getTicketById(db: Queryable, id: string): Promise<Ticket | null> {
  const { rows } = await db.query<TicketRow>(`SELECT ${TICKET_COLUMNS} FROM tickets WHERE id = $1`, [id]);
  return rows[0] ? toTicket(rows[0]) : null;
}

/** Ticket by its 8-char code (input is trimmed and upper-cased), or null. Any event. */
export async function findTicketByCode(db: Queryable, code: string): Promise<Ticket | null> {
  const { rows } = await db.query<TicketRow>(`SELECT ${TICKET_COLUMNS} FROM tickets WHERE code = $1`, [
    code.trim().toUpperCase(),
  ]);
  return rows[0] ? toTicket(rows[0]) : null;
}

export type UserTicket = Ticket & { eventName: string; eventStartsAt: Date };

/** Tickets bought by a participant account (newest first), with the event name/date. */
export async function listTicketsByUser(db: Queryable, userId: number): Promise<UserTicket[]> {
  const cols = TICKET_COLUMNS.split(',')
    .map((c) => `t.${c.trim()}`)
    .join(', ');
  const { rows } = await db.query<TicketRow & { event_name: string; event_starts_at: Date }>(
    `SELECT ${cols}, e.name AS event_name, e.starts_at AS event_starts_at
       FROM tickets t JOIN events e ON e.id = t.event_id
      WHERE t.user_id = $1
      ORDER BY t.created_at DESC, t.id`,
    [userId],
  );
  return rows.map((r) => ({ ...toTicket(r), eventName: r.event_name, eventStartsAt: r.event_starts_at }));
}
