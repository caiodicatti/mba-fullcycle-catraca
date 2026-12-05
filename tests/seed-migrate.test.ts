import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { authenticate } from '../src/auth/users.js';
import type { Db } from '../src/db.js';
import { runMigrations } from '../src/migrate.js';
import { runSeed, SEED_PASSWORD, SEED_USERS } from '../src/seed.js';
import { createTestPool, resetDb } from './helpers.js';

let db: Db;

beforeAll(async () => {
  db = createTestPool();
  await resetDb(db, { seed: false });
});

afterAll(async () => {
  await db.end();
});

describe('migrations', () => {
  it('are recorded in schema_migrations and re-running applies nothing', async () => {
    const { rows } = await db.query<{ version: string }>('SELECT version FROM schema_migrations ORDER BY version');
    expect(rows.map((r) => r.version)).toContain('001_users_sessions.sql');
    expect(await runMigrations(db)).toEqual([]);
  });

  it('concurrent runs are serialized by the advisory lock', async () => {
    const results = await Promise.all([runMigrations(db), runMigrations(db), runMigrations(db)]);
    expect(results).toEqual([[], [], []]);
  });
});

describe('seed', () => {
  it('is idempotent: running twice keeps exactly the three seed accounts with valid credentials', async () => {
    await runSeed(db);
    await runSeed(db);
    const { rows } = await db.query('SELECT name, email, role FROM users ORDER BY email');
    expect(rows).toEqual(
      [...SEED_USERS]
        .sort((a, b) => a.email.localeCompare(b.email))
        .map((u) => ({ name: u.name, email: u.email, role: u.role })),
    );
    for (const u of SEED_USERS) {
      const user = await authenticate(db, u.email, SEED_PASSWORD);
      expect(user?.role, u.email).toBe(u.role);
    }
  });

  it('keeps participants created by signup and the seed users ids stable', async () => {
    const before = await db.query('SELECT id, email FROM users ORDER BY id');
    await db.query(`INSERT INTO users (name, email, password_hash) VALUES ('Zé', 'ze@example.com', 'x')`);
    await runSeed(db);
    const after = await db.query('SELECT id, email FROM users ORDER BY id');
    expect(after.rows.slice(0, before.rows.length)).toEqual(before.rows);
    expect(after.rows.map((r) => r.email)).toContain('ze@example.com');
  });
});
