import type { FastifyInstance } from 'fastify';
import { currentUser } from '../auth/session.js';
import { layout } from '../views/layout.js';

/** Provisional storefront (F03 replaces it with the real event list). */
export async function homeRoutes(app: FastifyInstance): Promise<void> {
  app.get('/', async (req, reply) => {
    const body = `<h1>Eventos</h1>
<ul class="events"></ul>
<p class="empty">Nenhum evento à venda no momento.</p>`;
    return reply.type('text/html; charset=utf-8').send(layout('Eventos', body, currentUser(req)));
  });
}
