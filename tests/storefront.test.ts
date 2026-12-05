import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { processDueTickets } from '../src/tickets/worker.js';
import { createTestEvent, form, SEED, setupTestApp, truncateEvents, type TestApp } from './helpers.js';

let t: TestApp;
let jarA: string;
let jarP: string;
let jarN: string;

async function get(url: string, cookie?: string) {
  return t.app.inject({ method: 'GET', url, headers: cookie ? { cookie } : {} });
}

async function purchase(eventId: string, cookie: string | undefined, cardNumber = '4000000000000001') {
  const f = form({ cardNumber });
  return t.app.inject({
    method: 'POST',
    url: `/events/${eventId}/purchase`,
    payload: f.payload,
    headers: { ...f.headers, ...(cookie ? { cookie } : {}) },
  });
}

/** The `<li class="event" data-event-id="id">` block of a page (or null). */
function eventBlock(body: string, id: string): string | null {
  const m = new RegExp(`<li class="event" data-event-id="${id}">[\\s\\S]*?</li>`).exec(body);
  return m ? m[0] : null;
}

function available(body: string, id: string): number | null {
  const block = eventBlock(body, id);
  const m = block && /<span class="available">(\d+)<\/span>/.exec(block);
  return m ? Number(m[1]) : null;
}

/** Rows of "Meus ingressos": [{ id, event, status, code }]. */
function ticketRows(body: string) {
  const re =
    /<tr class="ticket" data-ticket-id="([^"]+)">\s*<td class="event">([^<]*)<\/td>[\s\S]*?<td class="status">([^<]*)<\/td>\s*<td class="code">([^<]*)<\/td>/g;
  return [...body.matchAll(re)].map((m) => ({ id: m[1], event: m[2], status: m[3], code: m[4] }));
}

async function makeDueAndProcess() {
  await t.db.query(`UPDATE tickets SET gateway_respond_at = now() - interval '1 second' WHERE status = 'pending'`);
  await processDueTickets(t.db);
}

beforeAll(async () => {
  t = await setupTestApp();
  jarA = await t.loginAs(SEED.orgA);
  jarP = await t.loginAs(SEED.participant);
  jarN = await t.signup('Nova Participante', 'nova@example.com');
});

beforeEach(async () => {
  await truncateEvents(t.db);
});

afterAll(async () => {
  await t.close();
});

describe('storefront GET / (R02, R05, F03-X02)', () => {
  it('draft is not listed; after publishing via F02 it shows with seats = capacity', async () => {
    const FUT = new Date(Date.now() + 30 * 86400000);
    const pad = (n: number) => String(n).padStart(2, '0');
    const startsAt = `${FUT.getUTCFullYear()}-${pad(FUT.getUTCMonth() + 1)}-${pad(FUT.getUTCDate())}T20:00`;
    const f = form({ name: 'Jazz no Porão', startsAt, venue: 'Porão', capacity: '2', price: '100,00' });
    const created = await t.app.inject({
      method: 'POST',
      url: '/organizer/events',
      payload: f.payload,
      headers: { ...f.headers, cookie: jarA },
    });
    expect(created.statusCode).toBe(303);
    const id = String(created.headers.location).split('/').pop()!;

    const before = await get('/');
    expect(before.statusCode).toBe(200);
    expect(before.body).not.toContain(id);
    expect(before.body).not.toContain('Jazz no Porão');
    expect((await get(`/events/${id}`)).statusCode).toBe(404);

    const pub = await t.app.inject({ method: 'POST', url: `/organizer/events/${id}/publish`, headers: { cookie: jarA } });
    expect(pub.statusCode).toBe(303);
    const after = await get('/');
    expect(after.body).toContain(`<li class="event" data-event-id="${id}">`);
    expect(after.body).toContain('Jazz no Porão');
    expect(available(after.body, id)).toBe(2);
    expect(eventBlock(after.body, id)).toContain('R$ 100,00');
  });

  it('cancelled events are not listed and their page is 404', async () => {
    const id = await createTestEvent(t.db, { status: 'cancelled', name: 'Cancelado X' });
    const home = await get('/');
    expect(home.body).not.toContain(id);
    expect(home.body).not.toContain('Cancelado X');
    const page = await get(`/events/${id}`);
    expect(page.statusCode).toBe(404);
    expect(page.body).toContain('Evento não encontrado');
    expect(page.body).not.toContain('Cancelado X');
  });

  it('visitor sees a login link, participant the purchase form (field cardNumber), organizer neither', async () => {
    const id = await createTestEvent(t.db);
    const visitor = eventBlock((await get('/')).body, id)!;
    expect(visitor).toContain('href="/login"');
    expect(visitor).not.toContain('name="cardNumber"');
    const participant = eventBlock((await get('/', jarP)).body, id)!;
    expect(participant).toContain(`action="/events/${id}/purchase"`);
    expect(participant).toContain('name="cardNumber"');
    const organizer = eventBlock((await get('/', jarA)).body, id)!;
    expect(organizer).not.toContain('name="cardNumber"');
  });

  it('event page GET /events/:id uses the same markup', async () => {
    const id = await createTestEvent(t.db, { capacity: 4, name: 'Workshop <b>' });
    const page = await get(`/events/${id}`, jarP);
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('Workshop &lt;b&gt;');
    expect(page.body).not.toContain('Workshop <b>');
    expect(available(page.body, id)).toBe(4);
    expect(page.body).toContain('name="cardNumber"');
    expect((await get('/events/evt_unknown')).statusCode).toBe(404);
  });
});

describe('purchase on the storefront (R06, R08, R09, F03-X01)', () => {
  it('new participant buys: 303 /me/tickets, ticket pendente with an 8-char code, then confirmado (same code)', async () => {
    const id = await createTestEvent(t.db, { capacity: 2, name: 'E1' });
    const started = Date.now();
    const res = await purchase(id, jarN);
    expect(Date.now() - started).toBeLessThan(1000);
    expect(res.statusCode).toBe(303);
    expect(res.headers.location).toBe('/me/tickets');

    const mine = await get('/me/tickets', jarN);
    expect(mine.statusCode).toBe(200);
    expect(mine.body).toContain('<h1>Meus ingressos</h1>');
    const rows = ticketRows(mine.body);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ event: 'E1', status: 'pendente' });
    expect(rows[0].code).toMatch(/^[A-Z0-9]{8}$/);

    await makeDueAndProcess();
    const later = ticketRows((await get('/me/tickets', jarN)).body);
    expect(later[0]).toMatchObject({ id: rows[0].id, status: 'confirmado', code: rows[0].code });

    const { rows: db } = await t.db.query('SELECT channel, buyer_email, price_cents FROM tickets WHERE id = $1', [rows[0].id]);
    expect(db[0]).toEqual({ channel: 'web', buyer_email: 'nova@example.com', price_cents: 10000 });
  });

  it('status labels: recusado (declined card), cancelado and estornado', async () => {
    const id = await createTestEvent(t.db, { capacity: 5 });
    for (const card of ['4000000000000002', '4000000000000001', '4000000000000001']) {
      expect((await purchase(id, jarN, card)).statusCode).toBe(303);
    }
    await makeDueAndProcess();
    const rows = ticketRows((await get('/me/tickets', jarN)).body);
    expect(rows.map((r) => r.status).sort()).toEqual(['confirmado', 'confirmado', 'recusado']);
    const confirmed = rows.filter((r) => r.status === 'confirmado');
    await t.db.query(`UPDATE tickets SET status = 'refunded' WHERE id = $1`, [confirmed[0].id]);
    await t.db.query(`UPDATE tickets SET status = 'cancelled' WHERE id = $1`, [confirmed[1].id]);
    const after = ticketRows((await get('/me/tickets', jarN)).body).map((r) => r.status).sort();
    expect(after).toEqual(['cancelado', 'estornado', 'recusado']);
  });

  it('visitor: purchase and /me/tickets → 303 /login; organizer → 403', async () => {
    const id = await createTestEvent(t.db);
    const res = await purchase(id, undefined);
    expect(res.statusCode).toBe(303);
    expect(res.headers.location).toBe('/login');
    const mine = await get('/me/tickets');
    expect(mine.statusCode).toBe(303);
    expect(mine.headers.location).toBe('/login');
    expect((await purchase(id, jarA)).statusCode).toBe(403);
    expect((await get('/me/tickets', jarA)).statusCode).toBe(403);
    const { rows } = await t.db.query('SELECT 1 FROM tickets');
    expect(rows).toHaveLength(0);
  });

  it('"Meus ingressos" only shows the participant\'s own tickets', async () => {
    const id = await createTestEvent(t.db);
    await purchase(id, jarN);
    const code = ticketRows((await get('/me/tickets', jarN)).body)[0].code;
    const other = await get('/me/tickets', jarP);
    expect(ticketRows(other.body)).toHaveLength(0);
    expect(other.body).not.toContain(code);
  });

  it('invalid card → 422 "Número do cartão inválido" and no ticket created', async () => {
    const id = await createTestEvent(t.db);
    for (const card of ['123', '400000000000000A', '', '40000000000000011']) {
      const res = await purchase(id, jarN, card);
      expect(res.statusCode).toBe(422);
      expect(res.body).toContain('<p class="error">Número do cartão inválido</p>');
    }
    expect(ticketRows((await get('/me/tickets', jarN)).body)).toHaveLength(0);
  });

  it('draft, cancelled or unknown event → 404', async () => {
    for (const id of [
      await createTestEvent(t.db, { status: 'draft' }),
      await createTestEvent(t.db, { status: 'cancelled' }),
      'evt_unknown',
    ]) {
      const res = await purchase(id, jarN);
      expect(res.statusCode).toBe(404);
      expect(res.body).toContain('Evento não encontrado');
    }
    const { rows } = await t.db.query('SELECT 1 FROM tickets');
    expect(rows).toHaveLength(0);
  });
});

describe('seats and sold out (R05, R07, F03-AC03/AC04)', () => {
  it('pending purchase holds the seat; "Ingressos esgotados" replaces the form; the attempt → 409; decline frees it', async () => {
    const id = await createTestEvent(t.db, { capacity: 1 });
    expect((await purchase(id, jarP, '4000000000000004')).statusCode).toBe(303);

    for (const cookie of [undefined, jarP, jarN]) {
      const block = eventBlock((await get('/', cookie)).body, id)!;
      expect(block).toContain('<span class="available">0</span>');
      expect(block).toContain('Ingressos esgotados');
      expect(block).not.toContain('name="cardNumber"');
    }
    const page = await get(`/events/${id}`, jarN);
    expect(page.body).toContain('Ingressos esgotados');
    expect(page.body).not.toContain('name="cardNumber"');

    const attempt = await purchase(id, jarN);
    expect(attempt.statusCode).toBe(409);
    expect(attempt.body).toContain('Ingressos esgotados');
    expect(ticketRows((await get('/me/tickets', jarN)).body)).toHaveLength(0);

    await makeDueAndProcess();
    expect(ticketRows((await get('/me/tickets', jarP)).body)[0].status).toBe('recusado');
    const home = await get('/', jarN);
    expect(available(home.body, id)).toBe(1);
    expect(eventBlock(home.body, id)).toContain('name="cardNumber"');
    expect((await purchase(id, jarN)).statusCode).toBe(303);
  });
});
