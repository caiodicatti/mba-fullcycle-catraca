import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { renderManagePage } from '../src/events/manage-page.js';
import { getEventById } from '../src/events/repo.js';
import { toDatetimeLocal } from '../src/views/format.js';
import { form, SEED, setupTestApp, truncateEvents, type TestApp } from './helpers.js';

let t: TestApp;
let jarA: string;
let jarB: string;
let jarP: string;

const DAY = 24 * 60 * 60 * 1000;
const FUT = toDatetimeLocal(new Date(Date.now() + 30 * DAY));
const FUT2 = toDatetimeLocal(new Date(Date.now() + 60 * DAY));
const PAST = toDatetimeLocal(new Date(Date.now() - DAY));

function eventFields(over: Record<string, string> = {}): Record<string, string> {
  return { name: 'E1', startsAt: FUT, venue: 'Bar', capacity: '2', price: '100,00', ...over };
}

async function post(url: string, cookie: string, fields: Record<string, string> = {}) {
  const f = form(fields);
  return t.app.inject({ method: 'POST', url, payload: f.payload, headers: { ...f.headers, cookie } });
}

async function get(url: string, cookie?: string) {
  return t.app.inject({ method: 'GET', url, headers: cookie ? { cookie } : {} });
}

async function createAs(cookie: string, over: Record<string, string> = {}): Promise<string> {
  const res = await post('/organizer/events', cookie, eventFields(over));
  expect(res.statusCode, res.body).toBe(303);
  const m = /^\/organizer\/events\/(evt_[0-9a-z]{10})$/.exec(String(res.headers.location));
  expect(m, String(res.headers.location)).toBeTruthy();
  return m![1];
}

async function countEvents(): Promise<number> {
  const { rows } = await t.db.query<{ n: number }>('SELECT count(*)::int AS n FROM events');
  return rows[0].n;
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

describe('create (R01, R02)', () => {
  it('GET /organizer/events/new renders the form with the PRD field names', async () => {
    const res = await get('/organizer/events/new', jarA);
    expect(res.statusCode).toBe(200);
    for (const name of ['name', 'startsAt', 'venue', 'capacity', 'price']) expect(res.body).toContain(`name="${name}"`);
    expect(res.body).toContain('action="/organizer/events"');
  });

  it('valid event → 303 to its management page, born as Rascunho', async () => {
    const id = await createAs(jarA);
    const page = await get(`/organizer/events/${id}`, jarA);
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('<h1 class="event-name">E1</h1>');
    expect(page.body).toContain('<span class="event-status">Rascunho</span>');
    expect(page.body).toContain('R$ 100,00');
    expect(page.body).toContain('<span class="event-capacity">2</span>');
    expect(page.body).toContain('id="edit-form"');
    expect(page.body).toContain('id="publish-form"');
    expect(page.body).toContain(`value="${FUT}"`);

    const ev = await getEventById(t.db, id);
    expect(ev).toMatchObject({ name: 'E1', venue: 'Bar', capacity: 2, priceCents: 10000, status: 'draft' });
  });

  it.each([
    ['100', 10000],
    ['100.00', 10000],
    ['1.234,56', 123456],
  ])('price %o is stored as %i cents', async (price, cents) => {
    const id = await createAs(jarA, { price });
    expect((await getEventById(t.db, id))?.priceCents).toBe(cents);
  });

  it('start date in the past → 422 and nothing is created', async () => {
    const res = await post('/organizer/events', jarA, eventFields({ startsAt: PAST }));
    expect(res.statusCode).toBe(422);
    expect(res.body).toContain('<p class="error">A data de início precisa estar no futuro</p>');
    expect(await countEvents()).toBe(0);
    const list = await get('/organizer/events', jarA);
    expect(list.body).not.toContain('data-event-id=');
  });

  it.each([
    [{ capacity: '0' }, 'A lotação deve ser um número inteiro maior ou igual a 1'],
    [{ capacity: '1.5' }, 'A lotação deve ser um número inteiro maior ou igual a 1'],
    [{ capacity: '' }, 'A lotação deve ser um número inteiro maior ou igual a 1'],
    [{ price: '0' }, 'O preço deve ser maior que zero'],
    [{ price: '-10,00' }, 'O preço deve ser maior que zero'],
    [{ name: '' }, 'Informe o nome do evento'],
    [{ venue: '' }, 'Informe o local do evento'],
    [{ startsAt: '' }, 'Informe a data e hora de início'],
  ])('invalid %o → 422 with message', async (over, message) => {
    const res = await post('/organizer/events', jarA, eventFields(over));
    expect(res.statusCode).toBe(422);
    expect(res.body).toContain('class="error"');
    expect(res.body).toContain(message);
    expect(await countEvents()).toBe(0);
  });

  it('re-fills the form with escaped values after an error', async () => {
    const res = await post('/organizer/events', jarA, eventFields({ name: '<b>Show</b>', price: '0' }));
    expect(res.statusCode).toBe(422);
    expect(res.body).toContain('value="&lt;b&gt;Show&lt;/b&gt;"');
    expect(res.body).not.toContain('<b>Show</b>');
  });
});

describe('list', () => {
  it('lists own events with links and a "Novo evento" button', async () => {
    const empty = await get('/organizer/events', jarA);
    expect(empty.body).toContain('Novo evento');
    expect(empty.body).toContain('href="/organizer/events/new"');
    const id1 = await createAs(jarA, { name: 'Primeiro' });
    const id2 = await createAs(jarA, { name: 'Segundo' });
    expect(id1).not.toBe(id2);
    const list = await get('/organizer/events', jarA);
    expect(list.statusCode).toBe(200);
    expect(list.body).toContain(`href="/organizer/events/${id1}"`);
    expect(list.body).toContain(`href="/organizer/events/${id2}"`);
    expect(list.body).toContain('Primeiro');
    expect(list.body).toContain('Segundo');
  });
});

describe('publish (R02)', () => {
  it('draft → Publicado; the publish form disappears; publishing again → 409', async () => {
    const id = await createAs(jarA);
    const res = await post(`/organizer/events/${id}/publish`, jarA);
    expect(res.statusCode).toBe(303);
    expect(res.headers.location).toBe(`/organizer/events/${id}`);
    const page = await get(`/organizer/events/${id}`, jarA);
    expect(page.body).toContain('<span class="event-status">Publicado</span>');
    expect(page.body).not.toContain('id="publish-form"');
    expect(page.body).toContain('id="edit-form"');
    const ev = await getEventById(t.db, id);
    expect(ev?.status).toBe('published');
    expect(ev?.publishedAt).toBeInstanceOf(Date);

    const again = await post(`/organizer/events/${id}/publish`, jarA);
    expect(again.statusCode).toBe(409);
    expect(again.body).toContain('Somente rascunhos podem ser publicados');
  });

  it('cancelled event cannot be published', async () => {
    const id = await createAs(jarA);
    await t.db.query(`UPDATE events SET status = 'cancelled', cancelled_at = now() WHERE id = $1`, [id]);
    const res = await post(`/organizer/events/${id}/publish`, jarA);
    expect(res.statusCode).toBe(409);
    expect((await getEventById(t.db, id))?.status).toBe('cancelled');
  });
});

describe('edit (R01, R03)', () => {
  it('editing a published event: capacity up and new price are accepted', async () => {
    const id = await createAs(jarA);
    await post(`/organizer/events/${id}/publish`, jarA);
    const res = await post(`/organizer/events/${id}`, jarA, eventFields({ capacity: '3', price: '150,00', name: 'E1b', startsAt: FUT2 }));
    expect(res.statusCode).toBe(303);
    expect(res.headers.location).toBe(`/organizer/events/${id}`);
    const page = await get(`/organizer/events/${id}`, jarA);
    expect(page.body).toContain('<span class="event-capacity">3</span>');
    expect(page.body).toContain('R$ 150,00');
    expect(page.body).toContain('<h1 class="event-name">E1b</h1>');
    expect(page.body).toContain('<span class="event-status">Publicado</span>');
    const ev = await getEventById(t.db, id);
    expect(ev).toMatchObject({ capacity: 3, priceCents: 15000, status: 'published' });
    expect(ev?.startsAt.getTime()).toBe(new Date(`${FUT2}:00-03:00`).getTime());
  });

  it('editing a draft works too', async () => {
    const id = await createAs(jarA);
    const res = await post(`/organizer/events/${id}`, jarA, eventFields({ venue: 'Teatro' }));
    expect(res.statusCode).toBe(303);
    expect((await getEventById(t.db, id))?.venue).toBe('Teatro');
  });

  it('start date in the past → 422 and the event keeps its date', async () => {
    const id = await createAs(jarA);
    const before = await getEventById(t.db, id);
    const res = await post(`/organizer/events/${id}`, jarA, eventFields({ startsAt: PAST, name: 'Mudou' }));
    expect(res.statusCode).toBe(422);
    expect(res.body).toContain('<p class="error">A data de início precisa estar no futuro</p>');
    expect(res.body).toContain(`value="${PAST}"`);
    const after = await getEventById(t.db, id);
    expect(after?.startsAt.getTime()).toBe(before?.startsAt.getTime());
    expect(after?.name).toBe('E1');
  });

  it.each([
    [{ capacity: '0' }, 'A lotação deve ser um número inteiro maior ou igual a 1'],
    [{ price: '0' }, 'O preço deve ser maior que zero'],
    [{ name: '' }, 'Informe o nome do evento'],
  ])('invalid edit %o → 422, nothing changes', async (over, message) => {
    const id = await createAs(jarA);
    const res = await post(`/organizer/events/${id}`, jarA, eventFields(over));
    expect(res.statusCode).toBe(422);
    expect(res.body).toContain(message);
    expect(await getEventById(t.db, id)).toMatchObject({ name: 'E1', capacity: 2, priceCents: 10000 });
  });

  it('cancelled event → 409 "Evento cancelado não pode ser editado", no edit/publish forms', async () => {
    const id = await createAs(jarA);
    await post(`/organizer/events/${id}/publish`, jarA);
    await t.db.query(`UPDATE events SET status = 'cancelled', cancelled_at = now() WHERE id = $1`, [id]);
    const res = await post(`/organizer/events/${id}`, jarA, eventFields({ capacity: '10' }));
    expect(res.statusCode).toBe(409);
    expect(res.body).toContain('Evento cancelado não pode ser editado');
    expect((await getEventById(t.db, id))?.capacity).toBe(2);

    const page = await get(`/organizer/events/${id}`, jarA);
    expect(page.body).toContain('<span class="event-status">Cancelado</span>');
    expect(page.body).not.toContain('id="edit-form"');
    expect(page.body).not.toContain('id="publish-form"');
  });

  it('the edit transaction locks the event row (SELECT ... FOR UPDATE)', async () => {
    const id = await createAs(jarA);
    const locker = await t.db.connect();
    try {
      await locker.query('BEGIN');
      await locker.query('SELECT id FROM events WHERE id = $1 FOR UPDATE', [id]);
      let done = false;
      const pending = post(`/organizer/events/${id}`, jarA, eventFields({ capacity: '5' })).then((r) => {
        done = true;
        return r;
      });
      await new Promise((r) => setTimeout(r, 300));
      expect(done).toBe(false);
      await locker.query('COMMIT');
      expect((await pending).statusCode).toBe(303);
    } finally {
      locker.release();
    }
    expect((await getEventById(t.db, id))?.capacity).toBe(5);
  });
});

describe('management page (R04)', () => {
  it('each event has its own URL with edit/publish sections', async () => {
    const id1 = await createAs(jarA, { name: 'Um' });
    const id2 = await createAs(jarA, { name: 'Dois' });
    const p1 = await get(`/organizer/events/${id1}`, jarA);
    const p2 = await get(`/organizer/events/${id2}`, jarA);
    expect(p1.body).toContain('Um');
    expect(p2.body).toContain('Dois');
    expect(p1.body).toContain(`action="/organizer/events/${id1}"`);
    expect(p1.body).toContain(`action="/organizer/events/${id1}/publish"`);
    expect(p2.body).toContain(`action="/organizer/events/${id2}"`);
  });

  it('renderManagePage composes sections and escapes event data', async () => {
    const id = await createAs(jarA, { name: '<script>x</script>', venue: 'A & B' });
    const event = (await getEventById(t.db, id))!;
    const user = { id: event.organizerId, name: 'Org', email: SEED.orgA, role: 'organizer' as const };
    const html = await renderManagePage({ event, user, db: t.db, errors: ['Falhou'], message: 'Ok' });
    expect(html).not.toContain('<script>x</script>');
    expect(html).toContain('&lt;script&gt;x&lt;/script&gt;');
    expect(html).toContain('A &amp; B');
    expect(html).toContain('<p class="error">Falhou</p>');
    expect(html).toContain('<p class="notice">Ok</p>');
  });

  it('unknown event id → 404 "Evento não encontrado"', async () => {
    const res = await get('/organizer/events/evt_naoexiste', jarA);
    expect(res.statusCode).toBe(404);
    expect(res.body).toContain('Evento não encontrado');
  });
});

describe('isolation between organizers (R13)', () => {
  it('B does not see A\'s events in the list', async () => {
    const id = await createAs(jarA, { name: 'Evento Secreto A' });
    const listB = await get('/organizer/events', jarB);
    expect(listB.statusCode).toBe(200);
    expect(listB.body).not.toContain('Evento Secreto A');
    expect(listB.body).not.toContain(id);
    const listA = await get('/organizer/events', jarA);
    expect(listA.body).toContain('Evento Secreto A');
    expect(listA.body).toContain(id);
  });

  it('B gets 404 without data on GET, edit and publish of A\'s event; nothing changes', async () => {
    const id = await createAs(jarA, { name: 'Evento Secreto A', venue: 'Bar Secreto' });
    const before = await getEventById(t.db, id);

    const page = await get(`/organizer/events/${id}`, jarB);
    expect(page.statusCode).toBe(404);
    expect(page.body).toContain('Evento não encontrado');
    for (const leak of ['Evento Secreto A', 'Bar Secreto', 'R$', 'event-capacity', 'edit-form']) {
      expect(page.body, leak).not.toContain(leak);
    }

    const edit = await post(`/organizer/events/${id}`, jarB, eventFields({ name: 'Hack', capacity: '99', price: '1,00' }));
    expect(edit.statusCode).toBe(404);
    expect(edit.body).toContain('Evento não encontrado');
    expect(edit.body).not.toContain('Evento Secreto A');
    expect(edit.body).not.toContain('R$');

    const invalidEdit = await post(`/organizer/events/${id}`, jarB, eventFields({ startsAt: PAST }));
    expect(invalidEdit.statusCode).toBe(404);
    expect(invalidEdit.body).not.toContain('A data de início');

    const publish = await post(`/organizer/events/${id}/publish`, jarB);
    expect(publish.statusCode).toBe(404);
    expect(publish.body).toContain('Evento não encontrado');
    expect(publish.body).not.toContain('Evento Secreto A');

    expect(await getEventById(t.db, id)).toEqual(before);
    const pageA = await get(`/organizer/events/${id}`, jarA);
    expect(pageA.body).toContain('Evento Secreto A');
    expect(pageA.body).toContain('<span class="event-status">Rascunho</span>');
  });

  it('B gets 404 on a cancelled/published event of A too (same answer as unknown id)', async () => {
    const id = await createAs(jarA);
    await post(`/organizer/events/${id}/publish`, jarA);
    const unknown = await get('/organizer/events/evt_zzzzzzzzzz', jarB);
    const other = await get(`/organizer/events/${id}`, jarB);
    expect(other.statusCode).toBe(404);
    expect(other.body).toBe(unknown.body);
    await t.db.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [id]);
    expect((await post(`/organizer/events/${id}`, jarB, eventFields())).statusCode).toBe(404);
  });
});

describe('guards on F02 routes (F02-X01)', () => {
  it('visitor → 303 /login on every F02 route', async () => {
    const id = await createAs(jarA);
    const reqs = [
      () => get('/organizer/events'),
      () => get('/organizer/events/new'),
      () => get(`/organizer/events/${id}`),
      () => post('/organizer/events', '', eventFields()),
      () => post(`/organizer/events/${id}`, '', eventFields()),
      () => post(`/organizer/events/${id}/publish`, ''),
    ];
    for (const r of reqs) {
      const res = await r();
      expect(res.statusCode).toBe(303);
      expect(res.headers.location).toBe('/login');
    }
    expect(await countEvents()).toBe(1);
    expect((await getEventById(t.db, id))?.status).toBe('draft');
  });

  it('participant → 403 "Acesso restrito a organizadores" without event data', async () => {
    const id = await createAs(jarA, { name: 'Evento Secreto A' });
    const reqs = [
      () => get('/organizer/events', jarP),
      () => get('/organizer/events/new', jarP),
      () => get(`/organizer/events/${id}`, jarP),
      () => post('/organizer/events', jarP, eventFields()),
      () => post(`/organizer/events/${id}`, jarP, eventFields({ name: 'Hack' })),
      () => post(`/organizer/events/${id}/publish`, jarP),
    ];
    for (const r of reqs) {
      const res = await r();
      expect(res.statusCode).toBe(403);
      expect(res.body).toContain('Acesso restrito a organizadores');
      expect(res.body).not.toContain('Evento Secreto A');
    }
    expect(await countEvents()).toBe(1);
    expect(await getEventById(t.db, id)).toMatchObject({ name: 'Evento Secreto A', status: 'draft' });
  });

  it('seed organizer A logs in and reaches the list', async () => {
    const res = await get('/organizer/events', await t.loginAs(SEED.orgA));
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('<h1>Meus eventos</h1>');
  });
});
