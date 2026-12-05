/**
 * R07 under concurrency: 30 simultaneous purchases on fresh events of capacity 5 must give
 * exactly 5 successes and 25 sold_out, and never more than 5 occupied seats.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPurchase } from '../src/tickets/purchase.js';
import { getSeatStats } from '../src/tickets/seats.js';
import { createTestEvent, createTestParticipant, form, setupTestApp, truncateEvents, type TestApp } from './helpers.js';

const ROUNDS = 6;
const BURST = 30;
const CAPACITY = 5;

let t: TestApp;

beforeAll(async () => {
  t = await setupTestApp();
  await truncateEvents(t.db);
});

afterAll(async () => {
  await t.close();
});

async function occupiedInDb(eventId: string): Promise<number> {
  const { rows } = await t.db.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM tickets WHERE event_id = $1 AND status IN ('pending', 'confirmed')`,
    [eventId],
  );
  return rows[0].n;
}

describe(`R07: ${BURST} simultaneous purchases on capacity ${CAPACITY}`, () => {
  for (let round = 1; round <= ROUNDS; round++) {
    it(`service round ${round}/${ROUNDS} (fresh event): exactly ${CAPACITY} ok / ${BURST - CAPACITY} sold_out`, async () => {
      const eventId = await createTestEvent(t.db, { capacity: CAPACITY });
      const results = await Promise.all(
        Array.from({ length: BURST }, (_, i) =>
          createPurchase(
            t.db,
            { eventId, cardNumber: '4000000000000001', buyerEmail: `carga${i}@example.com`, channel: 'api' },
            { delayScale: 0 },
          ),
        ),
      );
      const ok = results.filter((r) => r.ok).length;
      const soldOut = results.filter((r) => !r.ok && r.error === 'sold_out').length;
      expect({ ok, soldOut }).toEqual({ ok: CAPACITY, soldOut: BURST - CAPACITY });
      expect(await occupiedInDb(eventId)).toBe(CAPACITY);
      expect(await getSeatStats(t.db, eventId)).toEqual({ capacity: CAPACITY, occupied: CAPACITY, available: 0 });
    });
  }

  it(`HTTP round: ${BURST} participants POST /events/:id/purchase at once → ${CAPACITY}×303 and ${BURST - CAPACITY}×409`, async () => {
    const eventId = await createTestEvent(t.db, { capacity: CAPACITY });
    const cookies = await Promise.all(
      Array.from({ length: BURST }, async (_, i) => (await createTestParticipant(t.db, `burst${i}-${eventId}@example.com`)).cookie),
    );
    const f = form({ cardNumber: '4000000000000001' });
    const responses = await Promise.all(
      cookies.map((cookie) =>
        t.app.inject({
          method: 'POST',
          url: `/events/${eventId}/purchase`,
          payload: f.payload,
          headers: { ...f.headers, cookie },
        }),
      ),
    );
    const codes = responses.map((r) => r.statusCode);
    expect(codes.filter((c) => c === 303)).toHaveLength(CAPACITY);
    expect(codes.filter((c) => c === 409)).toHaveLength(BURST - CAPACITY);
    for (const r of responses.filter((x) => x.statusCode === 409)) expect(r.body).toContain('Ingressos esgotados');
    expect(await occupiedInDb(eventId)).toBe(CAPACITY);
  });
});
