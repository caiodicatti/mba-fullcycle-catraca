import type { FastifyInstance } from 'fastify';
import { currentUser, requireOrganizer } from '../auth/session.js';
import { withTx } from '../db.js';
import { renderManagePage } from '../events/manage-page.js';
import { loadOwnedEvent, sendEventNotFound } from '../events/owned.js';
import type { Event } from '../events/types.js';
import { cancelLockedEvent } from './service.js';

/**
 * Event cancellation (F06, R11): `POST /organizer/events/:id/cancel`, with `requireOrganizer` +
 * `loadOwnedEvent(req, id, { db: tx, forUpdate: true })`; in the same transaction
 * confirmed → refunded and pending → cancelled (the gateway worker only touches `pending`).
 * The form lives in `src/events/sections/cancel.ts`.
 */
export async function cancelRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Params: { id: string } }>(
    '/organizer/events/:id/cancel',
    { preHandler: requireOrganizer },
    async (req, reply) => {
      const outcome = await withTx(app.db, async (tx) => {
        const event = await loadOwnedEvent(req, req.params.id, { db: tx, forUpdate: true });
        if (!event) return { kind: 'not_found' as const };
        const result = await cancelLockedEvent(tx, event);
        if (!result.ok) return { kind: 'conflict' as const, event, message: result.error === 'not_published' ? result.message : '' };
        return { kind: 'cancelled' as const, event };
      });

      if (outcome.kind === 'not_found') return sendEventNotFound(req, reply);
      if (outcome.kind === 'cancelled') return reply.redirect(`/organizer/events/${outcome.event.id}`, 303);
      const event: Event = outcome.event;
      const page = await renderManagePage({ event, user: currentUser(req)!, db: app.db, errors: [outcome.message] });
      return reply.code(409).type('text/html; charset=utf-8').send(page);
    },
  );
}
