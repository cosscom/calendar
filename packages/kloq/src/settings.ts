/**
 * `kloq/settings` — the settings dialog and its preferences model.
 *
 * A subpath rather than a root export because it is genuinely optional: the
 * calendar works with no settings surface at all, and a host with its own
 * preferences screen wants `KloqPreferences` (to map onto `<Kloq>` props)
 * without pulling in a dialog it will never render.
 *
 * Nothing here stores anything — see the file header on `settings-dialog.tsx`
 * for why a settings surface that wrote into the component would be a second
 * source of truth for state the host already owns.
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

/* accounts as first-class: the grouping, its mutations and its helpers */
export {
  accountDefaultCalendar,
  conferencingLabel,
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

/* the segmented control the dialog is built from — there is no Select */
export { SegmentedChoice } from "./calendar/calendar-list";
