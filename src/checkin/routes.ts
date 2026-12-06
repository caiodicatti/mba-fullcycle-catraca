import type { FastifyInstance } from 'fastify';
import { currentUser, requireOrganizer } from '../auth/session.js';
import { withTx } from '../db.js';
import { renderManagePage } from '../events/manage-page.js';
import { loadOwnedEvent, sendEventNotFound } from '../events/owned.js';
import { performCheckin } from './service.js';

type CheckinRequest = { Params: { id: string }; Body: { code?: unknown } | undefined };

/**
 * Check-in (F05, R10): `POST /organizer/events/:id/checkin` (field `code`).
 * `requireOrganizer` + `loadOwnedEvent` (404 `Evento não encontrado` without data for a
 * non-owner, R13). Answers 200 with the management page re-rendered and the R10 message in
 * `<p id="checkin-result">`.
 */
export async function checkinRoutes(app: FastifyInstance): Promise<void> {
  app.post<CheckinRequest>('/organizer/events/:id/checkin', { preHandler: requireOrganizer }, async (req, reply) => {
    const raw = req.body?.code;
    const code = typeof raw === 'string' ? raw : '';

    const outcome = await withTx(app.db, async (tx) => {
      const event = await loadOwnedEvent(req, req.params.id, { db: tx, forUpdate: true });
      if (!event) return null;
      return { event, decision: await performCheckin(tx, event, code) };
    });
    if (!outcome) return sendEventNotFound(req, reply);

    const page = await renderManagePage({
      event: outcome.event,
      user: currentUser(req)!,
      db: app.db,
      checkinResult: outcome.decision.message,
    });
    return reply.code(200).type('text/html; charset=utf-8').send(page);
  });
}
