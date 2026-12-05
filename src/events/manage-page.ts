import { escapeHtml, layout } from '../views/layout.js';
import { cancelSection } from './sections/cancel.js';
import { checkinSection } from './sections/checkin.js';
import { editSection } from './sections/edit.js';
import { errorList } from './sections/form.js';
import { infoSection } from './sections/info.js';
import { panelSection } from './sections/panel.js';
import { publishSection } from './sections/publish.js';
import type { Section, SectionContext } from './sections/types.js';

export type { SectionContext } from './sections/types.js';

/** Management page sections, in display order. Each one lives in its own file (src/events/sections/). */
const SECTIONS: Section[] = [infoSection, panelSection, checkinSection, editSection, publishSection, cancelSection];

/** Full HTML of the management page `GET /organizer/events/:id` (R04). */
export async function renderManagePage(ctx: SectionContext): Promise<string> {
  const parts = await Promise.all(SECTIONS.map((section) => section(ctx)));
  const notice = ctx.message ? `<p class="notice">${escapeHtml(ctx.message)}</p>` : '';
  const body = `<p><a href="/organizer/events">&larr; Meus eventos</a></p>
${notice}
${errorList(ctx.errors)}
${parts.filter((p) => p !== '').join('\n')}`;
  return layout(ctx.event.name, body, ctx.user);
}
