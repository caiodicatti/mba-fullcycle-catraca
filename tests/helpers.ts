/**
 * Shared test helpers (reused by every feature's tests).
 *
 * Usage:
 *   const t = await setupTestApp();          // migrate + truncate + seed + buildApp
 *   const cookie = await t.loginAs('org.a@catraca.dev');
 *   const res = await t.app.inject({ method: 'GET', url: '/organizer/events', headers: { cookie } });
 *   await t.close();                          // in afterAll
 *
 * Requires DATABASE_URL pointing at the throwaway test database (`npm run gates` sets it).
 */
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createPool, type Db } from '../src/db.js';
import { runMigrations } from '../src/migrate.js';
import { runSeed, SEED_PASSWORD } from '../src/seed.js';

export const TEST_DATABASE_URL = process.env.DATABASE_URL ?? 'postgres://catraca:catraca@localhost:55432/catraca';

export const SEED = {
  orgA: 'org.a@catraca.dev',
  orgB: 'org.b@catraca.dev',
  participant: 'participante@catraca.dev',
  password: SEED_PASSWORD,
} as const;

export function createTestPool(): Db {
  return createPool(TEST_DATABASE_URL);
}

/** Truncates every application table (keeps `schema_migrations`) and resets identities. */
export async function truncateAll(db: Db): Promise<void> {
  const { rows } = await db.query<{ tablename: string }>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'schema_migrations'`,
  );
  if (rows.length === 0) return;
  const tables = rows.map((r) => `"${r.tablename}"`).join(', ');
  await db.query(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`);
}

/** Migrates, truncates and seeds the test database. */
export async function resetDb(db: Db, opts: { seed?: boolean } = {}): Promise<void> {
  await runMigrations(db);
  await truncateAll(db);
  if (opts.seed ?? true) await runSeed(db);
}

/** Form-urlencoded body for `app.inject`. */
export function form(fields: Record<string, string>): {
  payload: string;
  headers: Record<string, string>;
} {
  return {
    payload: new URLSearchParams(fields).toString(),
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
  };
}

/** Extracts `sid=...` from a response's Set-Cookie header (or null). */
export function sessionCookie(res: LightMyRequestResponse): string | null {
  const raw = res.headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  for (const c of list) {
    const m = /^sid=([^;]*)/.exec(c);
    if (m && m[1]) return `sid=${m[1]}`;
  }
  return null;
}

export interface TestApp {
  app: FastifyInstance;
  db: Db;
  /** Alias of `db`. */
  pool: Db;
  /** Logs in via POST /login and returns the cookie header value (`sid=...`). Throws on failure. */
  loginAs(email: string, password?: string): Promise<string>;
  /** Signs up a participant via POST /signup and returns the cookie header value. */
  signup(name: string, email: string, password?: string): Promise<string>;
  close(): Promise<void>;
}

export async function setupTestApp(opts: { seed?: boolean } = {}): Promise<TestApp> {
  const db = createTestPool();
  await resetDb(db, opts);
  const config = { ...loadConfig(), databaseUrl: TEST_DATABASE_URL };
  const app = await buildApp({ db, config });
  await app.ready();

  async function loginAs(email: string, password: string = SEED_PASSWORD): Promise<string> {
    const res = await app.inject({ method: 'POST', url: '/login', ...form({ email, password }) });
    const cookie = sessionCookie(res);
    if (res.statusCode !== 303 || !cookie) throw new Error(`login failed for ${email}: HTTP ${res.statusCode}`);
    return cookie;
  }

  async function signup(name: string, email: string, password = 'segredo123'): Promise<string> {
    const res = await app.inject({ method: 'POST', url: '/signup', ...form({ name, email, password }) });
    const cookie = sessionCookie(res);
    if (res.statusCode !== 303 || !cookie) throw new Error(`signup failed for ${email}: HTTP ${res.statusCode}`);
    return cookie;
  }

  return {
    app,
    db,
    pool: db,
    loginAs,
    signup,
    async close() {
      await app.close();
      await db.end();
    },
  };
}

/** Deletes every event (and, via CASCADE, anything referencing events). Keeps users/sessions. */
export async function truncateEvents(db: Db): Promise<void> {
  await db.query('TRUNCATE events CASCADE');
}
