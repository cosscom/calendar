/**
 * Preferences use cases + the default-calendar resolution every create path
 * runs through.
 */

import {
  type CalendarId,
  type Result,
  type UserId,
  err,
  ok,
} from "@/server/shared";

import {
  type DomainError,
  type UserPreferences,
  emptyPreferences,
  invalidTimeZone,
  isValidTimeZone,
  noDefaultCalendar,
  withDefaultCalendar,
  withKeymap,
  withOnboarded,
  withTimeZones,
  withViewPreferences,
  type ViewPreferencesPatch,
} from "../domain";
import { loadOwnedCalendar } from "./calendars";
import { type SchedulingPorts } from "./ports";

/**
 * Preferences for the caller. A user with no row yet reads as empty rather
 * than missing — the app should never have to handle "not provisioned".
 */
export async function getPreferences(
  ports: SchedulingPorts,
  callerId: UserId,
): Promise<Result<UserPreferences, DomainError>> {
  const stored = await ports.preferences.find(callerId);
  return ok(stored ?? emptyPreferences(callerId));
}

/** Sets the default calendar, after checking it is one of the caller's. */
export async function setDefaultCalendar(
  ports: SchedulingPorts,
  callerId: UserId,
  calendarId: CalendarId,
): Promise<Result<UserPreferences, DomainError>> {
  const owned = await loadOwnedCalendar(ports, callerId, calendarId);
  if (!owned.ok) return owned;

  const current = await ports.preferences.find(callerId);
  const next = withDefaultCalendar(
    current ?? emptyPreferences(callerId),
    calendarId,
  );
  await ports.preferences.save(next);
  return ok(next);
}

/**
 * Sets the calendar's time-zone preferences: the zone the grid is drawn in
 * (`null` = the browser's own) and the extra zones shown beside the hour
 * axis. Every zone is checked against `Intl` before anything is written, so
 * a bad request changes nothing.
 */
export async function setTimeZones(
  ports: SchedulingPorts,
  callerId: UserId,
  displayTimeZone: string | null,
  secondaryTimeZones: readonly string[],
): Promise<Result<UserPreferences, DomainError>> {
  for (const zone of [displayTimeZone, ...secondaryTimeZones]) {
    if (zone !== null && !isValidTimeZone(zone)) return err(invalidTimeZone(zone));
  }

  const current = await ports.preferences.find(callerId);
  const next = withTimeZones(
    current ?? emptyPreferences(callerId),
    displayTimeZone,
    secondaryTimeZones,
  );
  await ports.preferences.save(next);
  return ok(next);
}

/**
 * Patches how the grid is shaped — week start, weekends, declined events.
 * The patch's values are already narrowed by the domain types; anything the
 * wire layer could not narrow is its job to reject before calling this.
 */
export async function setViewPreferences(
  ports: SchedulingPorts,
  callerId: UserId,
  patch: ViewPreferencesPatch,
): Promise<Result<UserPreferences, DomainError>> {
  const current = await ports.preferences.find(callerId);
  const next = withViewPreferences(current ?? emptyPreferences(callerId), patch);
  await ports.preferences.save(next);
  return ok(next);
}

/**
 * Replaces the keyboard overrides whole. Shape-capped in the domain
 * (`sanitizeKeymap`); the action vocabulary is the calendar component's,
 * so unknown ids are stored, not rejected.
 */
export async function setKeymap(
  ports: SchedulingPorts,
  callerId: UserId,
  keymap: Readonly<Record<string, string | null>>,
): Promise<Result<UserPreferences, DomainError>> {
  const current = await ports.preferences.find(callerId);
  const next = withKeymap(current ?? emptyPreferences(callerId), keymap);
  await ports.preferences.save(next);
  return ok(next);
}

/** Stamp first-run onboarding as done (or skipped). Idempotent. */
export async function markOnboarded(
  ports: SchedulingPorts,
  callerId: UserId,
  at: Date = new Date(),
): Promise<Result<UserPreferences, DomainError>> {
  const current = await ports.preferences.find(callerId);
  const next = withOnboarded(current ?? emptyPreferences(callerId), at);
  await ports.preferences.save(next);
  return ok(next);
}

/**
 * Where an event with no explicit calendar lands.
 *
 * Preferences first; the user's primary calendar as the fallback (PLAN.app.md
 * § Preferences). A stale `defaultCalendarId` — pointing at a deleted
 * calendar, or at someone else's — falls through to the primary calendar
 * rather than failing: the user asked to create an event, not to audit their
 * settings.
 */
export async function resolveDefaultCalendar(
  ports: SchedulingPorts,
  callerId: UserId,
): Promise<Result<CalendarId, DomainError>> {
  const prefs = await ports.preferences.find(callerId);

  if (prefs?.defaultCalendarId) {
    const owned = await loadOwnedCalendar(
      ports,
      callerId,
      prefs.defaultCalendarId,
    );
    if (owned.ok) return ok(owned.value.id);
  }

  const primary = await ports.calendars.findPrimaryByOwner(callerId);
  if (primary) return ok(primary.id);

  return err(noDefaultCalendar());
}
