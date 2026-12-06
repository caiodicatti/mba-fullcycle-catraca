import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getEventById } from '../src/events/repo.js';
import { getPanel } from '../src/panel/panel.js';
import { createPurchase } from '../src/tickets/purchase.js';
import { processDueTickets } from '../src/tickets/worker.js';
import { toDatetimeLocal } from '../src/views/format.js';
import { createTestEvent, createTestParticipant, form, SEED, setupTestApp, truncateEvents, type TestApp } from './helpers.js';

let t: TestApp;
let jarA: string;
let jarB: string;
let jarP: string;
let seq = 0;

const LABELS = ['Confirmados', 'Pendentes', 'Check-ins', 'Vagas disponíveis', 'Receita', 'Estornados'];

/** Inserts a ticket directly with the given status/price (fast setup for getPanel). */
async function insertTicket(eventId: string, status: string, priceCents = 10000, checkedIn = false): Promise<string> {
  seq += 1;
  const code = `T${String(seq).padStart(7, '0')}`;
  await t.db.query(
    `INSERT INTO tickets (id, event_id, buyer_email, channel, code, status, price_cents, card_last4,
                          gateway_result, gateway_respond_at, checked_in_at)
     VALUES ($1, $2, 'x@example.com', 'api', $3, $4, $5, '0001', 'approved', now(), CASE WHEN $6 THEN now() END)`,
    [`tkt_panel${seq}`, eventId, code, status, priceCents, checkedIn],
  );
  return code;
}

/** Panel numbers read from the management page HTML (`id="panel-x">value`). */
function panelFromHtml(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/id="panel-([a-z]+)">([^<]*)</g)) out[m[1]] = m[2];
  return out;
}

async function managePage(eventId: string, cookie?: string) {
  return t.app.inject({ method: 'GET', url: `/organizer/events/${eventId}`, headers: cookie ? { cookie } : {} });
}

async function buyWeb(eventId: string, cookie: string, cardNumber: string) {
  const f = form({ cardNumber });
  const res = await t.app.inject({
    method: 'POST',
    url: `/events/${eventId}/purchase`,
    payload: f.payload,
    headers: { ...f.headers, cookie },
  });
  expect(res.statusCode).toBeLessThan(400);
  return res;
}

/** Makes the gateway answer of the matching pending tickets due and runs one worker tick. */
async function settle(where = 'true') {
  await t.db.query(
    `UPDATE tickets SET gateway_respond_at = now() - interval '1 second' WHERE status = 'pending' AND (${where})`,
  );
  await processDueTickets(t.db);
}

function availableOnStorefront(body: string, id: string): number | null {
  const block = new RegExp(`<li class="event" data-event-id="${id}">[\\s\\S]*?</li>`).exec(body)?.[0];
  const m = block && /<span class="available">(\d+)<\/span>/.exec(block);
  return m ? Number(m[1]) : null;
}

beforeAll(async () => {
  t = await setupTestApp();
  jarA = await t.loginAs(SEED.orgA);
  jarB = await t.loginAs(SEED.orgB);
  jarP = await t.loginAs(SEED.participant);
});

beforeEach(async () => {
  await truncateEvents(t.db);
});

afterAll(async () => {
  await t.close();
});

describe('getPanel (R12, R05)', () => {
  it('new event: zeros, available = capacity, revenue 0', async () => {
    const ev = await createTestEvent(t.db, { capacity: 3 });
    expect(await getPanel(t.db, ev)).toEqual({
      confirmed: 0,
      pending: 0,
      checkins: 0,
      available: 3,
      revenueCents: 0,
      refunded: 0,
    });
  });

  it('counts every status correctly; declined/cancelled count nowhere; revenue only from confirmed', async () => {
    const ev = await createTestEvent(t.db, { capacity: 10 });
    await insertTicket(ev, 'confirmed', 10000);
    await insertTicket(ev, 'confirmed', 15000, true); // checked in still counts as confirmed
    await insertTicket(ev, 'pending', 20000);
    await insertTicket(ev, 'declined', 30000);
    await insertTicket(ev, 'cancelled', 40000);
    await insertTicket(ev, 'refunded', 50000);
    await insertTicket(ev, 'refunded', 50000);
    expect(await getPanel(t.db, ev)).toEqual({
      confirmed: 2,
      pending: 1,
      checkins: 1,
      available: 7, // 10 − (2 confirmed + 1 pending)
      revenueCents: 25000,
      refunded: 2,
    });
  });

  it('revenue uses the price stored on each ticket: 100 + 100 + 150 = R$ 350,00', async () => {
    const ev = await createTestEvent(t.db, { capacity: 3 });
    await insertTicket(ev, 'confirmed', 10000);
    await insertTicket(ev, 'confirmed', 10000);
    await insertTicket(ev, 'confirmed', 15000);
    const p = await getPanel(t.db, ev);
    expect(p).toMatchObject({ confirmed: 3, available: 0, revenueCents: 35000 });
    await t.db.query(`UPDATE events SET price_cents = 99900 WHERE id = $1`, [ev]); // later price change: no effect
    expect((await getPanel(t.db, ev)).revenueCents).toBe(35000);
    const html = await managePage(ev, jarA);
    expect(panelFromHtml(html.body).revenue).toBe('R$ 350,00');
  });

  it('refunded tickets are not revenue', async () => {
    const ev = await createTestEvent(t.db, { capacity: 3 });
    await insertTicket(ev, 'confirmed', 10000);
    await insertTicket(ev, 'refunded', 10000);
    expect(await getPanel(t.db, ev)).toMatchObject({ confirmed: 1, refunded: 1, revenueCents: 10000, available: 2 });
  });

  it('cancelled event (after refund cascade): available 0, revenue 0, refunded = previous confirmed', async () => {
    const ev = await createTestEvent(t.db, { capacity: 5 });
    await insertTicket(ev, 'confirmed', 10000, true);
    await insertTicket(ev, 'confirmed', 10000);
    await t.db.query(`UPDATE events SET status = 'cancelled', cancelled_at = now() WHERE id = $1`, [ev]);
    expect((await getPanel(t.db, ev)).available).toBe(0); // 0 even with free seats when cancelled
    await t.db.query(`UPDATE tickets SET status = 'refunded' WHERE event_id = $1 AND status = 'confirmed'`, [ev]);
    expect(await getPanel(t.db, ev)).toEqual({
      confirmed: 0,
      pending: 0,
      checkins: 0,
      available: 0,
      revenueCents: 0,
      refunded: 2,
    });
  });

  it('available is never negative (capacity lowered below occupied by direct SQL)', async () => {
    const ev = await createTestEvent(t.db, { capacity: 2 });
    await insertTicket(ev, 'confirmed');
    await insertTicket(ev, 'pending');
    await t.db.query(`UPDATE events SET capacity = 1 WHERE id = $1`, [ev]);
    expect((await getPanel(t.db, ev)).available).toBe(0);
  });

  it('only counts tickets of the requested event; unknown event → zeros', async () => {
    const ev1 = await createTestEvent(t.db, { capacity: 3 });
    const ev2 = await createTestEvent(t.db, { capacity: 3 });
    await insertTicket(ev1, 'confirmed');
    await insertTicket(ev2, 'confirmed');
    await insertTicket(ev2, 'pending');
    expect(await getPanel(t.db, ev1)).toMatchObject({ confirmed: 1, pending: 0, available: 2, revenueCents: 10000 });
    expect(await getPanel(t.db, 'evt_nao_existe')).toEqual({
      confirmed: 0,
      pending: 0,
      checkins: 0,
      available: 0,
      revenueCents: 0,
      refunded: 0,
    });
  });
});

describe('panel section on the management page (PRD §2.4)', () => {
  it('renders <section id="panel"> with all labels and span ids', async () => {
    const ev = await createTestEvent(t.db, { capacity: 3, priceCents: 10000 });
    const res = await managePage(ev, jarA);
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('<section id="panel">');
    for (const label of LABELS) expect(res.body).toContain(`${label}: <span id="panel-`);
    expect(panelFromHtml(res.body)).toEqual({
      confirmed: '0',
      pending: '0',
      checkins: '0',
      available: '3',
      revenue: 'R$ 0,00',
      refunded: '0',
    });
  });

  it('isolation (R13): other organizer → 404 without panel; visitor → 303; participant → 403', async () => {
    const ev = await createTestEvent(t.db, { capacity: 3 });
    await insertTicket(ev, 'confirmed', 12345);
    const b = await managePage(ev, jarB);
    expect(b.statusCode).toBe(404);
    expect(b.body).toContain('Evento não encontrado');
    expect(b.body).not.toContain('id="panel');
    expect(b.body).not.toContain('R$ 123,45');
    expect((await managePage(ev)).statusCode).toBe(303);
    const p = await managePage(ev, jarP);
    expect(p.statusCode).toBe(403);
    expect(p.body).not.toContain('id="panel');
  });
});

describe('panel after real purchases (F07-X01, F07-X02, API channel)', () => {
  it('storefront purchases, price change, check-in and API purchase all match the panel', async () => {
    const ev = await createTestEvent(t.db, { capacity: 4, priceCents: 10000 });
    const n1 = await createTestParticipant(t.db, 'n1@example.com');
    const n2 = await createTestParticipant(t.db, 'n2@example.com');
    const n3 = await createTestParticipant(t.db, 'n3@example.com');

    // N1 approved fast, N2 approved slow (stays pending), N3 declined fast.
    await buyWeb(ev, n1.cookie, '4000000000000001');
    await buyWeb(ev, n2.cookie, '4000000000000003');
    await buyWeb(ev, n3.cookie, '4000000000000002');
    await settle(`card_last4 <> '0003'`);

    let page = await managePage(ev, jarA);
    expect(panelFromHtml(page.body)).toEqual({
      confirmed: '1',
      pending: '1',
      checkins: '0',
      available: '2',
      revenue: 'R$ 100,00',
      refunded: '0',
    });
    const home = await t.app.inject({ method: 'GET', url: '/' });
    expect(availableOnStorefront(home.body, ev)).toBe(2);

    // Price change through F02's edit form: only later purchases pay 150,00 (R03).
    const event = (await getEventById(t.db, ev))!;
    const f = form({ name: event.name, startsAt: toDatetimeLocal(event.startsAt), venue: event.venue, capacity: '4', price: '150,00' });
    const edit = await t.app.inject({
      method: 'POST',
      url: `/organizer/events/${ev}`,
      payload: f.payload,
      headers: { ...f.headers, cookie: jarA },
    });
    expect(edit.statusCode).toBe(303);
    await buyWeb(ev, n3.cookie, '4000000000000001');
    await settle(`card_last4 <> '0003'`);
    page = await managePage(ev, jarA);
    expect(panelFromHtml(page.body)).toMatchObject({ confirmed: '2', pending: '1', revenue: 'R$ 250,00', available: '1' });

    // Slow pending confirmed → 100 + 100 + 150.
    await settle();
    page = await managePage(ev, jarA);
    expect(panelFromHtml(page.body)).toMatchObject({ confirmed: '3', pending: '0', available: '1', revenue: 'R$ 350,00' });

    // Check-in: Check-ins 1, Confirmados unchanged.
    await t.db.query(
      `UPDATE tickets SET checked_in_at = now() WHERE id = (SELECT id FROM tickets WHERE event_id = $1 AND status = 'confirmed' LIMIT 1)`,
      [ev],
    );
    page = await managePage(ev, jarA);
    expect(panelFromHtml(page.body)).toMatchObject({ confirmed: '3', checkins: '1' });

    // Partner API purchase counts like a storefront one.
    const api = await createPurchase(
      t.db,
      { eventId: ev, cardNumber: '4000000000000001', buyerEmail: 'parceiro@example.com', channel: 'api' },
      { delayScale: 0 },
    );
    expect(api.ok).toBe(true);
    page = await managePage(ev, jarA);
    expect(panelFromHtml(page.body)).toMatchObject({ confirmed: '3', pending: '1', available: '0' });
    await settle();
    page = await managePage(ev, jarA);
    expect(panelFromHtml(page.body)).toEqual({
      confirmed: '4',
      pending: '0',
      checkins: '1',
      available: '0',
      revenue: 'R$ 500,00',
      refunded: '0',
    });
  });
});
