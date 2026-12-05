import { describe, expect, it } from 'vitest';
import {
  MSG_CAPACITY_TOO_LARGE,
  MSG_INVALID_CAPACITY,
  MSG_INVALID_DATE,
  MSG_INVALID_PRICE,
  MSG_NAME_REQUIRED,
  MSG_PAST_DATE,
  MSG_VENUE_REQUIRED,
  parseCapacity,
  parseEventForm,
  parsePriceToCents,
} from '../src/events/validate.js';

const NOW = new Date('2027-01-01T12:00:00-03:00');
const VALID = { name: 'Show', startsAt: '2027-02-01T20:00', venue: 'Bar', capacity: '100', price: '100,00' };

function errorsOf(fields: Record<string, string>): string[] {
  const r = parseEventForm(fields, NOW);
  return r.ok ? [] : r.errors;
}

describe('parsePriceToCents', () => {
  it.each([
    ['100', 10000],
    ['100,00', 10000],
    ['100.00', 10000],
    ['100,5', 10050],
    ['1.234,56', 123456],
    ['1.234.567', 123456700],
    [' 150,00 ', 15000],
    ['R$ 99,90', 9990],
    ['0', 0],
    ['0,01', 1],
  ])('%o → %i', (raw, cents) => {
    expect(parsePriceToCents(raw)).toBe(cents);
  });

  it.each(['', 'abc', '-10', '10,999', '1,234.56', '10.', ',50', '1e3'])('rejects %o', (raw) => {
    expect(parsePriceToCents(raw)).toBeNull();
  });
});

describe('parseCapacity', () => {
  it.each([
    ['1', 1],
    ['100', 100],
    [' 3 ', 3],
  ])('%o → %i', (raw, n) => expect(parseCapacity(raw)).toBe(n));

  it.each(['0', '-1', '1.5', '1,5', 'abc', '', '1e2', '9999999999'])('rejects %o', (raw) => {
    expect(parseCapacity(raw)).toBeNull();
  });
});

describe('parseEventForm (R01)', () => {
  it('accepts a valid form and returns normalized values', () => {
    const r = parseEventForm({ ...VALID, name: '  Show  ' }, NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toEqual({
      name: 'Show',
      startsAt: new Date('2027-02-01T23:00:00.000Z'),
      venue: 'Bar',
      capacity: 100,
      priceCents: 10000,
    });
  });

  it('rejects a start date in the past or equal to now', () => {
    expect(errorsOf({ ...VALID, startsAt: '2026-12-31T20:00' })).toEqual([MSG_PAST_DATE]);
    expect(errorsOf({ ...VALID, startsAt: '2027-01-01T12:00' })).toEqual([MSG_PAST_DATE]);
    expect(errorsOf({ ...VALID, startsAt: '2027-01-01T12:01' })).toEqual([]);
  });

  it('rejects capacity < 1 or non-integer', () => {
    for (const capacity of ['0', '-5', '1.5', 'x', '']) {
      expect(errorsOf({ ...VALID, capacity }), capacity).toEqual([MSG_INVALID_CAPACITY]);
    }
    expect(errorsOf({ ...VALID, capacity: '100001' })).toEqual([MSG_CAPACITY_TOO_LARGE]);
  });

  it('rejects price <= 0 or not a number', () => {
    for (const price of ['0', '0,00', '-1', 'abc', '']) {
      expect(errorsOf({ ...VALID, price }), price).toEqual([MSG_INVALID_PRICE]);
    }
  });

  it('rejects missing fields', () => {
    expect(errorsOf({ ...VALID, name: '   ' })).toEqual([MSG_NAME_REQUIRED]);
    expect(errorsOf({ ...VALID, venue: '' })).toEqual([MSG_VENUE_REQUIRED]);
    expect(errorsOf({ ...VALID, startsAt: '' })).toEqual([MSG_INVALID_DATE]);
    expect(errorsOf({})).toEqual([
      MSG_NAME_REQUIRED,
      MSG_INVALID_DATE,
      MSG_VENUE_REQUIRED,
      MSG_INVALID_CAPACITY,
      MSG_INVALID_PRICE,
    ]);
  });

  it('keeps the raw values to re-fill the form', () => {
    const r = parseEventForm({ ...VALID, capacity: '0' }, NOW);
    expect(r.values).toEqual({ ...VALID, capacity: '0' });
  });
});
