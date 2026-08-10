/**
 * Per-user scheduling preferences. Lives in `scheduling` rather than
 * `identity` because it is a statement about calendars, not the account.
 */

import { type CalendarId, type UserId } from "@/server/shared";

export interface UserPreferences {
  readonly userId: UserId;
  /** `null` when the user has no calendars yet, or the default was deleted. */
  readonly defaultCalendarId: CalendarId | null;
  /** When first-run onboarding was finished (or skipped); null = not yet. */
  readonly onboardedAt: Date | null;
  /** IANA zone the calendar grid is drawn in; `null` = the browser's own. */
  readonly displayTimeZone: string | null;
  /** Extra IANA zones shown as gutter columns beside the main axis. */
  readonly secondaryTimeZones: readonly string[];
}

export const emptyPreferences = (userId: UserId): UserPreferences => ({
  userId,
  defaultCalendarId: null,
  onboardedAt: null,
  displayTimeZone: null,
  secondaryTimeZones: [],
});

export const withDefaultCalendar = (
  preferences: UserPreferences,
  calendarId: CalendarId | null,
): UserPreferences => ({ ...preferences, defaultCalendarId: calendarId });

/**
 * A string `Intl` accepts as a time zone — the same authority the calendar
 * uses to render one, so "valid here" and "renderable there" cannot drift.
 */
export const isValidTimeZone = (zone: string): boolean => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};

/** Replaces both zone preferences whole — a partial update of a pair of
 * fields the UI always edits together would invite drift. Deduplicates the
 * secondary list; validation is the use case's job (it can report which
 * zone was bad). */
export const withTimeZones = (
  preferences: UserPreferences,
  displayTimeZone: string | null,
  secondaryTimeZones: readonly string[],
): UserPreferences => ({
  ...preferences,
  displayTimeZone,
  secondaryTimeZones: [...new Set(secondaryTimeZones)],
});

/** Idempotent: the first completion wins, a replay never moves the stamp. */
export const withOnboarded = (
  preferences: UserPreferences,
  at: Date,
): UserPreferences =>
  preferences.onboardedAt ? preferences : { ...preferences, onboardedAt: at };
