import type { FastifyReply, FastifyRequest } from 'fastify';
import { currentUser } from '../auth/session.js';
import { layout } from '../views/layout.js';
import { getOwnedEvent, type Queryable } from './repo.js';
import type { Event } from './types.js';

export const MSG_EVENT_NOT_FOUND = 'Evento não encontrado';

/**
 * Loads event `id` only if it belongs to the logged-in organizer (R13). Returns null for
 * an unknown id, another organizer's event or a missing session — the caller then answers
 * with `sendEventNotFound` (same 404 for every case, no event data).
 *
 * Use after `requireOrganizer`. Pass `{ db: tx, forUpdate: true }` to lock the row inside
 * a transaction.
 */
export async function loadOwnedEvent(
  req: FastifyRequest,
  id: string,
  opts: { db?: Queryable; forUpdate?: boolean } = {},
): Promise<Event | null> {
  const user = currentUser(req);
  if (!user || user.role !== 'organizer') return null;
  return getOwnedEvent(opts.db ?? req.server.db, id, user.id, { forUpdate: opts.forUpdate });
}

/** 404 `Evento não encontrado` page without any event data. */
export function sendEventNotFound(req: FastifyRequest, reply: FastifyReply): FastifyReply {
  return reply
    .code(404)
    .type('text/html; charset=utf-8')
    .send(
      layout(
        MSG_EVENT_NOT_FOUND,
        `<h1>${MSG_EVENT_NOT_FOUND}</h1>\n<p class="error">${MSG_EVENT_NOT_FOUND}</p>\n<p><a href="/organizer/events">Voltar para meus eventos</a></p>`,
        currentUser(req),
      ),
    );
}
