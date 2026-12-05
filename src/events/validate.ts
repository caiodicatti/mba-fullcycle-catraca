import { field } from '../http.js';
import { parseDatetimeLocal } from '../views/format.js';

export const MSG_PAST_DATE = 'A data de início precisa estar no futuro';
export const MSG_INVALID_CAPACITY = 'A lotação deve ser um número inteiro maior ou igual a 1';
export const MSG_INVALID_PRICE = 'O preço deve ser maior que zero';
export const MSG_NAME_REQUIRED = 'Informe o nome do evento';
export const MSG_VENUE_REQUIRED = 'Informe o local do evento';
export const MSG_INVALID_DATE = 'Informe a data e hora de início no formato AAAA-MM-DDTHH:MM';
export const MSG_CAPACITY_TOO_LARGE = 'A lotação deve ser no máximo 100.000';
export const MSG_PRICE_TOO_LARGE = 'O preço deve ser no máximo R$ 1.000.000,00';

export const MAX_CAPACITY = 100_000;
export const MAX_PRICE_CENTS = 100_000_000;
const MAX_TEXT_LENGTH = 200;

/** Raw form values (strings), used to re-fill the form after a validation error. */
export interface EventFormValues {
  name: string;
  startsAt: string;
  venue: string;
  capacity: string;
  price: string;
}

export interface EventInput {
  name: string;
  startsAt: Date;
  venue: string;
  capacity: number;
  priceCents: number;
}

export type ParseResult =
  | { ok: true; value: EventInput; values: EventFormValues }
  | { ok: false; errors: string[]; values: EventFormValues };

/**
 * Price in reais → integer cents. Accepts `100`, `100,00`, `100.00`, `100,5`, `1.234,56`.
 * Returns null when the text is not a number in one of these formats.
 */
export function parsePriceToCents(raw: string): number | null {
  const s = raw.trim().replace(/^R\$\s*/i, '');
  let intPart: string;
  let decPart: string;
  let m: RegExpExecArray | null;
  if ((m = /^(\d{1,3}(?:\.\d{3})+)(?:,(\d{1,2}))?$/.exec(s))) {
    intPart = m[1].replace(/\./g, '');
    decPart = m[2] ?? '';
  } else if ((m = /^(\d+)(?:,(\d{1,2}))?$/.exec(s))) {
    intPart = m[1];
    decPart = m[2] ?? '';
  } else if ((m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(s))) {
    intPart = m[1];
    decPart = m[2] ?? '';
  } else {
    return null;
  }
  if (intPart.length > 12) return null;
  return Number(intPart) * 100 + Number(decPart.padEnd(2, '0'));
}

/** Capacity → positive integer, or null when it is not a plain integer >= 1. */
export function parseCapacity(raw: string): number | null {
  const s = raw.trim();
  if (!/^\d+$/.test(s) || s.length > 9) return null;
  const n = Number(s);
  return n >= 1 ? n : null;
}

/**
 * Validates the event form (create and edit share the same rules, R01).
 * `startsAt` is `YYYY-MM-DDTHH:MM` in -03:00 and must be after `now`.
 */
export function parseEventForm(body: unknown, now: Date = new Date()): ParseResult {
  const values: EventFormValues = {
    name: field(body, 'name').trim(),
    startsAt: field(body, 'startsAt').trim(),
    venue: field(body, 'venue').trim(),
    capacity: field(body, 'capacity').trim(),
    price: field(body, 'price').trim(),
  };
  const errors: string[] = [];

  if (!values.name) errors.push(MSG_NAME_REQUIRED);
  else if (values.name.length > MAX_TEXT_LENGTH) errors.push(`O nome deve ter no máximo ${MAX_TEXT_LENGTH} caracteres`);

  const startsAt = parseDatetimeLocal(values.startsAt);
  if (!startsAt) errors.push(MSG_INVALID_DATE);
  else if (startsAt.getTime() <= now.getTime()) errors.push(MSG_PAST_DATE);

  if (!values.venue) errors.push(MSG_VENUE_REQUIRED);
  else if (values.venue.length > MAX_TEXT_LENGTH) errors.push(`O local deve ter no máximo ${MAX_TEXT_LENGTH} caracteres`);

  const capacity = parseCapacity(values.capacity);
  if (capacity === null) errors.push(MSG_INVALID_CAPACITY);
  else if (capacity > MAX_CAPACITY) errors.push(MSG_CAPACITY_TOO_LARGE);

  const priceCents = parsePriceToCents(values.price);
  if (priceCents === null || priceCents <= 0) errors.push(MSG_INVALID_PRICE);
  else if (priceCents > MAX_PRICE_CENTS) errors.push(MSG_PRICE_TOO_LARGE);

  if (errors.length > 0) return { ok: false, errors, values };
  return {
    ok: true,
    values,
    value: { name: values.name, startsAt: startsAt!, venue: values.venue, capacity: capacity!, priceCents: priceCents! },
  };
}
