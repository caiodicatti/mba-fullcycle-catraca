import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../src/auth/password.js';

describe('password hashing (scrypt)', () => {
  it('hashes with a random salt and never stores the plain password', async () => {
    const a = await hashPassword('catraca123');
    const b = await hashPassword('catraca123');
    expect(a).not.toBe(b);
    expect(a).not.toContain('catraca123');
    expect(a.startsWith('scrypt$')).toBe(true);
  });

  it('verifies the right password and rejects wrong or malformed hashes', async () => {
    const h = await hashPassword('segredo123');
    expect(await verifyPassword('segredo123', h)).toBe(true);
    expect(await verifyPassword('segredo124', h)).toBe(false);
    expect(await verifyPassword('segredo123', 'garbage')).toBe(false);
    expect(await verifyPassword('segredo123', 'scrypt$00$11')).toBe(false);
  });
});
