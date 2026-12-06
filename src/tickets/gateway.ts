import type { GatewayResult } from './types.js';

/** Simulated gateway delay ranges in ms (D05). Fast is 2–4 s and slow 31–39 s (inside the brief ranges 2–5 s / 30–40 s) to leave margin for the evaluator checks "confirmed within 5 s", "before 30 s" and "after 45 s" (D80). */
export const FAST_DELAY_MS = { min: 2000, max: 4000 } as const;
export const SLOW_DELAY_MS = { min: 31000, max: 39000 } as const;

export interface GatewayDecision {
  result: GatewayResult;
  delayMs: number;
}

/**
 * Simulated gateway, decided at purchase time by the card's last 4 digits:
 * 0001 approved/fast, 0002 declined/fast, 0003 approved/slow, 0004 declined/slow,
 * anything else declined/fast. The delay is multiplied by `scale` (GATEWAY_DELAY_SCALE, default 1).
 */
export function decideGateway(cardNumber: string, opts: { scale?: number; rng?: () => number } = {}): GatewayDecision {
  const scale = opts.scale ?? 1;
  const rng = opts.rng ?? Math.random;
  const last4 = cardNumber.slice(-4);
  let result: GatewayResult = 'declined';
  let range: { min: number; max: number } = FAST_DELAY_MS;
  switch (last4) {
    case '0001':
      result = 'approved';
      break;
    case '0003':
      result = 'approved';
      range = SLOW_DELAY_MS;
      break;
    case '0004':
      range = SLOW_DELAY_MS;
      break;
    default:
      break;
  }
  const base = range.min + rng() * (range.max - range.min);
  return { result, delayMs: Math.max(0, Math.round(base * scale)) };
}

/** A card number is valid when it has exactly 16 digits. */
export function isValidCardNumber(cardNumber: unknown): cardNumber is string {
  return typeof cardNumber === 'string' && /^\d{16}$/.test(cardNumber);
}
