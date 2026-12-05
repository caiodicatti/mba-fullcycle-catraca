import type { FastifyInstance } from 'fastify';

/**
 * Partner API (F04), registered in `app.ts` with prefix `/api/partner`:
 * `GET /events`, `POST /events/:id/purchases`, `GET /tickets/:id` (X-Api-Key).
 * Use `listEventsForSale`, `createPurchase` (channel 'api') and `getTicketById` from `src/tickets/`.
 */
export async function partnerRoutes(_app: FastifyInstance): Promise<void> {
  // F04 implementa aqui
}
