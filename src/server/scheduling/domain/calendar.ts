/**
 * `Calendar` — a user-owned collection of events.
 *
 * The colour is the same palette key the component uses
 * (`packages/kloq/src/lib/calendar-types.ts`), not a hex value: the component
 * resolves the key to coss theme tokens, so storing a hex here would mean
 * inventing a second, divergent notion of "blue".
 */

import { type CalendarId, type Result, type UserId, ok, err } from "@/server/shared";

import {
  type DomainError,
  calendarNotOwned,
  invalidTitle,
  unsupportedCalendarKind,
} from "./errors";

/** The component's palette keys, mirrored exactly. */
export const CALENDAR_COLORS = [
  "blue",
  "violet",
  "emerald",
  "amber",
  "rose",
] as const;

export type CalendarColor = (typeof CALENDAR_COLORS)[number];

export const isCalendarColor = (value: string): value is CalendarColor =>
  (CALENDAR_COLORS as readonly string[]).includes(value);

/**
 * `native` is a kloq-owned calendar — the user's own events, ours to write.
 * `mirrored` is a calendar that shadows an external one; milestone 3 creates
 * those (through `sync`'s `applyExternalChanges`, never through a use case
 * here), which is why `createCalendar` below refuses the kind.
 */
export type CalendarKind = "native" | "mirrored";

export interface Calendar {
  readonly id: CalendarId;
  readonly ownerId: UserId;
  readonly name: string;
  readonly color: CalendarColor;
  readonly kind: CalendarKind;
  /**
   * The one calendar first-run provisioning created for this user.
   *
   * Distinct from `kind`, which says who *owns* the events: every calendar a
   * user makes by hand is `native` too, and they may have as many as they
   * like. Exactly one of them is primary — it is the fallback when preferences
   * name no default, and it cannot be created twice (the storage layer holds a
   * unique index on it; see `infra/schema.ts`).
   */
  readonly isPrimary: boolean;
}

/** The colour a freshly provisioned user's calendar gets. */
export const DEFAULT_CALENDAR_COLOR: CalendarColor = "blue";

/** The name a freshly provisioned user's calendar gets. */
export const DEFAULT_CALENDAR_NAME = "Calendar";

export interface NewCalendarInput {
  readonly id: CalendarId;
  readonly ownerId: UserId;
  readonly name: string;
  readonly color?: CalendarColor;
  readonly kind?: CalendarKind;
  /**
   * Only first-run provisioning passes `true`. Every other caller —
   * `createCalendar` included — gets a secondary calendar, because the primary
   * one is the user's and is made exactly once.
   */
  readonly isPrimary?: boolean;
}

/** Names are trimmed and must survive the trim. */
export function makeCalendar(
  input: NewCalendarInput,
): Result<Calendar, DomainError> {
  const kind = input.kind ?? "native";
  if (kind !== "native") return err(unsupportedCalendarKind(kind));

  const name = input.name.trim();
  if (name.length === 0) return err(invalidTitle());

  return ok({
    id: input.id,
    ownerId: input.ownerId,
    name,
    color: input.color ?? DEFAULT_CALENDAR_COLOR,
    kind,
    isPrimary: input.isPrimary ?? false,
  });
}

/**
 * Only `sync`'s application service constructs these — `createCalendar`
 * refuses the kind so users cannot.
 */
export function makeMirroredCalendar(input: {
  readonly id: CalendarId;
  readonly ownerId: UserId;
  readonly name: string;
  readonly color: CalendarColor;
}): Result<Calendar, DomainError> {
  const name = input.name.trim();
  if (name.length === 0) return err(invalidTitle());

  return ok({
    id: input.id,
    ownerId: input.ownerId,
    name,
    color: input.color,
    kind: "mirrored",
    isPrimary: false,
  });
}

export function renameCalendar(
  calendar: Calendar,
  name: string,
): Result<Calendar, DomainError> {
  const trimmed = name.trim();
  if (trimmed.length === 0) return err(invalidTitle());
  return ok({ ...calendar, name: trimmed });
}

/**
 * The ownership check every use case runs before it lets a caller near a
 * calendar. Pure, so it is testable without a repository and impossible to
 * forget in the layer that matters.
 */
export function assertOwnsCalendar(
  calendar: Calendar,
  callerId: UserId,
): Result<Calendar, DomainError> {
  return calendar.ownerId === callerId
    ? ok(calendar)
    : err(calendarNotOwned(calendar.id));
}
