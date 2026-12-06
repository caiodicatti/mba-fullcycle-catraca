/**
 * F04 — Partner API (fixed contract from the brief): auth (401), validation order
 * (401 → 422 → 404 → 409), exact response fields, listing (R02/R05), ticket lookup from any
 * channel, and R07 under 30 simultaneous API purchases.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { isValidApiKey, validatePurchaseBody } from '../src/partner/routes.js';
import { processDueTickets } from '../src/tickets/worker.js';
import { createTestEvent, createTestParticipant, form, setupTestApp, truncateEvents, type TestApp } from './helpers.js';

const KEY = 'catraca-partner-key';
const AUTH = { 'x-api-key': KEY };
const JSON_CT = { 'content-type': 'application/json' };
const VALID = { buyerEmail: 'ana@example.com', cardNumber: '4000000000000001' };

let t: TestApp;

beforeAll(async () => {
  t = await setupTestApp({ seed: true });
});

afterAll(async () => {
  await t.close();
});

beforeEach(async () => {
  await truncateEvents(t.db);
});

function buy(eventId: string, body: unknown, headers: Record<string, string> = AUTH) {
  return t.app.inject({
    method: 'POST',
    url: `/api/partner/events/${eventId}/purchases`,
    headers: { ...JSON_CT, ...headers },
    payload: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

const get = (url: string, headers: Record<string, string> = AUTH) => t.app.inject({ method: 'GET', url, headers });

function expectJson(res: { statusCode: number; headers: Record<string, unknown>; json(): unknown }, status: number, body?: unknown) {
  expect(res.statusCode).toBe(status);
  expect(String(res.headers['content-type'])).toBe('application/json; charset=utf-8');
  if (body !== undefined) expect(res.json()).toEqual(body);
}

describe('unit helpers', () => {
  it('validatePurchaseBody accepts valid bodies and rejects invalid ones', () => {
    expect(validatePurchaseBody(VALID)).toEqual(VALID);
    expect(validatePurchaseBody({ ...VALID, extra: 1 })).toEqual(VALID);
    for (const bad of [
      undefined,
      null,
      'x',
      [],
      {},
      { cardNumber: VALID.cardNumber },
      { buyerEmail: VALID.buyerEmail },
      { ...VALID, buyerEmail: 'nao-email' },
      { ...VALID, buyerEmail: 'a@b' },
      { ...VALID, buyerEmail: 123 },
      { ...VALID, cardNumber: '123' },
      { ...VALID, cardNumber: '40000000000000011' },
      { ...VALID, cardNumber: '400000000000000a' },
      { ...VALID, cardNumber: 4000000000000001 },
      { ...VALID, cardNumber: '4000 0000 0000 0001' },
    ]) {
      expect(validatePurchaseBody(bad)).toBeNull();
    }
  });

  it('isValidApiKey compares exactly', () => {
    expect(isValidApiKey(KEY, KEY)).toBe(true);
    expect(isValidApiKey('errada', KEY)).toBe(false);
    expect(isValidApiKey(`${KEY}x`, KEY)).toBe(false);
    expect(isValidApiKey('', KEY)).toBe(false);
    expect(isValidApiKey(undefined, KEY)).toBe(false);
    expect(isValidApiKey(['a'], KEY)).toBe(false);
  });
});

describe('401 unauthorized on the three routes (before anything else)', () => {
  const badHeaders: Array<[string, Record<string, string>]> = [
    ['without X-Api-Key', {}],
    ['with a wrong X-Api-Key', { 'x-api-key': 'errada' }],
    ['with an empty X-Api-Key', { 'x-api-key': '' }],
  ];
  for (const [label, headers] of badHeaders) {
    it(`${label}`, async () => {
      const eventId = await createTestEvent(t.db);
      const unauthorized = { error: 'unauthorized' };
      expectJson(await get('/api/partner/events', headers), 401, unauthorized);
      expectJson(await buy(eventId, VALID, headers), 401, unauthorized);
      expectJson(await buy(eventId, '{', headers), 401, unauthorized);
      expectJson(await buy('evt_naoexiste', { cardNumber: '1' }, headers), 401, unauthorized);
      expectJson(await get('/api/partner/tickets/tkt_naoexiste', headers), 401, unauthorized);
      expectJson(await get('/api/partner/rota-inexistente', headers), 401, unauthorized);
    });
  }

  it('does not create a ticket without a valid key', async () => {
    const eventId = await createTestEvent(t.db, { capacity: 2 });
    await buy(eventId, VALID, { 'x-api-key': 'errada' });
    const { rows } = await t.db.query('SELECT 1 FROM tickets WHERE event_id = $1', [eventId]);
    expect(rows).toHaveLength(0);
  });
});

describe('GET /api/partner/events', () => {
  it('lists only published events with exactly the contract fields (R02, R05)', async () => {
    const draft = await createTestEvent(t.db, { status: 'draft', capacity: 2 });
    const cancelled = await createTestEvent(t.db, { status: 'cancelled', capacity: 2 });
    const pub = await createTestEvent(t.db, { capacity: 2, priceCents: 10000, name: 'Jazz no Porão' });

    const res = await get('/api/partner/events');
    expectJson(res, 200);
    const list = res.json() as Array<Record<string, unknown>>;
    const ids = list.map((e) => e.id);
    expect(ids).toContain(pub);
    expect(ids).not.toContain(draft);
    expect(ids).not.toContain(cancelled);

    const e = list.find((x) => x.id === pub)!;
    expect(Object.keys(e).sort()).toEqual(['availableSeats', 'id', 'name', 'priceCents', 'startsAt']);
    expect(e).toMatchObject({ id: pub, name: 'Jazz no Porão', priceCents: 10000, availableSeats: 2 });
    expect(typeof e.id).toBe('string');
    expect(e.startsAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-03:00$/);
  });

  it('startsAt is the -03:00 wall time of the stored instant', async () => {
    const id = await createTestEvent(t.db);
    await t.db.query(`UPDATE events SET starts_at = '2027-12-05T21:00:00-03:00' WHERE id = $1`, [id]);
    const list = (await get('/api/partner/events')).json() as Array<{ id: string; startsAt: string }>;
    const found = list.find((x) => x.id === id)!;
    expect(found.startsAt).toBe('2027-12-05T21:00:00-03:00');
  });

  it('is ordered by startsAt', async () => {
    const later = await createTestEvent(t.db);
    const sooner = await createTestEvent(t.db);
    await t.db.query(`UPDATE events SET starts_at = now() + interval '60 days' WHERE id = $1`, [later]);
    await t.db.query(`UPDATE events SET starts_at = now() + interval '10 days' WHERE id = $1`, [sooner]);
    const ids = ((await get('/api/partner/events')).json() as Array<{ id: string }>).map((x) => x.id);
    expect(ids).toEqual([sooner, later]);
  });

  it('availableSeats follows R05 (pending + confirmed occupy; declined frees the seat)', async () => {
    const id = await createTestEvent(t.db, { capacity: 3 });
    const seats = async () =>
      ((await get('/api/partner/events')).json() as Array<{ id: string; availableSeats: number }>).find((x) => x.id === id)!
        .availableSeats;
    expect(await seats()).toBe(3);
    expectJson(await buy(id, VALID), 202);
    expect(await seats()).toBe(2);
    expectJson(await buy(id, { ...VALID, cardNumber: '4000000000000002' }), 202);
    expect(await seats()).toBe(1);
    await t.db.query(`UPDATE tickets SET gateway_respond_at = now() - interval '1 second' WHERE event_id = $1`, [id]);
    await processDueTickets(t.db);
    expect(await seats()).toBe(2); // the declined one was released, the confirmed one still occupies
  });

  it('returns an empty array when nothing is on sale', async () => {
    expectJson(await get('/api/partner/events'), 200, []);
  });
});

describe('POST /api/partner/events/:eventId/purchases', () => {
  it('202 with exactly { ticketId, code, status:"pending" }, channel api, not linked to a user', async () => {
    const id = await createTestEvent(t.db, { capacity: 2 });
    const res = await buy(id, { buyerEmail: 't2@example.com', cardNumber: '4000000000000004' });
    expectJson(res, 202);
    const body = res.json() as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(['code', 'status', 'ticketId']);
    expect(typeof body.ticketId).toBe('string');
    expect(body.code).toMatch(/^[A-Z0-9]{8}$/);
    expect(body.status).toBe('pending');
    const { rows } = await t.db.query(
      'SELECT channel, user_id, buyer_email, status, price_cents FROM tickets WHERE id = $1',
      [body.ticketId],
    );
    expect(rows[0]).toEqual({ channel: 'api', user_id: null, buyer_email: 't2@example.com', status: 'pending', price_cents: 10000 });
  });

  describe('422 invalid_request', () => {
    const invalid = { error: 'invalid_request' };
    const cases: Array<[string, unknown]> = [
      ['cardNumber "123"', { ...VALID, cardNumber: '123' }],
      ['cardNumber with 17 digits', { ...VALID, cardNumber: '40000000000000011' }],
      ['cardNumber with letters', { ...VALID, cardNumber: '400000000000000X' }],
      ['cardNumber as number', { ...VALID, cardNumber: 4000000000000001 }],
      ['missing cardNumber', { buyerEmail: VALID.buyerEmail }],
      ['missing buyerEmail', { cardNumber: VALID.cardNumber }],
      ['malformed buyerEmail', { ...VALID, buyerEmail: 'nao-email' }],
      ['empty object', {}],
      ['invalid JSON "{"', '{'],
      ['JSON array', '[]'],
      ['JSON null', 'null'],
      ['JSON string', '"x"'],
      ['empty body', ''],
    ];
    for (const [label, body] of cases) {
      it(`${label} → 422`, async () => {
        const id = await createTestEvent(t.db);
        expectJson(await buy(id, body), 422, invalid);
      });
    }

    it('non-JSON content type → 422', async () => {
      const id = await createTestEvent(t.db);
      const f = form(VALID);
      const res = await t.app.inject({
        method: 'POST',
        url: `/api/partner/events/${id}/purchases`,
        headers: { ...AUTH, ...f.headers },
        payload: f.payload,
      });
      expectJson(res, 422, invalid);
    });

    it('no content type and no body → 422', async () => {
      const id = await createTestEvent(t.db);
      const res = await t.app.inject({ method: 'POST', url: `/api/partner/events/${id}/purchases`, headers: AUTH });
      expectJson(res, 422, invalid);
    });

    it('422 wins over 404 (invalid body on a non-existent / draft event)', async () => {
      const draft = await createTestEvent(t.db, { status: 'draft' });
      expectJson(await buy('evt_naoexiste', { ...VALID, cardNumber: '123' }), 422, invalid);
      expectJson(await buy('evt_naoexiste', '{'), 422, invalid);
      expectJson(await buy(draft, { buyerEmail: 'x' }), 422, invalid);
    });

    it('422 wins over 409 (invalid body on a sold-out event)', async () => {
      const id = await createTestEvent(t.db, { capacity: 1 });
      expectJson(await buy(id, VALID), 202);
      expectJson(await buy(id, { ...VALID, cardNumber: '1' }), 422, invalid);
    });
  });

  describe('404 event_not_available (valid body)', () => {
    const notAvailable = { error: 'event_not_available' };
    it('non-existent event', async () => {
      expectJson(await buy('evt_naoexiste', VALID), 404, notAvailable);
    });
    it('draft event', async () => {
      const id = await createTestEvent(t.db, { status: 'draft' });
      expectJson(await buy(id, VALID), 404, notAvailable);
    });
    it('cancelled event (404 wins over 409 even when it was full)', async () => {
      const id = await createTestEvent(t.db, { capacity: 1 });
      expectJson(await buy(id, VALID), 202);
      await t.db.query(`UPDATE events SET status = 'cancelled', cancelled_at = now() WHERE id = $1`, [id]);
      expectJson(await buy(id, VALID), 404, notAvailable);
    });
  });

  it('409 sold_out when there is no seat left; no extra ticket is created', async () => {
    const id = await createTestEvent(t.db, { capacity: 1 });
    expectJson(await buy(id, VALID), 202);
    expectJson(await buy(id, VALID), 409, { error: 'sold_out' });
    const { rows } = await t.db.query('SELECT count(*)::int AS n FROM tickets WHERE event_id = $1', [id]);
    expect(rows[0].n).toBe(1);
  });
});

describe('GET /api/partner/tickets/:ticketId', () => {
  it('200 with exactly { ticketId, code, eventId, status, checkedIn } for an API ticket', async () => {
    const id = await createTestEvent(t.db);
    const created = (await buy(id, VALID)).json() as { ticketId: string; code: string };
    const res = await get(`/api/partner/tickets/${created.ticketId}`);
    expectJson(res, 200, { ticketId: created.ticketId, code: created.code, eventId: id, status: 'pending', checkedIn: false });
  });

  it('follows the gateway (pending → confirmed / declined) and reports checkedIn as boolean', async () => {
    const id = await createTestEvent(t.db, { capacity: 3 });
    const ok = (await buy(id, VALID)).json() as { ticketId: string };
    const ko = (await buy(id, { ...VALID, cardNumber: '4000000000000002' })).json() as { ticketId: string };
    await t.db.query(`UPDATE tickets SET gateway_respond_at = now() - interval '1 second' WHERE event_id = $1`, [id]);
    await processDueTickets(t.db);
    expect((await get(`/api/partner/tickets/${ok.ticketId}`)).json()).toMatchObject({ status: 'confirmed', checkedIn: false });
    expect((await get(`/api/partner/tickets/${ko.ticketId}`)).json()).toMatchObject({ status: 'declined', checkedIn: false });

    await t.db.query('UPDATE tickets SET checked_in_at = now() WHERE id = $1', [ok.ticketId]);
    const checked = (await get(`/api/partner/tickets/${ok.ticketId}`)).json() as Record<string, unknown>;
    expect(checked).toMatchObject({ status: 'confirmed', checkedIn: true });
  });

  it('returns tickets bought on the storefront (any channel), sharing the same seats', async () => {
    const id = await createTestEvent(t.db, { capacity: 1 });
    const { cookie } = await createTestParticipant(t.db, `p-${id}@example.com`);
    const f = form({ cardNumber: '4000000000000001' });
    const web = await t.app.inject({ method: 'POST', url: `/events/${id}/purchase`, payload: f.payload, headers: { ...f.headers, cookie } });
    expect(web.statusCode).toBe(303);
    const { rows } = await t.db.query<{ id: string; code: string }>('SELECT id, code FROM tickets WHERE event_id = $1', [id]);
    expect(rows).toHaveLength(1);

    expectJson(await get(`/api/partner/tickets/${rows[0].id}`), 200, {
      ticketId: rows[0].id,
      code: rows[0].code,
      eventId: id,
      status: 'pending',
      checkedIn: false,
    });
    const listed = ((await get('/api/partner/events')).json() as Array<{ id: string; availableSeats: number }>).find((x) => x.id === id);
    expect(listed?.availableSeats).toBe(0);
    expectJson(await buy(id, VALID), 409, { error: 'sold_out' });
  });

  it('event sold out via the API shows "Ingressos esgotados" on the storefront', async () => {
    const id = await createTestEvent(t.db, { capacity: 1, name: 'Esgota pela API' });
    expectJson(await buy(id, VALID), 202);
    const page = await t.app.inject({ method: 'GET', url: `/events/${id}` });
    expect(page.body).toContain('Ingressos esgotados');
  });

  it('404 ticket_not_found for an unknown id', async () => {
    expectJson(await get('/api/partner/tickets/tkt_naoexiste'), 404, { error: 'ticket_not_found' });
  });
});

describe('R07: 30 simultaneous API purchases on fresh events of capacity 5', () => {
  const ROUNDS = 5;
  for (let round = 1; round <= ROUNDS; round++) {
    it(`round ${round}/${ROUNDS}: exactly 5×202 and 25×409`, async () => {
      const id = await createTestEvent(t.db, { capacity: 5, priceCents: 1000 });
      const responses = await Promise.all(
        Array.from({ length: 30 }, (_, i) => buy(id, { buyerEmail: `carga${i}@example.com`, cardNumber: '4000000000000001' })),
      );
      const codes = responses.map((r) => r.statusCode);
      expect(codes.filter((c) => c === 202)).toHaveLength(5);
      expect(codes.filter((c) => c === 409)).toHaveLength(25);
      for (const r of responses.filter((x) => x.statusCode === 409)) expect(r.json()).toEqual({ error: 'sold_out' });
      const { rows } = await t.db.query(
        `SELECT count(*)::int AS n FROM tickets WHERE event_id = $1 AND status IN ('pending', 'confirmed')`,
        [id],
      );
      expect(rows[0].n).toBe(5);
      const listed = ((await get('/api/partner/events')).json() as Array<{ id: string; availableSeats: number }>).find((x) => x.id === id);
      expect(listed?.availableSeats).toBe(0);
    });
  }
});
