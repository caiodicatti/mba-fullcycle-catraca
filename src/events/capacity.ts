import type { DbClient } from '../db.js';
import { countOccupied } from '../tickets/seats.js';
import { MSG_INVALID_CAPACITY } from './validate.js';

export const MSG_CAPACITY_BELOW_OCCUPIED = 'A lotação não pode ser menor que as vagas ocupadas';

/**
 * Hook called by the edit flow (R03) inside the transaction that already holds
 * `SELECT ... FOR UPDATE` on the event row (so no purchase can slip in between the count and
 * the update — `createPurchase` takes the same lock). Returns an error message (→ 422) or null.
 *
 * - `newCapacity` must be an integer >= 1.
 * - `newCapacity` must be >= occupied seats (pending + confirmed, R05).
 */
export async function assertCapacityAllowed(
  tx: DbClient,
  eventId: string,
  newCapacity: number,
): Promise<string | null> {
  if (!Number.isInteger(newCapacity) || newCapacity < 1) return MSG_INVALID_CAPACITY;
  const occupied = await countOccupied(tx, eventId);
  if (newCapacity < occupied) return MSG_CAPACITY_BELOW_OCCUPIED;
  return null;
}
