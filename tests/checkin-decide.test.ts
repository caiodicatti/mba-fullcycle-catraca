import { describe, expect, it } from 'vitest';
import { decideCheckin } from '../src/checkin/decide.js';
import type { EventStatus } from '../src/events/types.js';
import type { TicketStatus } from '../src/tickets/types.js';

const EV = 'evt_aaaaaaaaaa';
const OTHER = 'evt_bbbbbbbbbb';

function decide(
  eventStatus: EventStatus,
  ticket: { eventId?: string; status?: TicketStatus; checkedInAt?: Date | null } | null,
) {
  return decideCheckin({
    event: { id: EV, status: eventStatus },
    ticket: ticket ? { eventId: ticket.eventId ?? EV, status: ticket.status ?? 'confirmed', checkedInAt: ticket.checkedInAt ?? null } : null,
  }).message;
}

const STATUSES: TicketStatus[] = ['pending', 'confirmed', 'declined', 'cancelled', 'refunded'];

describe('decideCheckin (R10 precedence)', () => {
  it('1. unknown code or code of another event → invalid, regardless of anything else', () => {
    for (const es of ['published', 'cancelled'] as EventStatus[]) {
      expect(decide(es, null)).toBe('Ingresso inválido para este evento');
      for (const s of STATUSES) {
        for (const c of [null, new Date()]) {
          expect(decide(es, { eventId: OTHER, status: s, checkedInAt: c })).toBe('Ingresso inválido para este evento');
        }
      }
    }
  });

  it('2. cancelled event → "Evento cancelado" for every ticket of the event (refunded, cancelled, confirmed, checked-in)', () => {
    for (const s of STATUSES) {
      for (const c of [null, new Date()]) {
        expect(decide('cancelled', { status: s, checkedInAt: c })).toBe('Evento cancelado');
      }
    }
    expect(decide('cancelled', { status: 'refunded' })).toBe('Evento cancelado');
  });

  it('3. ticket not confirmed → "Ingresso não confirmado"', () => {
    for (const s of ['pending', 'declined', 'cancelled', 'refunded'] as TicketStatus[]) {
      expect(decide('published', { status: s })).toBe('Ingresso não confirmado');
      expect(decide('published', { status: s, checkedInAt: new Date() })).toBe('Ingresso não confirmado');
    }
  });

  it('4. confirmed + checked-in → "Ingresso já utilizado"', () => {
    expect(decide('published', { status: 'confirmed', checkedInAt: new Date() })).toBe('Ingresso já utilizado');
  });

  it('5. confirmed, not checked-in, active event → "Entrada liberada"', () => {
    const d = decideCheckin({ event: { id: EV, status: 'published' }, ticket: { eventId: EV, status: 'confirmed', checkedInAt: null } });
    expect(d).toEqual({ outcome: 'allowed', message: 'Entrada liberada' });
  });
});
