/**
 * The anti-corruption layer's output vocabulary: provider payloads never leave
 * `infra/` — adapters map them into these shapes at the boundary. All-day ends
 * are exclusive, matching the shared time vocabulary.
 */

import type { DateOnly, Instant } from "@/server/shared";

export interface ExternalCalendar {
  readonly externalId: string;
  readonly name: string;
  readonly isPrimary: boolean;
  readonly canWrite: boolean;
}

export type ExternalWhen =
  | { readonly allDay: false; readonly start: Instant; readonly end: Instant }
  | { readonly allDay: true; readonly start: DateOnly; readonly end: DateOnly };

export interface ExternalEvent {
  readonly externalId: string;
  readonly etag: string | null;
  readonly title: string;
  readonly description: string | null;
  readonly when: ExternalWhen;
}

/** Deletes carry only the id — all a cancelled Google event reliably has. */
export type ExternalChange =
  | { readonly kind: "upsert"; readonly event: ExternalEvent }
  | { readonly kind: "delete"; readonly externalId: string };
