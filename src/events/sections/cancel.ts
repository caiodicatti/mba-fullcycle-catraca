import { escapeHtml } from '../../views/layout.js';
import type { SectionContext } from './types.js';

/**
 * F06 (R11): `<section id="cancel">`. Published → `#cancel-form` (irreversible action);
 * cancelled → notice only (no form); draft → nothing.
 */
export function cancelSection({ event }: SectionContext): string {
  if (event.status === 'cancelled') {
    return `<section id="cancel">
<h2>Cancelamento</h2>
<p class="notice event-cancelled">Evento cancelado. Os ingressos confirmados foram estornados e os pendentes cancelados; o evento não pode mais ser editado nem republicado.</p>
</section>`;
  }
  if (event.status !== 'published') return '';
  return `<section id="cancel">
<h2>Cancelar evento</h2>
<p>O cancelamento é imediato e irreversível: o evento sai da vitrine e da API, ingressos confirmados são estornados e pendentes são cancelados.</p>
<form method="post" action="/organizer/events/${escapeHtml(event.id)}/cancel" id="cancel-form" onsubmit="return confirm('Cancelar este evento? Esta ação não pode ser desfeita.');">
  <button type="submit">Cancelar evento</button>
</form>
</section>`;
}
