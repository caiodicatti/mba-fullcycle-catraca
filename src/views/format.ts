/**
 * Shared formatting helpers (money and dates). The product runs on a fixed -03:00 offset
 * (America/Sao_Paulo, no DST — decision D06).
 */

export const TZ_OFFSET = '-03:00';
const TZ_OFFSET_MS = -3 * 60 * 60 * 1000;

/** Integer cents → `R$ 1.234,56`. */
export function formatBRL(cents: number): string {
  const negative = cents < 0;
  const abs = Math.abs(Math.round(cents));
  const reais = Math.floor(abs / 100);
  const centavos = String(abs % 100).padStart(2, '0');
  const grouped = String(reais).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${negative ? '-' : ''}R$ ${grouped},${centavos}`;
}

/** Integer cents → form value `1234,56` (no currency symbol, no thousands separator). */
export function centsToInput(cents: number): string {
  return `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, '0')}`;
}

function shifted(date: Date): Date {
  return new Date(date.getTime() + TZ_OFFSET_MS);
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Date → `DD/MM/AAAA HH:MM` in -03:00. */
export function formatDateTimeBR(date: Date): string {
  const d = shifted(date);
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** Date → `YYYY-MM-DDTHH:MM` in -03:00 (value of an `<input type="datetime-local">`). */
export function toDatetimeLocal(date: Date): string {
  const d = shifted(date);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** Date → ISO 8601 with the -03:00 offset, e.g. `2027-01-05T20:00:00-03:00` (API format). */
export function toIsoWithOffset(date: Date): string {
  const d = shifted(date);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}${TZ_OFFSET}`;
}

/**
 * Parses `YYYY-MM-DDTHH:MM` (or `...:SS`) as -03:00 wall time. Returns null when the
 * format or the calendar date is invalid (e.g. `2027-02-30T10:00`).
 */
export function parseDatetimeLocal(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s = '00'] = m;
  const utcMs = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s));
  const check = new Date(utcMs);
  if (
    check.getUTCFullYear() !== Number(y) ||
    check.getUTCMonth() !== Number(mo) - 1 ||
    check.getUTCDate() !== Number(d) ||
    check.getUTCHours() !== Number(h) ||
    check.getUTCMinutes() !== Number(mi) ||
    check.getUTCSeconds() !== Number(s)
  ) {
    return null;
  }
  return new Date(utcMs - TZ_OFFSET_MS);
}
