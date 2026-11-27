/**
 * `@kloq/kloq/settings` — the settings dialog and its preferences model.
 * An optional subpath; nothing here stores anything.
 */

export {
  SettingsDialog,
  DEFAULT_PREFERENCES,
  LANGUAGE_OPTIONS,
  type KloqPreferences,
  type NavigationKeys,
  type SettingsDialogProps,
  type SettingsSection,
  type WeekStart,
} from "./calendar/settings-dialog";

/* accounts */
export {
  accountDefaultCalendar,
  conferencingLabel,
  conferencingName,
  defaultAccount,
  disconnectAccount,
  findAccount,
  providerLabel,
  resolveDefaultCalendar,
  setAccountConferencing,
  setAccountDefaultCalendar,
  setDefaultAccount,
  CONFERENCING_PROVIDERS,
  type ConferencingProvider,
} from "./lib/calendar-sources";

export { SegmentedChoice } from "./calendar/calendar-list";
