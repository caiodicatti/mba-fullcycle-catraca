import type { FastifyInstance } from 'fastify';

/**
 * Event cancellation (F06): `POST /organizer/events/:id/cancel`, with `requireOrganizer` +
 * `loadOwnedEvent(req, id, { db: tx, forUpdate: true })`; in the same transaction
 * confirmed → refunded and pending → cancelled (the gateway worker only touches `pending`).
 * The form lives in `src/events/sections/cancel.ts`.
 */
export async function cancelRoutes(_app: FastifyInstance): Promise<void> {
  // F06 implementa aqui
}
