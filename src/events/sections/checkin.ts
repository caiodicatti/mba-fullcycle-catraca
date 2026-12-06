import { escapeHtml } from '../../views/layout.js';
import type { SectionContext } from './types.js';

/**
 * F05 check-in section (R04, R10): `#checkin-form` (field `code`) shown for every event status
 * (in a cancelled event the R10 list answers `Evento cancelado`), plus the result of the last
 * attempt in `<p id="checkin-result">`.
 */
export function checkinSection({ event, checkinResult }: SectionContext): string {
  const result = checkinResult ? `\n<p id="checkin-result">${escapeHtml(checkinResult)}</p>` : '';
  return `<section id="checkin">
<h2>Check-in</h2>${result}
<form method="post" action="/organizer/events/${escapeHtml(event.id)}/checkin" id="checkin-form">
  <label>Código do ingresso <input type="text" name="code" required autocomplete="off"></label>
  <button type="submit">Validar ingresso</button>
</form>
</section>`;
}
