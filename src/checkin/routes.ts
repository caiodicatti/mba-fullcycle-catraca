import type { FastifyInstance } from 'fastify';

/**
 * Check-in (F05): `POST /organizer/events/:id/checkin` (field `code`), with `requireOrganizer`
 * + `loadOwnedEvent`, `findTicketByCode` from `src/tickets/` and the column `tickets.checked_in_at`.
 * The form lives in `src/events/sections/checkin.ts`.
 */
export async function checkinRoutes(_app: FastifyInstance): Promise<void> {
  // F05 implementa aqui
}
