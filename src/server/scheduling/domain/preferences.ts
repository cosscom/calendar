/**
 * Per-user scheduling preferences.
 *
 * Only `defaultCalendarId` for now — where quick-create and drag-create land
 * when the user doesn't pick one. It lives in `scheduling` rather than
 * `identity` because it is a statement about calendars, not about the account.
 */

import { type CalendarId, type UserId } from "@/server/shared";

export interface UserPreferences {
  readonly userId: UserId;
  /** `null` when the user has no calendars yet, or the default was deleted. */
  readonly defaultCalendarId: CalendarId | null;
}

export const emptyPreferences = (userId: UserId): UserPreferences => ({
  userId,
  defaultCalendarId: null,
});

export const withDefaultCalendar = (
  preferences: UserPreferences,
  calendarId: CalendarId | null,
): UserPreferences => ({ ...preferences, defaultCalendarId: calendarId });
