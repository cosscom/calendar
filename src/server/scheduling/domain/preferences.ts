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
  /** 0 Sunday · 1 Monday · 6 Saturday; `null` = the calendar's default. */
  readonly weekStartsOn: WeekStartDay | null;
  /** Saturday/Sunday columns; `null` = the calendar's default (shown). */
  readonly showWeekends: boolean | null;
  /** Declined events on the grid; `null` = the calendar's default (shown). */
  readonly showDeclinedEvents: boolean | null;
  /**
   * Keyboard overrides, action id → key (`null` = unbound on purpose).
   * OPAQUE here on purpose: the action vocabulary belongs to the calendar
   * component and the two must version independently, so this context
   * enforces only shape (see `sanitizeKeymap`) and the client drops entries
   * it no longer recognises.
   */
  readonly keymap: Readonly<Record<string, string | null>>;
}

export type WeekStartDay = 0 | 1 | 6;

export const isWeekStartDay = (value: number): value is WeekStartDay =>
  value === 0 || value === 1 || value === 6;

export const emptyPreferences = (userId: UserId): UserPreferences => ({
  userId,
  defaultCalendarId: null,
  onboardedAt: null,
  displayTimeZone: null,
  secondaryTimeZones: [],
  weekStartsOn: null,
  showWeekends: null,
  showDeclinedEvents: null,
  keymap: {},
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

/** How the grid is shaped — the view preferences a PATCH may carry. */
export interface ViewPreferencesPatch {
  readonly weekStartsOn?: WeekStartDay | null;
  readonly showWeekends?: boolean | null;
  readonly showDeclinedEvents?: boolean | null;
}

/** Patch semantics: only the keys present change; `null` returns a field to
 * the calendar's default. */
export const withViewPreferences = (
  preferences: UserPreferences,
  patch: ViewPreferencesPatch,
): UserPreferences => ({
  ...preferences,
  ...("weekStartsOn" in patch ? { weekStartsOn: patch.weekStartsOn ?? null } : {}),
  ...("showWeekends" in patch ? { showWeekends: patch.showWeekends ?? null } : {}),
  ...("showDeclinedEvents" in patch
    ? { showDeclinedEvents: patch.showDeclinedEvents ?? null }
    : {}),
});

/* The widest keymap this context will store. Far above any real vocabulary —
   these are a shape guard against a hostile payload, not a product rule. */
const KEYMAP_MAX_ENTRIES = 128;
const KEYMAP_MAX_ID = 64;
const KEYMAP_MAX_KEY = 32;

/**
 * A stored keymap, shape-checked. Entries that don't fit are DROPPED rather
 * than rejected — see the field's note: this context does not know the
 * action vocabulary, so "unknown" cannot be an error here.
 */
export const sanitizeKeymap = (
  keymap: Readonly<Record<string, string | null>>,
): Record<string, string | null> => {
  const clean: Record<string, string | null> = {};
  for (const [id, key] of Object.entries(keymap)) {
    if (Object.keys(clean).length >= KEYMAP_MAX_ENTRIES) break;
    if (id.length === 0 || id.length > KEYMAP_MAX_ID) continue;
    if (key !== null && (typeof key !== "string" || key.length > KEYMAP_MAX_KEY))
      continue;
    clean[id] = key;
  }
  return clean;
};

/** Replaces the keymap whole — the editor always saves the full set. */
export const withKeymap = (
  preferences: UserPreferences,
  keymap: Readonly<Record<string, string | null>>,
): UserPreferences => ({ ...preferences, keymap: sanitizeKeymap(keymap) });

/** Idempotent: the first completion wins, a replay never moves the stamp. */
export const withOnboarded = (
  preferences: UserPreferences,
  at: Date,
): UserPreferences =>
  preferences.onboardedAt ? preferences : { ...preferences, onboardedAt: at };
