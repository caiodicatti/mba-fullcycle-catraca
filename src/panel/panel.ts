import type { Queryable } from '../events/repo.js';

/** Event panel numbers (R12). */
export interface Panel {
  confirmed: number;
  pending: number;
  checkins: number;
  available: number;
  revenueCents: number;
  refunded: number;
}

/**
 * Panel of an event, computed from `tickets` (F07). Rendered by `src/events/sections/panel.ts`.
 */
export async function getPanel(_db: Queryable, _eventId: string): Promise<Panel> {
  // F07 implementa aqui
  throw new Error('getPanel: not implemented (F07)');
}
