import type { Db } from '../db.js';
import { hashPassword, verifyPassword } from './password.js';
import type { Role, User } from './types.js';

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function findUserByEmail(db: Db, email: string): Promise<(User & { password_hash: string }) | null> {
  const { rows } = await db.query<User & { password_hash: string }>(
    'SELECT id, name, email, role, password_hash FROM users WHERE email = $1',
    [normalizeEmail(email)],
  );
  return rows[0] ?? null;
}

/** Returns the user when the credentials match, otherwise null. */
export async function authenticate(db: Db, email: string, password: string): Promise<User | null> {
  const found = await findUserByEmail(db, email);
  if (!found) return null;
  if (!(await verifyPassword(password, found.password_hash))) return null;
  return { id: found.id, name: found.name, email: found.email, role: found.role };
}

/**
 * Creates a user. Returns null when the e-mail is already taken.
 * Public signup always passes role `participant`; `organizer` is only used by the seed.
 */
export async function createUser(
  db: Db,
  input: { name: string; email: string; password: string; role?: Role },
): Promise<User | null> {
  const passwordHash = await hashPassword(input.password);
  const { rows } = await db.query<User>(
    `INSERT INTO users (name, email, password_hash, role)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (email) DO NOTHING
     RETURNING id, name, email, role`,
    [input.name.trim(), normalizeEmail(input.email), passwordHash, input.role ?? 'participant'],
  );
  return rows[0] ?? null;
}
