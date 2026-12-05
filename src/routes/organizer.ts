import type { FastifyInstance } from 'fastify';
import { currentUser, requireOrganizer } from '../auth/session.js';
import { layout } from '../views/layout.js';

/** Provisional organizer area (F02 replaces it with the real event list). */
export async function organizerRoutes(app: FastifyInstance): Promise<void> {
  app.get('/organizer/events', { preHandler: requireOrganizer }, async (req, reply) => {
    const body = `<h1>Meus eventos</h1>
<ul class="organizer-events"></ul>
<p class="empty">Você ainda não criou eventos.</p>`;
    return reply.type('text/html; charset=utf-8').send(layout('Meus eventos', body, currentUser(req)));
  });
}
