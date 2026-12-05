import type { FastifyInstance, FastifyReply } from 'fastify';
import { currentUser, requireParticipant } from '../auth/session.js';
import type { User } from '../auth/types.js';
import { field } from '../http.js';
import { createPurchase } from '../tickets/purchase.js';
import { listTicketsByUser } from '../tickets/queries.js';
import { type EventForSale, getEventForSale, listEventsForSale } from '../tickets/seats.js';
import { TICKET_STATUS_LABEL } from '../tickets/types.js';
import { formatBRL, formatDateTimeBR } from '../views/format.js';
import { errorMessage, escapeHtml, layout } from '../views/layout.js';

export const MSG_SOLD_OUT = 'Ingressos esgotados';
export const MSG_INVALID_CARD = 'Número do cartão inválido';
export const MSG_EVENT_NOT_FOUND = 'Evento não encontrado';

type IdParams = { Params: { id: string } };

function html(reply: FastifyReply, status: number, body: string): FastifyReply {
  return reply.code(status).type('text/html; charset=utf-8').send(body);
}

/** Purchase area of an event: sold out text, purchase form (participant) or login link. */
function purchaseArea(event: EventForSale, user: User | null): string {
  if (event.availableSeats <= 0) return `<p class="sold-out">${MSG_SOLD_OUT}</p>`;
  if (!user) return `<p><a href="/login" class="login-to-buy">Entre para comprar</a></p>`;
  if (user.role !== 'participant') return '';
  return `<form method="post" action="/events/${escapeHtml(event.id)}/purchase" class="purchase-form">
      <label>Número do cartão <input type="text" name="cardNumber" required inputmode="numeric" maxlength="16" placeholder="4000000000000001"></label>
      <button type="submit">Comprar ingresso</button>
    </form>`;
}

/** `<li class="event" data-event-id>` (PRD §2.4) — used by the storefront and the event page. */
function eventItem(event: EventForSale, user: User | null): string {
  return `  <li class="event" data-event-id="${escapeHtml(event.id)}">
    <h2 class="event-name"><a href="/events/${escapeHtml(event.id)}">${escapeHtml(event.name)}</a></h2>
    <p><span class="starts-at">${escapeHtml(formatDateTimeBR(event.startsAt))}</span> — <span class="venue">${escapeHtml(event.venue)}</span></p>
    <p>Preço: <span class="price">${escapeHtml(formatBRL(event.priceCents))}</span></p>
    <p>Vagas disponíveis: <span class="available">${event.availableSeats}</span></p>
    ${purchaseArea(event, user)}
  </li>`;
}

function storefrontPage(events: EventForSale[], user: User | null): string {
  const list =
    events.length > 0
      ? `<ul class="events">\n${events.map((e) => eventItem(e, user)).join('\n')}\n</ul>`
      : '<ul class="events"></ul>\n<p class="empty">Nenhum evento à venda no momento.</p>';
  return layout('Eventos', `<h1>Eventos</h1>\n${list}`, user);
}

function eventPage(event: EventForSale, user: User | null, error?: string): string {
  const body = `<p><a href="/">&larr; Eventos</a></p>
<h1>${escapeHtml(event.name)}</h1>
${errorMessage(error)}
<ul class="events">
${eventItem(event, user)}
</ul>`;
  return layout(event.name, body, user);
}

function notFoundPage(user: User | null): string {
  return layout(
    MSG_EVENT_NOT_FOUND,
    `<h1>${MSG_EVENT_NOT_FOUND}</h1>\n${errorMessage(MSG_EVENT_NOT_FOUND)}\n<p><a href="/">Ver eventos à venda</a></p>`,
    user,
  );
}

function myTicketsPage(user: User, tickets: Awaited<ReturnType<typeof listTicketsByUser>>): string {
  const rows = tickets
    .map(
      (t) => `  <tr class="ticket" data-ticket-id="${escapeHtml(t.id)}">
    <td class="event">${escapeHtml(t.eventName)}</td>
    <td class="starts-at">${escapeHtml(formatDateTimeBR(t.eventStartsAt))}</td>
    <td class="status">${TICKET_STATUS_LABEL[t.status]}</td>
    <td class="code">${escapeHtml(t.code)}</td>
    <td class="price">${escapeHtml(formatBRL(t.priceCents))}</td>
  </tr>`,
    )
    .join('\n');
  const body = `<h1>Meus ingressos</h1>
<table class="tickets">
<thead><tr><th>Evento</th><th>Data</th><th>Status</th><th>Código</th><th>Valor</th></tr></thead>
<tbody>
${rows}
</tbody>
</table>
${tickets.length === 0 ? '<p class="empty">Você ainda não comprou ingressos.</p>' : ''}
<p class="hint">Recarregue a página para ver o status atualizado.</p>`;
  return layout('Meus ingressos', body, user);
}

/** Storefront (R02, R05, R07), event page, web purchase (R06) and "Meus ingressos" (R09). */
export async function storefrontRoutes(app: FastifyInstance): Promise<void> {
  app.get('/', async (req, reply) => {
    return html(reply, 200, storefrontPage(await listEventsForSale(app.db), currentUser(req)));
  });

  app.get<IdParams>('/events/:id', async (req, reply) => {
    const event = await getEventForSale(app.db, req.params.id);
    if (!event) return html(reply, 404, notFoundPage(currentUser(req)));
    return html(reply, 200, eventPage(event, currentUser(req)));
  });

  app.post<IdParams>('/events/:id/purchase', { preHandler: requireParticipant }, async (req, reply) => {
    const user = currentUser(req)!;
    const result = await createPurchase(app.db, {
      eventId: req.params.id,
      cardNumber: field(req.body, 'cardNumber').trim(),
      buyerEmail: user.email,
      userId: user.id,
      channel: 'web',
    });
    if (result.ok) return reply.redirect('/me/tickets', 303);

    const event = await getEventForSale(app.db, req.params.id);
    if (result.error === 'event_not_available' || !event) return html(reply, 404, notFoundPage(user));
    if (result.error === 'invalid_card') return html(reply, 422, eventPage(event, user, MSG_INVALID_CARD));
    return html(reply, 409, eventPage(event, user, MSG_SOLD_OUT));
  });

  app.get('/me/tickets', { preHandler: requireParticipant }, async (req, reply) => {
    const user = currentUser(req)!;
    return html(reply, 200, myTicketsPage(user, await listTicketsByUser(app.db, user.id)));
  });
}
