import { getPanel } from '../../panel/panel.js';
import { formatBRL } from '../../views/format.js';
import { escapeHtml } from '../../views/layout.js';
import type { SectionContext } from './types.js';

/** `<section id="panel">` with the event counters (R12, PRD §2.4), computed fresh from `tickets`. */
export async function panelSection({ event, db }: SectionContext): Promise<string> {
  const p = await getPanel(db, event.id);
  return `<section id="panel">
<h2>Painel</h2>
<ul>
  <li>Confirmados: <span id="panel-confirmed">${p.confirmed}</span></li>
  <li>Pendentes: <span id="panel-pending">${p.pending}</span></li>
  <li>Check-ins: <span id="panel-checkins">${p.checkins}</span></li>
  <li>Vagas disponíveis: <span id="panel-available">${p.available}</span></li>
  <li>Receita: <span id="panel-revenue">${escapeHtml(formatBRL(p.revenueCents))}</span></li>
  <li>Estornados: <span id="panel-refunded">${p.refunded}</span></li>
</ul>
</section>`;
}
