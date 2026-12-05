import { describe, expect, it } from 'vitest';
import {
  centsToInput,
  formatBRL,
  formatDateTimeBR,
  parseDatetimeLocal,
  toDatetimeLocal,
  toIsoWithOffset,
} from '../src/views/format.js';

describe('formatBRL', () => {
  it.each([
    [10000, 'R$ 100,00'],
    [15000, 'R$ 150,00'],
    [123456, 'R$ 1.234,56'],
    [5, 'R$ 0,05'],
    [0, 'R$ 0,00'],
    [100000000, 'R$ 1.000.000,00'],
    [-35000, '-R$ 350,00'],
  ])('%i → %s', (cents, expected) => {
    expect(formatBRL(cents)).toBe(expected);
  });

  it('centsToInput gives a value accepted back by the form', () => {
    expect(centsToInput(123456)).toBe('1234,56');
    expect(centsToInput(10005)).toBe('100,05');
  });
});

describe('dates in -03:00', () => {
  it('parses datetime-local as -03:00', () => {
    expect(parseDatetimeLocal('2027-01-05T20:00')?.toISOString()).toBe('2027-01-05T23:00:00.000Z');
    expect(parseDatetimeLocal('2027-01-05T20:00:30')?.toISOString()).toBe('2027-01-05T23:00:30.000Z');
    expect(parseDatetimeLocal('2027-12-31T22:30')?.toISOString()).toBe('2028-01-01T01:30:00.000Z');
  });

  it.each(['', 'amanhã', '2027-01-05', '2027-01-05 20:00', '2027-02-30T10:00', '2027-13-01T10:00', '2027-01-05T25:00'])(
    'rejects %o',
    (value) => {
      expect(parseDatetimeLocal(value)).toBeNull();
    },
  );

  it('formats back in -03:00', () => {
    const d = new Date('2028-01-01T01:30:00.000Z');
    expect(toDatetimeLocal(d)).toBe('2027-12-31T22:30');
    expect(formatDateTimeBR(d)).toBe('31/12/2027 22:30');
    expect(toIsoWithOffset(d)).toBe('2027-12-31T22:30:00-03:00');
  });
});
