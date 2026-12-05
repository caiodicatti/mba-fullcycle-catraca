import type { DbClient } from '../db.js';
import { MSG_INVALID_CAPACITY } from './validate.js';

export const MSG_CAPACITY_BELOW_OCCUPIED = 'A lotação não pode ser menor que as vagas ocupadas';

/**
 * Hook called by the edit flow (R03) inside the transaction that already holds
 * `SELECT ... FOR UPDATE` on the event row. Returns an error message (→ 422) or null.
 *
 * F02: only `newCapacity >= 1` (there are no tickets yet).
 * F03: add the occupied-seats check (pending + confirmed) and return
 * `MSG_CAPACITY_BELOW_OCCUPIED` when `newCapacity < occupied`.
 */
export async function assertCapacityAllowed(
  _tx: DbClient,
  _eventId: string,
  newCapacity: number,
): Promise<string | null> {
  if (!Number.isInteger(newCapacity) || newCapacity < 1) return MSG_INVALID_CAPACITY;
  return null;
}
