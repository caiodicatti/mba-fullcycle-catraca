import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { form, SEED, sessionCookie, setupTestApp, type TestApp } from './helpers.js';

let t: TestApp;

beforeAll(async () => {
  t = await setupTestApp();
});

afterAll(async () => {
  await t.close();
});

describe('GET /health', () => {
  it('returns {"ok":true}', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
  });
});

describe('signup', () => {
  it('GET /signup renders the form with name, email and password (no role field)', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/signup' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('name="name"');
    expect(res.body).toContain('name="email"');
    expect(res.body).toContain('name="password"');
    expect(res.body).not.toContain('name="role"');
  });

  it('creates a participant, logs in and redirects 303 to /', async () => {
    const res = await t.app.inject({
      method: 'POST',
      url: '/signup',
      ...form({ name: 'Ana Souza', email: 'Ana@Example.com', password: 'segredo123' }),
    });
    expect(res.statusCode).toBe(303);
    expect(res.headers.location).toBe('/');
    const cookie = sessionCookie(res);
    expect(cookie).toBeTruthy();
    expect(String(res.headers['set-cookie'])).toMatch(/HttpOnly/i);

    const home = await t.app.inject({ method: 'GET', url: '/', headers: { cookie: cookie! } });
    expect(home.statusCode).toBe(200);
    expect(home.body).toContain('Olá, Ana Souza');

    const { rows } = await t.db.query('SELECT email, role FROM users WHERE email = $1', ['ana@example.com']);
    expect(rows).toEqual([{ email: 'ana@example.com', role: 'participant' }]);
  });

  it('rejects a duplicate e-mail with 422 "E-mail já cadastrado" (case-insensitive)', async () => {
    const res = await t.app.inject({
      method: 'POST',
      url: '/signup',
      ...form({ name: 'Outra Ana', email: 'ana@example.com', password: 'segredo123' }),
    });
    expect(res.statusCode).toBe(422);
    expect(res.body).toContain('E-mail já cadastrado');
    expect(sessionCookie(res)).toBeNull();

    const seedDup = await t.app.inject({
      method: 'POST',
      url: '/signup',
      ...form({ name: 'Fake Org', email: SEED.orgA, password: 'segredo123' }),
    });
    expect(seedDup.statusCode).toBe(422);
    expect(seedDup.body).toContain('E-mail já cadastrado');
  });

  it.each([
    [{ name: '', email: 'x1@example.com', password: 'segredo123' }],
    [{ name: 'X', email: 'not-an-email', password: 'segredo123' }],
    [{ name: 'X', email: '', password: 'segredo123' }],
    [{ name: 'X', email: 'x2@example.com', password: '12345' }],
  ])('rejects invalid input with 422 (%o)', async (fields) => {
    const res = await t.app.inject({ method: 'POST', url: '/signup', ...form(fields) });
    expect(res.statusCode).toBe(422);
    expect(res.body).toContain('class="error"');
    expect(sessionCookie(res)).toBeNull();
  });

  it('escapes user-provided values in the page', async () => {
    const res = await t.app.inject({
      method: 'POST',
      url: '/signup',
      ...form({ name: '<script>x</script>', email: 'bad', password: 'segredo123' }),
    });
    expect(res.statusCode).toBe(422);
    expect(res.body).not.toContain('<script>x</script>');
    expect(res.body).toContain('&lt;script&gt;x&lt;/script&gt;');
  });

  it('ignores role=organizer: the account is a participant', async () => {
    const res = await t.app.inject({
      method: 'POST',
      url: '/signup',
      ...form({ name: 'Hacker', email: 'hacker@example.com', password: 'segredo123', role: 'organizer' }),
    });
    expect(res.statusCode).toBe(303);
    const { rows } = await t.db.query('SELECT role FROM users WHERE email = $1', ['hacker@example.com']);
    expect(rows[0].role).toBe('participant');

    const login = await t.app.inject({
      method: 'POST',
      url: '/login',
      ...form({ email: 'hacker@example.com', password: 'segredo123' }),
    });
    expect(login.statusCode).toBe(303);
    expect(login.headers.location).toBe('/');

    const org = await t.app.inject({
      method: 'GET',
      url: '/organizer/events',
      headers: { cookie: sessionCookie(login)! },
    });
    expect(org.statusCode).toBe(403);
    expect(org.body).toContain('Acesso restrito a organizadores');
  });
});

describe('login / logout', () => {
  it('seed organizers go to /organizer/events and the participant to /', async () => {
    for (const [email, location] of [
      [SEED.orgA, '/organizer/events'],
      [SEED.orgB, '/organizer/events'],
      [SEED.participant, '/'],
    ] as const) {
      const res = await t.app.inject({ method: 'POST', url: '/login', ...form({ email, password: SEED.password }) });
      expect(res.statusCode, email).toBe(303);
      expect(res.headers.location, email).toBe(location);
      expect(sessionCookie(res)).toBeTruthy();
    }
  });

  it('wrong password / unknown e-mail / empty fields → 401 "E-mail ou senha inválidos"', async () => {
    for (const fields of [
      { email: SEED.orgA, password: 'errada' },
      { email: 'ninguem@example.com', password: 'catraca123' },
      { email: '', password: '' },
    ]) {
      const res = await t.app.inject({ method: 'POST', url: '/login', ...form(fields) });
      expect(res.statusCode).toBe(401);
      expect(res.body).toContain('E-mail ou senha inválidos');
      expect(sessionCookie(res)).toBeNull();
    }
  });

  it('GET /login renders the form', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/login' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('action="/login"');
  });

  it('logout deletes the session and the greeting disappears', async () => {
    const cookie = await t.loginAs(SEED.participant);
    const before = await t.app.inject({ method: 'GET', url: '/', headers: { cookie } });
    expect(before.body).toContain('Olá, Participante Seed');

    const out = await t.app.inject({ method: 'POST', url: '/logout', headers: { cookie } });
    expect(out.statusCode).toBe(303);
    expect(String(out.headers['set-cookie'])).toMatch(/sid=;/);

    // Even if the client keeps sending the old cookie, the session is gone server-side.
    const after = await t.app.inject({ method: 'GET', url: '/', headers: { cookie } });
    expect(after.statusCode).toBe(200);
    expect(after.body).not.toContain('Olá,');
    expect(after.body).toContain('<h1>Eventos</h1>');

    const sid = cookie.slice('sid='.length);
    const { rowCount } = await t.db.query('SELECT 1 FROM sessions WHERE id = $1', [sid]);
    expect(rowCount).toBe(0);
  });

  it('a forged/unknown sid is treated as a visitor', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/', headers: { cookie: 'sid=forged' } });
    expect(res.statusCode).toBe(200);
    expect(res.body).not.toContain('Olá,');
  });
});
