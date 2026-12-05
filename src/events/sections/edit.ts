import { centsToInput, toDatetimeLocal } from '../../views/format.js';
import { escapeHtml } from '../../views/layout.js';
import { errorList, eventFormFields } from './form.js';
import type { SectionContext } from './types.js';

/** `#edit-form` (R03) — not shown for cancelled events. */
export function editSection({ event, editErrors, editValues }: SectionContext): string {
  if (event.status === 'cancelled') return '';
  const values = editValues ?? {
    name: event.name,
    startsAt: toDatetimeLocal(event.startsAt),
    venue: event.venue,
    capacity: String(event.capacity),
    price: centsToInput(event.priceCents),
  };
  return `<section id="edit">
<h2>Editar evento</h2>
${errorList(editErrors)}
<form method="post" action="/organizer/events/${escapeHtml(event.id)}" id="edit-form">
${eventFormFields(values)}
  <button type="submit">Salvar alterações</button>
</form>
</section>`;
}
