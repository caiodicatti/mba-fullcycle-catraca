import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createPurchase, getTicketById, listEventsForSale, type EventForSale, type Ticket } from '../tickets/index.js';
import { toIsoWithOffset } from '../views/format.js';

/**
 * Partner API (F04), registered in `app.ts` with prefix `/api/partner`. Fixed contract (brief):
 *
 * - `GET /events` → 200 `[{ id, name, startsAt, priceCents, availableSeats }]`
 * - `POST /events/:eventId/purchases` `{ buyerEmail, cardNumber }` → 202 `{ ticketId, code, status }`
 * - `GET /tickets/:ticketId` → 200 `{ ticketId, code, eventId, status, checkedIn }`
 *
 * Order of checks: 401 `unauthorized` (onRequest, before the body is parsed) → 422
 * `invalid_request` → 404 `event_not_available` → 409 `sold_out`.
 */

export const API_ERRORS = {
  unauthorized: { error: 'unauthorized' },
  invalidRequest: { error: 'invalid_request' },
  eventNotAvailable: { error: 'event_not_available' },
  soldOut: { error: 'sold_out' },
  ticketNotFound: { error: 'ticket_not_found' },
  notFound: { error: 'not_found' },
  internal: { error: 'internal_error' },
} as const;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CARD_RE = /^\d{16}$/;
const MAX_EMAIL_LENGTH = 254;

export interface PartnerEvent {
  id: string;
  name: string;
  startsAt: string;
  priceCents: number;
  availableSeats: number;
}

export interface PartnerTicket {
  ticketId: string;
  code: string;
  eventId: string;
  status: string;
  checkedIn: boolean;
}

export interface PurchaseBody {
  buyerEmail: string;
  cardNumber: string;
}

export function toPartnerEvent(e: EventForSale): PartnerEvent {
  return {
    id: e.id,
    name: e.name,
    startsAt: toIsoWithOffset(e.startsAt),
    priceCents: e.priceCents,
    availableSeats: e.availableSeats,
  };
}

export function toPartnerTicket(t: Ticket): PartnerTicket {
  return { ticketId: t.id, code: t.code, eventId: t.eventId, status: t.status, checkedIn: t.checkedInAt !== null };
}

/**
 * Validates the purchase body: a JSON object with `buyerEmail` (well-formed e-mail string) and
 * `cardNumber` (string of exactly 16 digits). Extra fields are ignored. Returns null when invalid.
 */
export function validatePurchaseBody(body: unknown): PurchaseBody | null {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return null;
  const { buyerEmail, cardNumber } = body as Record<string, unknown>;
  if (typeof buyerEmail !== 'string' || buyerEmail.length > MAX_EMAIL_LENGTH || !EMAIL_RE.test(buyerEmail)) return null;
  if (typeof cardNumber !== 'string' || !CARD_RE.test(cardNumber)) return null;
  return { buyerEmail, cardNumber };
}

const digest = (s: string) => createHash('sha256').update(s, 'utf8').digest();

/** Constant-time API key check (both sides hashed, so lengths always match). */
export function isValidApiKey(provided: unknown, expected: string): boolean {
  if (typeof provided !== 'string' || provided.length === 0 || expected.length === 0) return false;
  return timingSafeEqual(digest(provided), digest(expected));
}

/** Tolerant JSON parse: anything that is not valid JSON becomes `undefined` (→ 422 in the handler). */
function parseJsonOrUndefined(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

function isJsonContentType(req: FastifyRequest): boolean {
  const ct = req.headers['content-type'];
  if (typeof ct !== 'string') return false;
  const mime = ct.split(';')[0].trim().toLowerCase();
  return mime === 'application/json' || mime.endsWith('+json');
}

function json(reply: FastifyReply, status: number, body: unknown): FastifyReply {
  return reply.code(status).type('application/json; charset=utf-8').send(body);
}

type EventParams = { Params: { eventId: string } };
type TicketParams = { Params: { ticketId: string } };

export async function partnerRoutes(app: FastifyInstance): Promise<void> {
  // Body parsing never throws in this scope: every body is read as a string and only parsed in
  // the handler (invalid JSON / other content types → 422 invalid_request, after the auth check).
  app.removeAllContentTypeParsers();
  app.addContentTypeParser('*', { parseAs: 'string' }, (req, body, done) => {
    done(null, isJsonContentType(req) ? parseJsonOrUndefined(body as string) : undefined);
  });

  // 401 before anything else (onRequest runs before body parsing and before routing params use).
  app.addHook('onRequest', async (req, reply) => {
    if (!isValidApiKey(req.headers['x-api-key'], app.config.partnerApiKey)) {
      return json(reply, 401, API_ERRORS.unauthorized);
    }
  });

  app.setNotFoundHandler((_req, reply) => json(reply, 404, API_ERRORS.notFound));

  app.setErrorHandler((err: { statusCode?: number }, req, reply) => {
    const status = err.statusCode ?? 500;
    if (status >= 400 && status < 500) return json(reply, 422, API_ERRORS.invalidRequest);
    req.log.error({ err }, 'partner api error');
    return json(reply, 500, API_ERRORS.internal);
  });

  app.get('/events', async (_req, reply) => {
    const events = await listEventsForSale(app.db);
    return json(reply, 200, events.map(toPartnerEvent));
  });

  app.post<EventParams>('/events/:eventId/purchases', async (req, reply) => {
    const body = validatePurchaseBody(req.body);
    if (!body) return json(reply, 422, API_ERRORS.invalidRequest);

    const result = await createPurchase(app.db, {
      eventId: req.params.eventId,
      buyerEmail: body.buyerEmail,
      cardNumber: body.cardNumber,
      userId: null,
      channel: 'api',
    });
    if (result.ok) {
      return json(reply, 202, { ticketId: result.ticket.id, code: result.ticket.code, status: result.ticket.status });
    }
    switch (result.error) {
      case 'invalid_card':
        return json(reply, 422, API_ERRORS.invalidRequest);
      case 'event_not_available':
        return json(reply, 404, API_ERRORS.eventNotAvailable);
      case 'sold_out':
        return json(reply, 409, API_ERRORS.soldOut);
    }
  });

  app.get<TicketParams>('/tickets/:ticketId', async (req, reply) => {
    const ticket = await getTicketById(app.db, req.params.ticketId);
    if (!ticket) return json(reply, 404, API_ERRORS.ticketNotFound);
    return json(reply, 200, toPartnerTicket(ticket));
  });
}
