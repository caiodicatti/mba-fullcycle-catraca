import { formatBRL, formatDateTimeBR } from '../../views/format.js';
import { escapeHtml } from '../../views/layout.js';
import { EVENT_STATUS_LABEL } from '../types.js';
import type { SectionContext } from './types.js';

/** Header + read-only data of the event. */
export function infoSection({ event }: SectionContext): string {
  return `<section id="info">
<h1 class="event-name">${escapeHtml(event.name)}</h1>
<p>Status: <span class="event-status">${EVENT_STATUS_LABEL[event.status]}</span></p>
<dl class="event-details">
  <dt>Data e hora</dt><dd class="event-starts-at">${escapeHtml(formatDateTimeBR(event.startsAt))}</dd>
  <dt>Local</dt><dd class="event-venue">${escapeHtml(event.venue)}</dd>
  <dt>Lotação</dt><dd><span class="event-capacity">${event.capacity}</span></dd>
  <dt>Preço</dt><dd><span class="event-price">${escapeHtml(formatBRL(event.priceCents))}</span></dd>
</dl>
</section>`;
}
