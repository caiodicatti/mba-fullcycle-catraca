import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { currentUser, requireOrganizer } from '../auth/session.js';
import type { User } from '../auth/types.js';
import { withTx } from '../db.js';
import { formatBRL, formatDateTimeBR } from '../views/format.js';
import { escapeHtml, layout } from '../views/layout.js';
import { assertCapacityAllowed } from './capacity.js';
import { renderManagePage, type SectionContext } from './manage-page.js';
import { loadOwnedEvent, sendEventNotFound } from './owned.js';
import { createEvent, listByOrganizer, publishEvent, updateEvent } from './repo.js';
import { errorList, eventFormFields } from './sections/form.js';
import { EVENT_STATUS_LABEL, type Event } from './types.js';
import { type EventFormValues, parseEventForm } from './validate.js';

export const MSG_CANCELLED_NOT_EDITABLE = 'Evento cancelado não pode ser editado';
export const MSG_ONLY_DRAFTS_PUBLISH = 'Somente rascunhos podem ser publicados';

type IdParams = { Params: { id: string } };

function html(reply: FastifyReply, status: number, body: string): FastifyReply {
  return reply.code(status).type('text/html; charset=utf-8').send(body);
}

/** The guard guarantees an organizer session on every route below. */
function organizer(req: FastifyRequest): User {
  return currentUser(req)!;
}

function listPage(user: User, events: Event[]): string {
  const items = events
    .map(
      (e) => `  <li class="organizer-event" data-event-id="${escapeHtml(e.id)}">
    <a href="/organizer/events/${escapeHtml(e.id)}">${escapeHtml(e.name)}</a>
    — <span class="event-status">${EVENT_STATUS_LABEL[e.status]}</span>
    — ${escapeHtml(formatDateTimeBR(e.startsAt))} — ${escapeHtml(e.venue)} — ${escapeHtml(formatBRL(e.priceCents))}
  </li>`,
    )
    .join('\n');
  const body = `<h1>Meus eventos</h1>
<p><a href="/organizer/events/new" id="new-event-link">Novo evento</a></p>
${events.length > 0 ? `<ul class="organizer-events">\n${items}\n</ul>` : '<ul class="organizer-events"></ul>\n<p class="empty">Você ainda não criou eventos.</p>'}`;
  return layout('Meus eventos', body, user);
}

function newEventPage(user: User, values: Partial<EventFormValues>, errors?: string[]): string {
  const body = `<p><a href="/organizer/events">&larr; Meus eventos</a></p>
<h1>Novo evento</h1>
${errorList(errors)}
<form method="post" action="/organizer/events" id="create-form">
${eventFormFields(values)}
  <button type="submit">Criar evento</button>
</form>`;
  return layout('Novo evento', body, user);
}

async function managePage(
  req: FastifyRequest,
  reply: FastifyReply,
  status: number,
  event: Event,
  extra: Partial<SectionContext> = {},
): Promise<FastifyReply> {
  const page = await renderManagePage({ event, user: organizer(req), db: req.server.db, ...extra });
  return html(reply, status, page);
}

export async function eventRoutes(app: FastifyInstance): Promise<void> {
  const guard = { preHandler: requireOrganizer };

  app.get('/organizer/events', guard, async (req, reply) => {
    const user = organizer(req);
    return html(reply, 200, listPage(user, await listByOrganizer(app.db, user.id)));
  });

  app.get('/organizer/events/new', guard, async (req, reply) => html(reply, 200, newEventPage(organizer(req), {})));

  app.post('/organizer/events', guard, async (req, reply) => {
    const user = organizer(req);
    const parsed = parseEventForm(req.body);
    if (!parsed.ok) return html(reply, 422, newEventPage(user, parsed.values, parsed.errors));
    const event = await createEvent(app.db, user.id, parsed.value);
    return reply.redirect(`/organizer/events/${event.id}`, 303);
  });

  app.get<IdParams>('/organizer/events/:id', guard, async (req, reply) => {
    const event = await loadOwnedEvent(req, req.params.id);
    if (!event) return sendEventNotFound(req, reply);
    return managePage(req, reply, 200, event);
  });

  app.post<IdParams>('/organizer/events/:id', guard, async (req, reply) => {
    const parsed = parseEventForm(req.body);
    const outcome = await withTx(app.db, async (tx) => {
      const event = await loadOwnedEvent(req, req.params.id, { db: tx, forUpdate: true });
      if (!event) return { kind: 'not_found' as const };
      if (event.status === 'cancelled') return { kind: 'cancelled' as const, event };
      if (!parsed.ok) return { kind: 'invalid' as const, event, errors: parsed.errors };
      const capacityError = await assertCapacityAllowed(tx, event.id, parsed.value.capacity);
      if (capacityError) return { kind: 'invalid' as const, event, errors: [capacityError] };
      return { kind: 'updated' as const, event: await updateEvent(tx, event.id, parsed.value) };
    });

    switch (outcome.kind) {
      case 'not_found':
        return sendEventNotFound(req, reply);
      case 'cancelled':
        return managePage(req, reply, 409, outcome.event, { errors: [MSG_CANCELLED_NOT_EDITABLE] });
      case 'invalid':
        return managePage(req, reply, 422, outcome.event, { editErrors: outcome.errors, editValues: parsed.values });
      case 'updated':
        return reply.redirect(`/organizer/events/${outcome.event.id}`, 303);
    }
  });

  app.post<IdParams>('/organizer/events/:id/publish', guard, async (req, reply) => {
    const published = await publishEvent(app.db, req.params.id, organizer(req).id);
    if (published) return reply.redirect(`/organizer/events/${published.id}`, 303);
    const event = await loadOwnedEvent(req, req.params.id);
    if (!event) return sendEventNotFound(req, reply);
    return managePage(req, reply, 409, event, { errors: [MSG_ONLY_DRAFTS_PUBLISH] });
  });
}
