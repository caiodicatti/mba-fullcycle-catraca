import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { currentUser, requireOrganizer, requireParticipant } from '../src/auth/session.js';
import { createTestPool, resetDb, SEED, sessionCookie, form } from './helpers.js';
import type { Db } from '../src/db.js';

let db: Db;
let app: FastifyInstance;

async function login(email: string): Promise<string> {
  const res = await app.inject({ method: 'POST', url: '/login', ...form({ email, password: SEED.password }) });
  return sessionCookie(res)!;
}

beforeAll(async () => {
  db = createTestPool();
  await resetDb(db);
  app = await buildApp({ db });
  // Extra routes exercising the guards the way later features will use them.
  app.get('/test/participant-only', { preHandler: requireParticipant }, async (req) => ({
    user: currentUser(req)?.email,
  }));
  app.get('/test/organizer-only', { preHandler: requireOrganizer }, async (req) => ({
    user: currentUser(req)?.email,
  }));
  await app.ready();
});

afterAll(async () => {
  await app.close();
  await db.end();
});

describe('requireOrganizer on /organizer/events (R13)', () => {
  it('visitor → 303 /login', async () => {
    const res = await app.inject({ method: 'GET', url: '/organizer/events' });
    expect(res.statusCode).toBe(303);
    expect(res.headers.location).toBe('/login');
  });

  it('participant → 403 "Acesso restrito a organizadores"', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/organizer/events',
      headers: { cookie: await login(SEED.participant) },
    });
    expect(res.statusCode).toBe(403);
    expect(res.body).toContain('Acesso restrito a organizadores');
  });

  it('organizers A and B → 200', async () => {
    for (const email of [SEED.orgA, SEED.orgB]) {
      const res = await app.inject({ method: 'GET', url: '/organizer/events', headers: { cookie: await login(email) } });
      expect(res.statusCode).toBe(200);
      expect(res.body).toContain('Meus eventos');
    }
  });
});

describe('requireParticipant', () => {
  it('visitor → 303 /login', async () => {
    const res = await app.inject({ method: 'GET', url: '/test/participant-only' });
    expect(res.statusCode).toBe(303);
    expect(res.headers.location).toBe('/login');
  });

  it('organizer → 403 "Acesso restrito a participantes"', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/test/participant-only',
      headers: { cookie: await login(SEED.orgA) },
    });
    expect(res.statusCode).toBe(403);
    expect(res.body).toContain('Acesso restrito a participantes');
  });

  it('participant → handler runs with currentUser', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/test/participant-only',
      headers: { cookie: await login(SEED.participant) },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ user: SEED.participant });
  });

  it('requireOrganizer passes currentUser to the handler', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/test/organizer-only',
      headers: { cookie: await login(SEED.orgB) },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ user: SEED.orgB });
  });
});
