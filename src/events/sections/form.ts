import { escapeHtml } from '../../views/layout.js';
import type { EventFormValues } from '../validate.js';

/** Inputs shared by the create (`/organizer/events/new`) and edit (`#edit-form`) forms. */
export function eventFormFields(v: Partial<EventFormValues>): string {
  return `  <label>Nome <input type="text" name="name" required maxlength="200" value="${escapeHtml(v.name ?? '')}"></label>
  <label>Data e hora de início <input type="datetime-local" name="startsAt" required value="${escapeHtml(v.startsAt ?? '')}"></label>
  <label>Local <input type="text" name="venue" required maxlength="200" value="${escapeHtml(v.venue ?? '')}"></label>
  <label>Lotação <input type="number" name="capacity" required min="1" step="1" value="${escapeHtml(v.capacity ?? '')}"></label>
  <label>Preço (R$) <input type="text" name="price" required inputmode="decimal" placeholder="100,00" value="${escapeHtml(v.price ?? '')}"></label>`;
}

export function errorList(errors: string[] | undefined): string {
  return (errors ?? []).map((e) => `<p class="error">${escapeHtml(e)}</p>`).join('\n');
}
