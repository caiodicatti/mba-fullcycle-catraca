import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createPurchase, getTicketById, processDueTickets, type Ticket } from '../src/tickets/index.js';
import { createTestEvent, createTestParticipant, form, SEED, setupTestApp, truncateEvents, type TestApp } from './helpers.js';

let t: TestApp;
let cookieA: string;
let cookieB: string;
let cookieP: string;

const CARD_OK = '4000000000000001';
const CARD_NO = '4000000000000002';
const CARD_SLOW_OK = '4000000000000003';

beforeAll(async () => {
  t = await setupTestApp();
  cookieA = await t.loginAs(SEED.orgA);
  cookieB = await t.loginAs(SEED.orgB);
  cookieP = await t.loginAs(SEED.participant);
});

beforeEach(async () => {
  await truncateEvents(t.db);
});

afterAll(async () => {
  await t.close();
});

async function buyApi(eventId: string, cardNumber: string): Promise<Ticket> {
  const r = await createPurchase(t.db, { eventId, cardNumber, buyerEmail: 'parceiro@example.com', channel: 'api' }, { delayScale: 0 });
  if (!r.ok) throw new Error(`purchase failed: ${r.error}`);
  return r.ticket;
}

/** Buys through the storefront (HTTP) as a fresh participant and returns the ticket. */
async function buyWeb(eventId: string, cardNumber: string, email: string): Promise<Ticket> {
  const p = await createTestParticipant(t.db, email);
  const res = await t.app.inject({
    method: 'POST',
    url: `/events/${eventId}/purchase`,
    ...form({ cardNumber }),
    headers: { ...form({}).headers, cookie: p.cookie },
  });
  expect(res.statusCode).toBeLessThan(400);
  const { rows } = await t.db.query<{ id: string }>(`SELECT id FROM tickets WHERE user_id = $1`, [p.userId]);
  return (await getTicketById(t.db, rows[0].id))!;
}

async function settle(): Promise<void> {
  await t.db.query(`UPDATE tickets SET gateway_respond_at = now() - interval '1 second' WHERE status = 'pending'`);
  await processDueTickets(t.db);
}

function post(eventId: string, code: string, cookie?: string) {
  const f = form({ code });
  return t.app.inject({
    method: 'POST',
    url: `/organizer/events/${eventId}/checkin`,
    payload: f.payload,
    headers: cookie ? { ...f.headers, cookie } : f.headers,
  });
}

async function checkin(eventId: string, code: string, cookie = cookieA): Promise<string | null> {
  const res = await post(eventId, code, cookie);
  expect(res.statusCode).toBe(200);
  const m = /<p id="checkin-result">([^<]*)<\/p>/.exec(res.body);
  return m ? m[1] : null;
}

describe('check-in section on the management page (R04)', () => {
  it('shows #checkin-form posting to the event checkin route, without a result before any attempt', async () => {
    const ev = await createTestEvent(t.db);
    const res = await t.app.inject({ method: 'GET', url: `/organizer/events/${ev}`, headers: { cookie: cookieA } });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('id="checkin-form"');
    expect(res.body).toContain(`action="/organizer/events/${ev}/checkin"`);
    expect(res.body).toMatch(/name="code"/);
    expect(res.body).not.toContain('id="checkin-result"');
  });

  it('form is still available on a cancelled event', async () => {
    const ev = await createTestEvent(t.db, { status: 'cancelled' });
    const res = await t.app.inject({ method: 'GET', url: `/organizer/events/${ev}`, headers: { cookie: cookieA } });
    expect(res.body).toContain('id="checkin-form"');
  });
});

describe('POST /organizer/events/:id/checkin (R10)', () => {
  it('storefront ticket: pending → não confirmado; confirmed → liberada (records checked_in_at); again → já utilizado', async () => {
    const ev = await createTestEvent(t.db);
    const tk = await buyWeb(ev, CARD_OK, 'novo@example.com');
    expect(tk.channel).toBe('web');
    expect(await checkin(ev, tk.code)).toBe('Ingresso não confirmado');
    await settle();
    expect((await getTicketById(t.db, tk.id))!.status).toBe('confirmed');

    const before = Date.now();
    expect(await checkin(ev, tk.code)).toBe('Entrada liberada');
    const after = (await getTicketById(t.db, tk.id))!;
    expect(after.checkedInAt).not.toBeNull();
    expect(after.checkedInAt!.getTime()).toBeGreaterThanOrEqual(before - 2000);
    expect(after.status).toBe('confirmed');

    expect(await checkin(ev, tk.code)).toBe('Ingresso já utilizado');
    expect((await getTicketById(t.db, tk.id))!.checkedInAt!.getTime()).toBe(after.checkedInAt!.getTime());
  });

  it('slow pending ticket → não confirmado; declined ticket → não confirmado (and never marked)', async () => {
    const ev = await createTestEvent(t.db);
    const slow = await buyWeb(ev, CARD_SLOW_OK, 'lento@example.com');
    const declined = await buyWeb(ev, CARD_NO, 'recusado@example.com');
    expect(await checkin(ev, slow.code)).toBe('Ingresso não confirmado');
    await t.db.query(`UPDATE tickets SET gateway_respond_at = now() - interval '1 second' WHERE id = $1`, [declined.id]);
    await processDueTickets(t.db);
    expect((await getTicketById(t.db, declined.id))!.status).toBe('declined');
    expect(await checkin(ev, declined.code)).toBe('Ingresso não confirmado');
    expect((await getTicketById(t.db, declined.id))!.checkedInAt).toBeNull();
    expect((await getTicketById(t.db, slow.id))!.checkedInAt).toBeNull();
  });

  it('API ticket works the same: confirmed → liberada, declined → não confirmado', async () => {
    const ev = await createTestEvent(t.db);
    const ok = await buyApi(ev, CARD_OK);
    const no = await buyApi(ev, CARD_NO);
    await settle();
    expect(await checkin(ev, ok.code)).toBe('Entrada liberada');
    expect(await checkin(ev, no.code)).toBe('Ingresso não confirmado');
  });

  it('unknown / empty code → inválido', async () => {
    const ev = await createTestEvent(t.db);
    expect(await checkin(ev, 'ZZZZZZZZ')).toBe('Ingresso inválido para este evento');
    expect(await checkin(ev, '')).toBe('Ingresso inválido para este evento');
    expect(await checkin(ev, '   ')).toBe('Ingresso inválido para este evento');
  });

  it('confirmed code of another event of A, or of an event of B → inválido (and not marked)', async () => {
    const e1 = await createTestEvent(t.db);
    const e2 = await createTestEvent(t.db);
    const eb = await createTestEvent(t.db, { organizerEmail: SEED.orgB });
    const c2 = await buyApi(e2, CARD_OK);
    const cb = await buyWeb(eb, CARD_OK, 'compra.b@example.com');
    await settle();
    expect(await checkin(e1, c2.code)).toBe('Ingresso inválido para este evento');
    expect(await checkin(e1, cb.code)).toBe('Ingresso inválido para este evento');
    expect((await getTicketById(t.db, c2.id))!.checkedInAt).toBeNull();
    expect((await getTicketById(t.db, cb.id))!.checkedInAt).toBeNull();
    // the right organizer on the right event still works
    expect(await checkin(eb, cb.code, cookieB)).toBe('Entrada liberada');
  });

  it('normalizes the code (lower case, surrounding spaces)', async () => {
    const ev = await createTestEvent(t.db);
    const tk = await buyApi(ev, CARD_OK);
    await settle();
    expect(await checkin(ev, `  ${tk.code.toLowerCase()} `)).toBe('Entrada liberada');
    expect(await checkin(ev, tk.code)).toBe('Ingresso já utilizado');
  });

  it('cancelled event: valid ticket (confirmed/refunded/cancelled/checked-in) → Evento cancelado; other event code → inválido', async () => {
    const ev = await createTestEvent(t.db);
    const other = await createTestEvent(t.db);
    const conf = await buyApi(ev, CARD_OK);
    const used = await buyApi(ev, CARD_OK);
    const pend = await buyApi(ev, CARD_SLOW_OK);
    const foreign = await buyApi(other, CARD_OK);
    await t.db.query(`UPDATE tickets SET gateway_respond_at = now() - interval '1 second' WHERE id <> $1`, [pend.id]);
    await processDueTickets(t.db);
    expect(await checkin(ev, used.code)).toBe('Entrada liberada');

    // cancellation as F06 does it: event cancelled, confirmed → refunded, pending → cancelled
    await t.db.query(`UPDATE events SET status = 'cancelled', cancelled_at = now() WHERE id = $1`, [ev]);
    expect(await checkin(ev, conf.code)).toBe('Evento cancelado');
    await t.db.query(
      `UPDATE tickets SET status = CASE status WHEN 'confirmed' THEN 'refunded' ELSE 'cancelled' END
        WHERE event_id = $1 AND status IN ('confirmed','pending')`,
      [ev],
    );
    expect(await checkin(ev, conf.code)).toBe('Evento cancelado');
    expect(await checkin(ev, used.code)).toBe('Evento cancelado');
    expect(await checkin(ev, pend.code)).toBe('Evento cancelado');
    expect(await checkin(ev, foreign.code)).toBe('Ingresso inválido para este evento');
    expect(await checkin(ev, 'ZZZZZZZZ')).toBe('Ingresso inválido para este evento');
    expect((await getTicketById(t.db, conf.id))!.checkedInAt).toBeNull();
  });

  it('result is rendered inside the management page', async () => {
    const ev = await createTestEvent(t.db, { name: 'Show do Check-in' });
    const res = await post(ev, 'ZZZZZZZZ', cookieA);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.body).toContain('Show do Check-in');
    expect(res.body).toContain('id="checkin-form"');
    expect(res.body).toContain('<p id="checkin-result">Ingresso inválido para este evento</p>');
  });
});

describe('isolation (R13)', () => {
  it('organizer B → 404 Evento não encontrado without data; ticket not marked', async () => {
    const ev = await createTestEvent(t.db, { name: 'Segredo do A' });
    const tk = await buyApi(ev, CARD_OK);
    await settle();
    const res = await post(ev, tk.code, cookieB);
    expect(res.statusCode).toBe(404);
    expect(res.body).toContain('Evento não encontrado');
    expect(res.body).not.toContain('Segredo do A');
    expect(res.body).not.toContain(tk.code);
    expect(res.body).not.toContain('checkin-result');
    expect((await getTicketById(t.db, tk.id))!.checkedInAt).toBeNull();
  });

  it('nonexistent event → 404', async () => {
    const res = await post('evt_naoexiste', 'ZZZZZZZZ', cookieA);
    expect(res.statusCode).toBe(404);
    expect(res.body).toContain('Evento não encontrado');
  });

  it('visitor → 303 /login; participant → 403', async () => {
    const ev = await createTestEvent(t.db);
    const v = await post(ev, 'ZZZZZZZZ');
    expect(v.statusCode).toBe(303);
    expect(v.headers.location).toBe('/login');
    const p = await post(ev, 'ZZZZZZZZ', cookieP);
    expect(p.statusCode).toBe(403);
  });
});

describe('concurrency', () => {
  it('simultaneous check-ins of the same code → exactly one "Entrada liberada"', async () => {
    for (let round = 0; round < 3; round++) {
      const ev = await createTestEvent(t.db);
      const tk = await buyApi(ev, CARD_OK);
      await settle();
      const results = await Promise.all(Array.from({ length: 10 }, () => checkin(ev, tk.code)));
      expect(results.filter((r) => r === 'Entrada liberada')).toHaveLength(1);
      expect(results.filter((r) => r === 'Ingresso já utilizado')).toHaveLength(9);
    }
  });
});
