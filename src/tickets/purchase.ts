import { randomBytes, randomInt } from 'node:crypto';
import { loadConfig } from '../config.js';
import { type Db, withTx } from '../db.js';
import { decideGateway, isValidCardNumber } from './gateway.js';
import { countOccupied } from './seats.js';
import { TICKET_COLUMNS, type Ticket, type TicketChannel, type TicketRow, toTicket } from './types.js';

export interface PurchaseInput {
  eventId: string;
  cardNumber: string;
  buyerEmail: string;
  /** Participant account (web channel); null/undefined for partner (API) purchases. */
  userId?: number | null;
  channel: TicketChannel;
}

export type PurchaseError = 'invalid_card' | 'event_not_available' | 'sold_out';

export type PurchaseResult = { ok: true; ticket: Ticket } | { ok: false; error: PurchaseError };

export interface PurchaseOptions {
  /** GATEWAY_DELAY_SCALE; defaults to the env config (1 in the default mode). */
  delayScale?: number;
  /** Random source for the gateway delay (tests). */
  rng?: () => number;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const BASE36 = '0123456789abcdefghijklmnopqrstuvwxyz';

/** 8-character ticket code (unambiguous alphabet, no 0/O/1/I). */
export function newTicketCode(): string {
  let s = '';
  for (let i = 0; i < 8; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return s;
}

/** `tkt_` + 10 random base36 characters. */
export function newTicketId(): string {
  let s = '';
  for (const b of randomBytes(10)) s += BASE36[b % 36];
  return `tkt_${s}`;
}

/**
 * Creates one ticket (R06, R07). The only way to buy — used by the storefront (F03) and the
 * partner API (F04).
 *
 * 1. Card must have exactly 16 digits → else `invalid_card` (nothing is created).
 * 2. In one transaction: `SELECT ... FROM events WHERE id=$1 FOR UPDATE` serializes every
 *    purchase (and capacity edit / cancellation) of the event; not published → `event_not_available`.
 * 3. Counts pending + confirmed; `>= capacity` → `sold_out`.
 * 4. Inserts the `pending` ticket with the current price (R03) and the simulated gateway's
 *    durable answer (`gateway_result`, `gateway_respond_at`), applied later by the worker.
 */
export async function createPurchase(db: Db, input: PurchaseInput, opts: PurchaseOptions = {}): Promise<PurchaseResult> {
  if (!isValidCardNumber(input.cardNumber)) return { ok: false, error: 'invalid_card' };
  const gateway = decideGateway(input.cardNumber, {
    scale: opts.delayScale ?? loadConfig().gatewayDelayScale,
    rng: opts.rng,
  });

  return withTx(db, async (tx): Promise<PurchaseResult> => {
    const { rows: events } = await tx.query<{ capacity: number; price_cents: number; status: string }>(
      'SELECT capacity, price_cents, status FROM events WHERE id = $1 FOR UPDATE',
      [input.eventId],
    );
    const event = events[0];
    if (!event || event.status !== 'published') return { ok: false, error: 'event_not_available' };

    const occupied = await countOccupied(tx, input.eventId);
    if (occupied >= event.capacity) return { ok: false, error: 'sold_out' };

    // ON CONFLICT DO NOTHING: a (very unlikely) id/code collision just retries with new values
    // without aborting the transaction.
    for (let attempt = 0; attempt < 10; attempt++) {
      const { rows } = await tx.query<TicketRow>(
        `INSERT INTO tickets (id, event_id, user_id, buyer_email, channel, code, status, price_cents,
                              card_last4, gateway_result, gateway_respond_at)
         VALUES ($1, $2, $3, $4, $5, $6, 'pending', $7, $8, $9,
                 clock_timestamp() + ($10::double precision * interval '1 millisecond'))
         ON CONFLICT DO NOTHING
         RETURNING ${TICKET_COLUMNS}`,
        [
          newTicketId(),
          input.eventId,
          input.userId ?? null,
          input.buyerEmail,
          input.channel,
          newTicketCode(),
          event.price_cents,
          input.cardNumber.slice(-4),
          gateway.result,
          gateway.delayMs,
        ],
      );
      if (rows[0]) return { ok: true, ticket: toTicket(rows[0]) };
    }
    throw new Error('could not generate a unique ticket id/code');
  });
}
