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
}

export const emptyPreferences = (userId: UserId): UserPreferences => ({
  userId,
  defaultCalendarId: null,
  onboardedAt: null,
});

export const withDefaultCalendar = (
  preferences: UserPreferences,
  calendarId: CalendarId | null,
): UserPreferences => ({ ...preferences, defaultCalendarId: calendarId });

/** Idempotent: the first completion wins, a replay never moves the stamp. */
export const withOnboarded = (
  preferences: UserPreferences,
  at: Date,
): UserPreferences =>
  preferences.onboardedAt ? preferences : { ...preferences, onboardedAt: at };
