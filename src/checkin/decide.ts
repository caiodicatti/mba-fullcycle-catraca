import type { Event } from '../events/types.js';
import type { Ticket } from '../tickets/types.js';

/** Check-in messages (R10, PRD §2.5), in precedence order. */
export const MSG_CHECKIN_INVALID = 'Ingresso inválido para este evento';
export const MSG_CHECKIN_EVENT_CANCELLED = 'Evento cancelado';
export const MSG_CHECKIN_NOT_CONFIRMED = 'Ingresso não confirmado';
export const MSG_CHECKIN_ALREADY_USED = 'Ingresso já utilizado';
export const MSG_CHECKIN_ALLOWED = 'Entrada liberada';

export type CheckinOutcome = 'invalid' | 'event_cancelled' | 'not_confirmed' | 'already_used' | 'allowed';

export const CHECKIN_MESSAGE: Record<CheckinOutcome, string> = {
  invalid: MSG_CHECKIN_INVALID,
  event_cancelled: MSG_CHECKIN_EVENT_CANCELLED,
  not_confirmed: MSG_CHECKIN_NOT_CONFIRMED,
  already_used: MSG_CHECKIN_ALREADY_USED,
  allowed: MSG_CHECKIN_ALLOWED,
};

export interface CheckinDecision {
  outcome: CheckinOutcome;
  message: string;
}

/**
 * Pure R10 decision: the FIRST true situation, in this exact order, defines the message.
 * 1. code unknown or from another event → invalid
 * 2. event cancelled → "Evento cancelado"
 * 3. ticket not confirmed → "Ingresso não confirmado"
 * 4. ticket already checked in → "Ingresso já utilizado"
 * 5. otherwise → "Entrada liberada" (caller records `checked_in_at`)
 */
export function decideCheckin(input: {
  event: Pick<Event, 'id' | 'status'>;
  ticket: Pick<Ticket, 'eventId' | 'status' | 'checkedInAt'> | null;
}): CheckinDecision {
  const { event, ticket } = input;
  let outcome: CheckinOutcome;
  if (!ticket || ticket.eventId !== event.id) outcome = 'invalid';
  else if (event.status === 'cancelled') outcome = 'event_cancelled';
  else if (ticket.status !== 'confirmed') outcome = 'not_confirmed';
  else if (ticket.checkedInAt) outcome = 'already_used';
  else outcome = 'allowed';
  return { outcome, message: CHECKIN_MESSAGE[outcome] };
}
