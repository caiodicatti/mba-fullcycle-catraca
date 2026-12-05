import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { assertCapacityAllowed, MSG_CAPACITY_BELOW_OCCUPIED } from '../src/events/capacity.js';
import { withTx } from '../src/db.js';
import {
  availableSeatsMap,
  createPurchase,
  findTicketByCode,
  getEventForSale,
  getSeatStats,
  getTicketById,
  listEventsForSale,
  listTicketsByUser,
  processDueTickets,
  startGatewayWorker,
  type PurchaseInput,
} from '../src/tickets/index.js';
import { toDatetimeLocal } from '../src/views/format.js';
import { createTestEvent, createTestParticipant, form, SEED, setupTestApp, truncateEvents, type TestApp } from './helpers.js';

let t: TestApp;

const CARD_OK = '4000000000000001';
const CARD_NO = '4000000000000002';
const CARD_SLOW_OK = '4000000000000003';
const CARD_SLOW_NO = '4000000000000004';

function buy(eventId: string, over: Partial<PurchaseInput> = {}, delayScale = 0) {
  return createPurchase(
    t.db,
    { eventId, cardNumber: CARD_OK, buyerEmail: 'ana@example.com', channel: 'api', ...over },
    { delayScale },
  );
}

async function status(id: string): Promise<string> {
  return (await getTicketById(t.db, id))!.status;
}

/** Makes every pending ticket's gateway answer due now. */
async function makeDue(): Promise<void> {
  await t.db.query(`UPDATE tickets SET gateway_respond_at = now() - interval '1 second' WHERE status = 'pending'`);
}

beforeAll(async () => {
  t = await setupTestApp();
});

beforeEach(async () => {
  await truncateEvents(t.db);
});

afterAll(async () => {
  await t.close();
});

describe('createPurchase (R06, R07, R09)', () => {
  it('creates a pending ticket with an 8-char code, card last4, channel and the gateway answer stored', async () => {
    const ev = await createTestEvent(t.db, { capacity: 2 });
    const before = Date.now();
    const r = await buy(ev, { channel: 'web' }, 1);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.ticket).toMatchObject({
      eventId: ev,
      status: 'pending',
      channel: 'web',
      buyerEmail: 'ana@example.com',
      cardLast4: '0001',
      gatewayResult: 'approved',
      checkedInAt: null,
      userId: null,
    });
    expect(r.ticket.id).toMatch(/^tkt_[0-9a-z]{10}$/);
    expect(r.ticket.code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    const delay = r.ticket.gatewayRespondAt.getTime() - before;
    expect(delay).toBeGreaterThanOrEqual(1900);
    expect(delay).toBeLessThanOrEqual(4500 + 1000);
  });

  it('gateway answer per card ending is stored at purchase (slow cards 30–40 s at scale 1)', async () => {
    const ev = await createTestEvent(t.db, { capacity: 10 });
    const cases: Array<[string, string, number, number]> = [
      [CARD_NO, 'declined', 2000, 4500],
      [CARD_SLOW_OK, 'approved', 30000, 40000],
      [CARD_SLOW_NO, 'declined', 30000, 40000],
      ['4000000000000009', 'declined', 2000, 4500],
    ];
    for (const [card, result, min, max] of cases) {
      const r = await buy(ev, { cardNumber: card }, 1);
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      expect(r.ticket.gatewayResult).toBe(result);
      const delay = r.ticket.gatewayRespondAt.getTime() - r.ticket.createdAt.getTime();
      expect(delay).toBeGreaterThanOrEqual(min - 100);
      expect(delay).toBeLessThanOrEqual(max + 1000);
    }
  });

  it('invalid card → invalid_card and nothing is created (even for an unknown event)', async () => {
    const ev = await createTestEvent(t.db);
    for (const cardNumber of ['123', '400000000000000A', '40000000000000011', '']) {
      expect(await buy(ev, { cardNumber })).toEqual({ ok: false, error: 'invalid_card' });
    }
    expect(await buy('evt_nope', { cardNumber: '1' })).toEqual({ ok: false, error: 'invalid_card' });
    const { rows } = await t.db.query('SELECT 1 FROM tickets');
    expect(rows).toHaveLength(0);
  });

  it('unknown, draft and cancelled events → event_not_available', async () => {
    expect(await buy('evt_doesnotexist')).toEqual({ ok: false, error: 'event_not_available' });
    expect(await buy(await createTestEvent(t.db, { status: 'draft' }))).toEqual({ ok: false, error: 'event_not_available' });
    expect(await buy(await createTestEvent(t.db, { status: 'cancelled' }))).toEqual({
      ok: false,
      error: 'event_not_available',
    });
  });

  it('sold out after capacity pending+confirmed tickets → sold_out; a decline frees the seat (R05, R08)', async () => {
    const ev = await createTestEvent(t.db, { capacity: 2 });
    const a = await buy(ev, { cardNumber: CARD_OK });
    const b = await buy(ev, { cardNumber: CARD_SLOW_NO });
    expect(a.ok && b.ok).toBe(true);
    expect(await buy(ev)).toEqual({ ok: false, error: 'sold_out' });
    expect(await getSeatStats(t.db, ev)).toEqual({ capacity: 2, occupied: 2, available: 0 });

    await makeDue();
    await processDueTickets(t.db);
    if (a.ok && b.ok) {
      expect(await status(a.ticket.id)).toBe('confirmed');
      expect(await status(b.ticket.id)).toBe('declined');
    }
    expect(await getSeatStats(t.db, ev)).toEqual({ capacity: 2, occupied: 1, available: 1 });
    expect((await buy(ev)).ok).toBe(true);
    expect(await buy(ev)).toEqual({ ok: false, error: 'sold_out' });
  });

  it('stores the price in force at purchase time; later price changes do not touch it (R03, R12)', async () => {
    const ev = await createTestEvent(t.db, { capacity: 5, priceCents: 10000 });
    const first = await buy(ev);
    await t.db.query('UPDATE events SET price_cents = 15000 WHERE id = $1', [ev]);
    const second = await buy(ev);
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect((await getTicketById(t.db, first.ticket.id))!.priceCents).toBe(10000);
    expect((await getTicketById(t.db, second.ticket.id))!.priceCents).toBe(15000);
  });

  it('codes are unique across many purchases', async () => {
    const ev = await createTestEvent(t.db, { capacity: 200 });
    for (let i = 0; i < 200; i++) expect((await buy(ev)).ok).toBe(true);
    const { rows } = await t.db.query<{ n: number; d: number }>(
      'SELECT count(*)::int AS n, count(DISTINCT code)::int AS d FROM tickets',
    );
    expect(rows[0]).toEqual({ n: 200, d: 200 });
  });

  it('waits for the event row lock (SELECT ... FOR UPDATE)', async () => {
    const ev = await createTestEvent(t.db);
    const locker = await t.db.connect();
    try {
      await locker.query('BEGIN');
      await locker.query('SELECT id FROM events WHERE id = $1 FOR UPDATE', [ev]);
      let done = false;
      const p = buy(ev).then((r) => {
        done = true;
        return r;
      });
      await new Promise((r) => setTimeout(r, 300));
      expect(done).toBe(false);
      // While locked, the "organizer" cancels the event: the purchase must see it.
      await locker.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [ev]);
      await locker.query('COMMIT');
      expect(await p).toEqual({ ok: false, error: 'event_not_available' });
    } finally {
      locker.release();
    }
  });
});

describe('seats (R05)', () => {
  it('getSeatStats counts only pending + confirmed; cancelled event has 0 available; unknown → null', async () => {
    const ev = await createTestEvent(t.db, { capacity: 10 });
    for (let i = 0; i < 6; i++) expect((await buy(ev)).ok).toBe(true);
    const ids = (await t.db.query<{ id: string }>('SELECT id FROM tickets ORDER BY id')).rows.map((r) => r.id);
    await t.db.query(`UPDATE tickets SET status = 'confirmed' WHERE id = $1`, [ids[0]]);
    await t.db.query(`UPDATE tickets SET status = 'declined' WHERE id = $1`, [ids[1]]);
    await t.db.query(`UPDATE tickets SET status = 'cancelled' WHERE id = $1`, [ids[2]]);
    await t.db.query(`UPDATE tickets SET status = 'refunded' WHERE id = $1`, [ids[3]]);
    // 2 pending + 1 confirmed
    expect(await getSeatStats(t.db, ev)).toEqual({ capacity: 10, occupied: 3, available: 7 });
    expect((await availableSeatsMap(t.db, [ev, 'evt_unknown'])).get(ev)).toBe(7);
    expect((await getEventForSale(t.db, ev))!.availableSeats).toBe(7);

    await t.db.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [ev]);
    expect(await getSeatStats(t.db, ev)).toEqual({ capacity: 10, occupied: 3, available: 0 });
    expect((await availableSeatsMap(t.db, [ev])).get(ev)).toBe(0);
    expect(await getEventForSale(t.db, ev)).toBeNull();
    expect(await getSeatStats(t.db, 'evt_unknown')).toBeNull();
    expect((await availableSeatsMap(t.db, [])).size).toBe(0);
  });

  it('listEventsForSale returns only published events with their available seats', async () => {
    const pub = await createTestEvent(t.db, { capacity: 3 });
    const draft = await createTestEvent(t.db, { status: 'draft' });
    const cancelled = await createTestEvent(t.db, { status: 'cancelled' });
    expect((await buy(pub)).ok).toBe(true);
    const list = await listEventsForSale(t.db);
    expect(list.map((e) => e.id)).toEqual([pub]);
    expect(list[0].availableSeats).toBe(2);
    expect(list.map((e) => e.id)).not.toContain(draft);
    expect(list.map((e) => e.id)).not.toContain(cancelled);
  });
});

describe('ticket queries', () => {
  it('getTicketById / findTicketByCode (any channel, case-insensitive code) / listTicketsByUser', async () => {
    const ev = await createTestEvent(t.db, { name: 'Jazz' });
    const p1 = await createTestParticipant(t.db, 'p1@example.com');
    const p2 = await createTestParticipant(t.db, 'p2@example.com');
    const web = await buy(ev, { channel: 'web', userId: p1.userId, buyerEmail: 'p1@example.com' });
    const api = await buy(ev, { channel: 'api' });
    expect(web.ok && api.ok).toBe(true);
    if (!web.ok || !api.ok) return;
    expect(await getTicketById(t.db, api.ticket.id)).toEqual(api.ticket);
    expect(await getTicketById(t.db, 'tkt_nope')).toBeNull();
    expect((await findTicketByCode(t.db, web.ticket.code))!.id).toBe(web.ticket.id);
    expect((await findTicketByCode(t.db, ` ${web.ticket.code.toLowerCase()} `))!.id).toBe(web.ticket.id);
    expect(await findTicketByCode(t.db, 'ZZZZZZZZ')).toBeNull();
    const mine = await listTicketsByUser(t.db, p1.userId);
    expect(mine.map((x) => x.id)).toEqual([web.ticket.id]);
    expect(mine[0].eventName).toBe('Jazz');
    expect(await listTicketsByUser(t.db, p2.userId)).toEqual([]);
  });
});

describe('gateway worker (R08, R11)', () => {
  it('applies only due answers: approved → confirmed, declined → declined; not-yet-due stay pending', async () => {
    const ev = await createTestEvent(t.db, { capacity: 10 });
    const ok = await buy(ev, { cardNumber: CARD_OK });
    const no = await buy(ev, { cardNumber: CARD_NO });
    const other = await buy(ev, { cardNumber: '4000000000000009' });
    const slow = await buy(ev, { cardNumber: CARD_SLOW_OK }, 1); // due in 30–40 s
    if (!ok.ok || !no.ok || !other.ok || !slow.ok) throw new Error('purchase failed');
    const updated = await processDueTickets(t.db);
    expect(updated).toHaveLength(3);
    expect(await status(ok.ticket.id)).toBe('confirmed');
    expect(await status(no.ticket.id)).toBe('declined');
    expect(await status(other.ticket.id)).toBe('declined');
    expect(await status(slow.ticket.id)).toBe('pending');
    expect(await processDueTickets(t.db)).toEqual([]);
  });

  it('never touches non-pending tickets (cancelled/refunded/declined/confirmed stay as they are)', async () => {
    const ev = await createTestEvent(t.db, { capacity: 10 });
    const ids: string[] = [];
    for (const card of [CARD_OK, CARD_SLOW_OK, CARD_NO, CARD_OK]) {
      const r = await buy(ev, { cardNumber: card });
      if (!r.ok) throw new Error('purchase failed');
      ids.push(r.ticket.id);
    }
    await t.db.query(`UPDATE tickets SET status = 'cancelled' WHERE id = $1`, [ids[0]]);
    await t.db.query(`UPDATE tickets SET status = 'refunded' WHERE id = $1`, [ids[1]]);
    await t.db.query(`UPDATE tickets SET status = 'confirmed' WHERE id = $1`, [ids[2]]); // gateway says declined
    await t.db.query(`UPDATE tickets SET status = 'declined' WHERE id = $1`, [ids[3]]); // gateway says approved
    await makeDue();
    expect(await processDueTickets(t.db)).toEqual([]);
    expect(await Promise.all(ids.map(status))).toEqual(['cancelled', 'refunded', 'confirmed', 'declined']);
  });

  it('a cancellation that wins the row lock is not overwritten by a concurrent worker tick', async () => {
    const ev = await createTestEvent(t.db, { capacity: 10 });
    const r = await buy(ev, { cardNumber: CARD_OK });
    if (!r.ok) throw new Error('purchase failed');
    await makeDue();
    const tx = await t.db.connect();
    try {
      await tx.query('BEGIN');
      await tx.query(`UPDATE tickets SET status = 'cancelled' WHERE event_id = $1 AND status = 'pending'`, [ev]);
      const tick = processDueTickets(t.db); // blocks on the row lock
      await new Promise((res) => setTimeout(res, 200));
      await tx.query('COMMIT');
      expect(await tick).toEqual([]);
    } finally {
      tx.release();
    }
    expect(await status(r.ticket.id)).toBe('cancelled');
  });

  it('startGatewayWorker ticks on its own and stops cleanly', async () => {
    const ev = await createTestEvent(t.db, { capacity: 10 });
    const a = await buy(ev, { cardNumber: CARD_OK }, 0.01); // ~20–45 ms
    const b = await buy(ev, { cardNumber: CARD_SLOW_NO }, 0.01); // ~300–400 ms
    if (!a.ok || !b.ok) throw new Error('purchase failed');
    const stop = startGatewayWorker(t.db, { intervalMs: 50 });
    try {
      const deadline = Date.now() + 5000;
      while (Date.now() < deadline && ((await status(a.ticket.id)) === 'pending' || (await status(b.ticket.id)) === 'pending')) {
        await new Promise((res) => setTimeout(res, 50));
      }
    } finally {
      await stop();
    }
    expect(await status(a.ticket.id)).toBe('confirmed');
    expect(await status(b.ticket.id)).toBe('declined');
  });
});

describe('capacity edit vs occupied seats (R03, F03-X03)', () => {
  const FUT = toDatetimeLocal(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000));

  async function edit(cookie: string, id: string, capacity: string, price = '100,00') {
    const f = form({ name: 'E', startsAt: FUT, venue: 'Bar', capacity, price });
    return t.app.inject({ method: 'POST', url: `/organizer/events/${id}`, payload: f.payload, headers: { ...f.headers, cookie } });
  }

  it('assertCapacityAllowed: below occupied → message; equal/above → null; < 1 → invalid capacity', async () => {
    const ev = await createTestEvent(t.db, { capacity: 3 });
    await buy(ev);
    await buy(ev, { cardNumber: CARD_SLOW_OK });
    await t.db.query(`UPDATE tickets SET status = 'confirmed' WHERE id = (SELECT id FROM tickets LIMIT 1)`);
    await buy(ev, { cardNumber: CARD_NO });
    await t.db.query(`UPDATE tickets SET status = 'declined' WHERE card_last4 = '0002'`);
    // occupied = 2 (1 confirmed + 1 pending); declined does not count
    await withTx(t.db, async (tx) => {
      expect(await assertCapacityAllowed(tx, ev, 1)).toBe(MSG_CAPACITY_BELOW_OCCUPIED);
      expect(await assertCapacityAllowed(tx, ev, 2)).toBeNull();
      expect(await assertCapacityAllowed(tx, ev, 50)).toBeNull();
      expect(await assertCapacityAllowed(tx, ev, 0)).toBe('A lotação deve ser um número inteiro maior ou igual a 1');
    });
  });

  it('via the edit form: reducing below occupied → 422 with the exact message; increasing → 303 and the storefront shows the new seats', async () => {
    const jarA = await t.loginAs(SEED.orgA);
    const ev = await createTestEvent(t.db, { capacity: 2 });
    const c = await buy(ev, { cardNumber: CARD_OK });
    await buy(ev, { cardNumber: CARD_SLOW_OK }, 1);
    if (c.ok) await t.db.query(`UPDATE tickets SET status = 'confirmed' WHERE id = $1`, [c.ticket.id]);

    const rejected = await edit(jarA, ev, '1');
    expect(rejected.statusCode).toBe(422);
    expect(rejected.body).toContain(`<p class="error">${MSG_CAPACITY_BELOW_OCCUPIED}</p>`);
    expect((await getSeatStats(t.db, ev))!.capacity).toBe(2);

    expect((await edit(jarA, ev, '2')).statusCode).toBe(303);
    const accepted = await edit(jarA, ev, '3');
    expect(accepted.statusCode).toBe(303);
    expect(await getSeatStats(t.db, ev)).toEqual({ capacity: 3, occupied: 2, available: 1 });
    const home = await t.app.inject({ method: 'GET', url: '/' });
    expect(home.body).toMatch(new RegExp(`data-event-id="${ev}"[\\s\\S]*?<span class="available">1</span>`));
  });
});
