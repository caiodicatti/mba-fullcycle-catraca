import { describe, expect, it } from 'vitest';
import { decideGateway, FAST_DELAY_MS, isValidCardNumber, SLOW_DELAY_MS } from '../src/tickets/gateway.js';

const card = (last4: string) => `400000000000${last4}`;

describe('simulated gateway (brief: card endings)', () => {
  it.each([
    ['0001', 'approved', FAST_DELAY_MS],
    ['0002', 'declined', FAST_DELAY_MS],
    ['0003', 'approved', SLOW_DELAY_MS],
    ['0004', 'declined', SLOW_DELAY_MS],
    ['0009', 'declined', FAST_DELAY_MS],
    ['1234', 'declined', FAST_DELAY_MS],
    ['0000', 'declined', FAST_DELAY_MS],
  ] as const)('final %s → %s within the expected range', (last4, result, range) => {
    for (const r of [0, 0.5, 0.999999]) {
      const d = decideGateway(card(last4), { rng: () => r });
      expect(d.result).toBe(result);
      expect(d.delayMs).toBeGreaterThanOrEqual(range.min);
      expect(d.delayMs).toBeLessThanOrEqual(range.max);
    }
  });

  it('fast answers are 2–4.5 s (fits "confirmed within 5 s" with the 200 ms tick) and slow ones 30–40 s', () => {
    expect(FAST_DELAY_MS).toEqual({ min: 2000, max: 4500 });
    expect(SLOW_DELAY_MS).toEqual({ min: 30000, max: 40000 });
  });

  it('default scale is 1; GATEWAY_DELAY_SCALE multiplies the delay', () => {
    expect(decideGateway(card('0001'), { rng: () => 0 }).delayMs).toBe(2000);
    expect(decideGateway(card('0003'), { rng: () => 1 }).delayMs).toBe(40000);
    expect(decideGateway(card('0001'), { rng: () => 0, scale: 0.01 }).delayMs).toBe(20);
    expect(decideGateway(card('0004'), { rng: () => 0, scale: 0.01 }).delayMs).toBe(300);
    expect(decideGateway(card('0001'), { rng: () => 0, scale: 0 }).delayMs).toBe(0);
  });

  it('random delays stay inside the range', () => {
    for (let i = 0; i < 500; i++) {
      const fast = decideGateway(card('0001')).delayMs;
      const slow = decideGateway(card('0003')).delayMs;
      expect(fast).toBeGreaterThanOrEqual(2000);
      expect(fast).toBeLessThanOrEqual(4500);
      expect(slow).toBeGreaterThanOrEqual(30000);
      expect(slow).toBeLessThanOrEqual(40000);
    }
  });
});

describe('card number validation (16 digits)', () => {
  it.each(['4000000000000001', '0000000000000000'])('%s is valid', (c) => expect(isValidCardNumber(c)).toBe(true));
  it.each(['123', '400000000000000', '40000000000000011', '400000000000000A', '4000 0000 0000 0001', '', ' 4000000000000001'])(
    '%j is invalid',
    (c) => expect(isValidCardNumber(c)).toBe(false),
  );
  it('non-strings are invalid', () => {
    expect(isValidCardNumber(4000000000000001)).toBe(false);
    expect(isValidCardNumber(undefined)).toBe(false);
  });
});
