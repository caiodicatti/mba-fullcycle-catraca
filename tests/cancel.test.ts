import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cancelEvent, MSG_ALREADY_CANCELLED, MSG_ONLY_PUBLISHED_CANCEL } from '../src/cancel/service.js';
import { createPurchase, getSeatStats, getTicketById, processDueTickets } from '../src/tickets/index.js';
import { toDatetimeLocal } from '../src/views/format.js';
import { createTestEvent, form, SEED, setupTestApp, truncateEvents, type TestApp } from './helpers.js';

let t: TestApp;
let jarA: string;
let jarB: string;
let jarP: string;
let jarN: string;
let orgAId: number;

const CARD_OK = '4000000000000001';
const CARD_NO = '4000000000000002';
const CARD_SLOW_OK = '4000000000000003';

function get(url: string, cookie?: string) {
  return t.app.inject({ method: 'GET', url, headers: cookie ? { cookie } : {} });
}

function post(url: string, cookie?: string, fields: Record<string, string> = {}) {
  const f = form(fields);
  return t.app.inject({ method: 'POST', url, payload: f.payload, headers: { ...f.headers, ...(cookie ? { cookie } : {}) } });
}

function cancel(id: string, cookie?: string) {
  return post(`/organizer/events/${id}/cancel`, cookie);
}

async function buy(eventId: string, cardNumber: string, channel: 'web' | 'api' = 'web', delayScale = 1) {
  const r = await createPurchase(t.db, { eventId, cardNumber, buyerEmail: 'x@example.com', channel }, { delayScale });
  if (!r.ok) throw new Error(`purchase failed: ${r.error}`);
  return r.ticket.id;
}

async function status(ticketId: string): Promise<string> {
  return (await getTicketById(t.db, ticketId))!.status;
}

async function eventRow(id: string) {
  const { rows } = await t.db.query<{ status: string; cancelled_at: Date | null; name: string; capacity: number }>(
    'SELECT status, cancelled_at, name, capacity FROM events WHERE id = $1',
    [id],
  );
  return rows[0];
}

/** Makes every gateway answer due and runs the worker once (simulates a late gateway response). */
async function lateGateway() {
  await t.db.query(`UPDATE tickets SET gateway_respond_at = now() - interval '1 second'`);
  return processDueTickets(t.db);
}

beforeAll(async () => {
  t = await setupTestApp();
  jarA = await t.loginAs(SEED.orgA);
  jarB = await t.loginAs(SEED.orgB);
  jarP = await t.loginAs(SEED.participant);
  jarN = await t.signup('Nova Participante', 'nova.f06@example.com');
  const { rows } = await t.db.query<{ id: number }>('SELECT id FROM users WHERE email = $1', [SEED.orgA]);
  orgAId = rows[0].id;
});

beforeEach(async () => {
  await truncateEvents(t.db);
});

afterAll(async () => {
  await t.close();
});

describe('cancelEvent service (R11)', () => {
  it('published → cancelled with cancelled_at; confirmed → refunded, pending → cancelled, declined kept', async () => {
    const ev = await createTestEvent(t.db, { capacity: 5 });
    const confirmed = await buy(ev, CARD_OK, 'web', 0);
    const declined = await buy(ev, CARD_NO, 'web', 0);
    await processDueTickets(t.db);
    const pending = await buy(ev, CARD_SLOW_OK, 'web', 1);
    expect([await status(confirmed), await status(declined), await status(pending)]).toEqual(['confirmed', 'declined', 'pending']);

    const r = await cancelEvent(t.db, ev, orgAId);
    expect(r).toEqual({ ok: true, refunded: 1, cancelled: 1 });
    const row = await eventRow(ev);
    expect(row.status).toBe('cancelled');
    expect(row.cancelled_at).toBeInstanceOf(Date);
    expect(await status(confirmed)).toBe('refunded');
    expect(await status(pending)).toBe('cancelled');
    expect(await status(declined)).toBe('declined');
    expect((await getSeatStats(t.db, ev))!.available).toBe(0);
  });

  it('a late gateway answer does not change cancelled/refunded tickets (worker only touches pending)', async () => {
    const ev = await createTestEvent(t.db, { capacity: 5 });
    const confirmed = await buy(ev, CARD_OK, 'web', 0);
    await processDueTickets(t.db);
    const slow = await buy(ev, CARD_SLOW_OK, 'web', 1); // approved, but answers in ~30 s
    await cancelEvent(t.db, ev, orgAId);

    const updated = await lateGateway();
    expect(updated).toEqual([]);
    expect(await status(slow)).toBe('cancelled');
    expect(await status(confirmed)).toBe('refunded');
  });

  it('API purchases are affected exactly like storefront ones', async () => {
    const ev = await createTestEvent(t.db, { capacity: 5 });
    const apiConfirmed = await buy(ev, CARD_OK, 'api', 0);
    await processDueTickets(t.db);
    const apiPending = await buy(ev, CARD_SLOW_OK, 'api', 1);
    await cancelEvent(t.db, ev, orgAId);
    expect(await status(apiConfirmed)).toBe('refunded');
    expect(await status(apiPending)).toBe('cancelled');
    await lateGateway();
    expect(await status(apiPending)).toBe('cancelled');
    const again = await createPurchase(t.db, { eventId: ev, cardNumber: CARD_OK, buyerEmail: 'x@example.com', channel: 'api' });
    expect(again).toEqual({ ok: false, error: 'event_not_available' });
  });

  it('draft and already cancelled events are rejected; another organizer gets not_found', async () => {
    const draft = await createTestEvent(t.db, { status: 'draft' });
    expect(await cancelEvent(t.db, draft, orgAId)).toEqual({ ok: false, error: 'not_published', message: MSG_ONLY_PUBLISHED_CANCEL });
    const cancelled = await createTestEvent(t.db, { status: 'cancelled' });
    expect(await cancelEvent(t.db, cancelled, orgAId)).toEqual({ ok: false, error: 'not_published', message: MSG_ALREADY_CANCELLED });
    const ofB = await createTestEvent(t.db, { organizerEmail: SEED.orgB });
    expect(await cancelEvent(t.db, ofB, orgAId)).toEqual({ ok: false, error: 'not_found' });
    expect((await eventRow(ofB)).status).toBe('published');
    expect((await eventRow(draft)).status).toBe('draft');
  });
});

describe('POST /organizer/events/:id/cancel (R04, R11)', () => {
  it('management page of a published event shows #cancel-form; a draft does not and cancelling it → 409', async () => {
    const ev = await createTestEvent(t.db);
    const page = await get(`/organizer/events/${ev}`, jarA);
    expect(page.body).toContain('id="cancel-form"');
    expect(page.body).toContain(`action="/organizer/events/${ev}/cancel"`);

    const draft = await createTestEvent(t.db, { status: 'draft' });
    const draftPage = await get(`/organizer/events/${draft}`, jarA);
    expect(draftPage.body).not.toContain('id="cancel-form"');
    const res = await cancel(draft, jarA);
    expect(res.statusCode).toBe(409);
    expect(res.body).toContain(`<p class="error">${MSG_ONLY_PUBLISHED_CANCEL}</p>`);
    expect((await eventRow(draft)).status).toBe('draft');
  });

  it('cancels immediately (303), cascades tickets, and "Meus ingressos" shows estornado/cancelado', async () => {
    const ev = await createTestEvent(t.db, { capacity: 5 });
    const pBuy = await post(`/events/${ev}/purchase`, jarP, { cardNumber: CARD_SLOW_OK });
    expect(pBuy.statusCode).toBe(303);
    const nBuy = await post(`/events/${ev}/purchase`, jarN, { cardNumber: CARD_OK });
    expect(nBuy.statusCode).toBe(303);
    // T6 (fast) answers; T5 (slow) still pending
    await t.db.query(`UPDATE tickets SET gateway_respond_at = now() - interval '1 second' WHERE card_last4 = '0001'`);
    await processDueTickets(t.db);

    const res = await cancel(ev, jarA);
    expect(res.statusCode).toBe(303);
    expect(res.headers.location).toBe(`/organizer/events/${ev}`);

    const { rows } = await t.db.query<{ card_last4: string; status: string }>(
      'SELECT card_last4, status FROM tickets WHERE event_id = $1 ORDER BY card_last4',
      [ev],
    );
    expect(rows).toEqual([
      { card_last4: '0001', status: 'refunded' },
      { card_last4: '0003', status: 'cancelled' },
    ]);
    expect((await get('/me/tickets', jarN)).body).toContain('estornado');
    expect((await get('/me/tickets', jarP)).body).toContain('cancelado');

    await lateGateway();
    expect((await get('/me/tickets', jarP)).body).toContain('cancelado');
    const { rows: after } = await t.db.query<{ status: string }>(
      `SELECT status FROM tickets WHERE event_id = $1 AND card_last4 = '0003'`,
      [ev],
    );
    expect(after[0].status).toBe('cancelled');
  });

  it('cancelled event leaves the storefront, its public page is 404 and purchase is 404 with no new ticket', async () => {
    const ev = await createTestEvent(t.db);
    expect((await get('/')).body).toContain(`data-event-id="${ev}"`);
    expect((await cancel(ev, jarA)).statusCode).toBe(303);
    expect((await get('/')).body).not.toContain(`data-event-id="${ev}"`);
    expect((await get(`/events/${ev}`)).statusCode).toBe(404);
    const buyRes = await post(`/events/${ev}/purchase`, jarN, { cardNumber: CARD_OK });
    expect(buyRes.statusCode).toBe(404);
    const { rows } = await t.db.query<{ n: number }>('SELECT count(*)::int AS n FROM tickets WHERE event_id = $1', [ev]);
    expect(rows[0].n).toBe(0);
  });

  it('irreversible: page shows Cancelado without edit/publish/cancel forms; edit, publish and cancel again → 409', async () => {
    const ev = await createTestEvent(t.db);
    expect((await cancel(ev, jarA)).statusCode).toBe(303);

    const page = await get(`/organizer/events/${ev}`, jarA);
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('<span class="event-status">Cancelado</span>');
    expect(page.body).toContain('Evento cancelado');
    expect(page.body).not.toContain('id="edit-form"');
    expect(page.body).not.toContain('id="publish-form"');
    expect(page.body).not.toContain('id="cancel-form"');

    const before = await eventRow(ev);
    const startsAt = toDatetimeLocal(new Date(Date.now() + 40 * 86400000));
    const edit = await post(`/organizer/events/${ev}`, jarA, { name: 'Novo nome', startsAt, venue: 'Outro', capacity: '9', price: '10,00' });
    expect(edit.statusCode).toBe(409);
    expect(edit.body).toContain('<p class="error">Evento cancelado não pode ser editado</p>');
    expect(edit.body).not.toContain('id="edit-form"');
    const after = await eventRow(ev);
    expect(after.name).toBe(before.name);
    expect(after.capacity).toBe(before.capacity);

    const pub = await post(`/organizer/events/${ev}/publish`, jarA);
    expect(pub.statusCode).toBe(409);
    expect((await eventRow(ev)).status).toBe('cancelled');

    const again = await cancel(ev, jarA);
    expect(again.statusCode).toBe(409);
    expect(again.body).toContain(`<p class="error">${MSG_ALREADY_CANCELLED}</p>`);
  });
});

describe('isolation and guards (R13)', () => {
  it('organizer B → 404 without data and A\'s event stays published', async () => {
    const ev = await createTestEvent(t.db, { name: 'Show Secreto de A' });
    const res = await cancel(ev, jarB);
    expect(res.statusCode).toBe(404);
    expect(res.body).toContain('Evento não encontrado');
    expect(res.body).not.toContain('Show Secreto de A');
    expect((await eventRow(ev)).status).toBe('published');
    expect((await get(`/organizer/events/${ev}`, jarA)).body).toContain('<span class="event-status">Publicado</span>');
  });

  it('unknown id → 404; visitor → 303 /login; participant → 403; nothing changes', async () => {
    const ev = await createTestEvent(t.db);
    expect((await cancel('evt_inexistente', jarA)).statusCode).toBe(404);
    const visitor = await cancel(ev);
    expect(visitor.statusCode).toBe(303);
    expect(visitor.headers.location).toBe('/login');
    expect((await cancel(ev, jarP)).statusCode).toBe(403);
    expect((await eventRow(ev)).status).toBe('published');
  });
});
