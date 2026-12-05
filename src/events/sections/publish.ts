import { escapeHtml } from '../../views/layout.js';
import type { SectionContext } from './types.js';

/** `#publish-form` (R02) — only for drafts. */
export function publishSection({ event }: SectionContext): string {
  if (event.status !== 'draft') return '';
  return `<section id="publish">
<h2>Publicar</h2>
<p>O evento está em rascunho e não aparece na vitrine.</p>
<form method="post" action="/organizer/events/${escapeHtml(event.id)}/publish" id="publish-form">
  <button type="submit">Publicar evento</button>
</form>
</section>`;
}
