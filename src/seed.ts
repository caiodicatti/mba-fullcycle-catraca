import { hashPassword } from './auth/password.js';
import type { Role } from './auth/types.js';
import type { Db } from './db.js';

export const SEED_PASSWORD = 'catraca123';

export const SEED_USERS: ReadonlyArray<{ name: string; email: string; role: Role }> = [
  { name: 'Organizadora A', email: 'org.a@catraca.dev', role: 'organizer' },
  { name: 'Organizador B', email: 'org.b@catraca.dev', role: 'organizer' },
  { name: 'Participante Seed', email: 'participante@catraca.dev', role: 'participant' },
];

/**
 * Idempotent seed: upsert by e-mail. Running it any number of times leaves exactly the
 * three seed accounts with the documented name, role and password.
 */
export async function runSeed(db: Db): Promise<void> {
  for (const u of SEED_USERS) {
    const passwordHash = await hashPassword(SEED_PASSWORD);
    await db.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (email) DO UPDATE
         SET name = EXCLUDED.name,
             password_hash = EXCLUDED.password_hash,
             role = EXCLUDED.role`,
      [u.name, u.email, passwordHash, u.role],
    );
  }
}
