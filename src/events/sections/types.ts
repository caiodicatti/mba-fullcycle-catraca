import type { User } from '../../auth/types.js';
import type { Db } from '../../db.js';
import type { Event } from '../types.js';
import type { EventFormValues } from '../validate.js';

/** Everything a management-page section may need. Sections must escape what they print. */
export interface SectionContext {
  event: Event;
  user: User;
  db: Db;
  /** Page-level notice (e.g. after a successful action). */
  message?: string;
  /** Page-level errors (e.g. 409 on publish), rendered above the sections. */
  errors?: string[];
  /** Validation errors of the edit form (rendered inside `#edit-form`'s section). */
  editErrors?: string[];
  /** Raw values to re-fill `#edit-form` after a validation error. */
  editValues?: EventFormValues;
  /** Result message of the last check-in attempt (F05 renders it in `#checkin-result`). */
  checkinResult?: string;
}

export type Section = (ctx: SectionContext) => string | Promise<string>;
