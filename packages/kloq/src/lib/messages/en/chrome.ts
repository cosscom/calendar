/**
 * English for the chrome around the grid: the toolbar, the calendar list, the
 * settings dialog, the right-click menus and the ui primitives.
 */
export const chrome = {
  /* toolbar */
  "nav_today_label": "Today",
  "nav_today_hint": "Jump to today",
  "nav_reset_label": "Reset",
  "nav_reset_hint": "Restore sample events",

  /* toolbar — the view switcher; the other views are `view.label.*` */
  "nav_view_switcher": "{{view}}, calendar view",
  "nav_view_workweek": "Workweek",
  "nav_view_timeline": "Timeline",
  "nav_view_days_one": "{{count}} day",
  "nav_view_days_other": "{{count}} days",
  "nav_view_too_narrow": "too narrow",

  /* toolbar — the range title and the month picker it opens */
  "nav_picker_open": "{{range}} — jump to a month",
  "nav_picker_go_to_year": "Go to {{year}}",
  "nav_picker_months": "Months of {{year}}",

  /* calendar list */
  "calendars_heading": "Calendars",
  "calendars_empty": "No calendars",
  "calendars_default_label": "Default",
  "calendars_default_hint": "New events land here",
  "calendars_set_default": "Set default",
  "calendars_read_only_label": "Read-only",
  "calendars_read_only_hint": "Read-only — events can’t be edited here",

  /* calendar list — an account's header */
  "calendars_account_default_label": "Default",
  "calendars_account_default_hint": "New events land in this account",
  "calendars_account_default_hint_in": "New events land in this account — {{calendar}}",
  "calendars_account_set_default": "Set default",
  "calendars_account_disconnect_label": "Disconnect {{account}}",
  "calendars_account_disconnect_hint": "Disconnect — removes its calendars",
  "calendars_account_conferencing": "Default conferencing for {{account}}",

  /* settings dialog */
  "settings_title": "Settings",
  "settings_description": "Preferences are reported to the host — this dialog stores nothing.",
  "settings_sections": "Settings sections",
  "settings_section_label": "Settings section",
  "settings_section_general": "General",
  "settings_section_accounts": "Calendar accounts",
  "settings_section_conferencing": "Conferencing",
  "settings_section_notifications": "Notifications",

  /* settings — general */
  "settings_weekends_label": "Show weekends",
  "settings_weekends_hint": "Seven-day week instead of Monday–Friday workweek",
  "settings_declined_label": "Show declined events",
  "settings_declined_hint": "Events you've said no to stay on the grid",
  "settings_week_numbers_label": "Show week numbers",
  "settings_week_numbers_hint": "ISO week number beside the date",
  "settings_week_start": "Start week on",
  "settings_arrow_keys_label": "Arrow keys move by",
  "settings_arrow_keys_hint": "What ← and → step through",
  "settings_arrow_keys_range": "Whole view",
  "settings_arrow_keys_day": "One day",
  "settings_language_label": "Language",
  "settings_language_hint": "Dates, times and weekday names",
  "settings_language_system": "System",

  /* settings — calendar accounts */
  "settings_accounts_empty": "No accounts connected.",
  "settings_accounts_add": "Add calendar account",

  /* settings — conferencing */
  "settings_conferencing_empty": "Connect an account to choose how meetings are hosted.",
  "settings_conferencing_about":
    "New events use the conferencing set on the account they’re created in. Nothing here mints a link; the host’s create path reads the choice and does that.",
  "settings_conferencing_about_current":
    "New events use the conferencing set on the account they’re created in — currently {{account}}. Nothing here mints a link; the host’s create path reads the choice and does that.",
  "settings_conferencing_for": "Conferencing for {{account}}",

  /* settings — notifications */
  "settings_desktop_label": "Desktop notifications",
  "settings_desktop_hint": "The host asks the browser for permission; the package never does",
  "settings_reminders_label": "Event reminders",
  "settings_reminders_hint": "Alert before an event starts",
  "settings_default_reminder_label": "Default reminder",
  "settings_default_reminder_hint": "Your app can use this when creating events",
  "settings_default_reminder_at_start": "At start",
  "settings_default_reminder_minutes_one": "{{count}} min",
  "settings_default_reminder_minutes_other": "{{count}} min",
  "settings_daily_agenda_label": "Daily agenda",
  "settings_daily_agenda_hint": "One summary each morning",
  "settings_delivery_label": "Delivery",
  "settings_delivery_note":
    "These switches record your preferences. kloq surfaces reminders in the calendar; delivering notifications is up to your app.",

  /* right-click — an event, or the selection it is part of */
  "menu_edit": "Edit",
  "menu_duplicate": "Duplicate",
  "menu_duplicate_many_one": "Duplicate {{count}} event",
  "menu_duplicate_many_other": "Duplicate {{count}} events",
  "menu_copy": "Copy",
  "menu_copy_many_one": "Copy {{count}} event",
  "menu_copy_many_other": "Copy {{count}} events",
  "menu_cut": "Cut",
  "menu_cut_many_one": "Cut {{count}} event",
  "menu_cut_many_other": "Cut {{count}} events",
  "menu_copy_ics": "Copy as ICS",
  "menu_delete": "Delete",
  "menu_delete_many_one": "Delete {{count}} event",
  "menu_delete_many_other": "Delete {{count}} events",

  /* right-click — the selection's heading; `{selected}` is `announce.selected`, `{skipped}` one or both of the counts */
  "menu_selected_skipping": "{{selected}} · skips {{skipped}}",
  "menu_skipped_read_only_one": "{{count}} read-only",
  "menu_skipped_read_only_other": "{{count}} read-only",
  "menu_skipped_repeating_one": "{{count}} repeating",
  "menu_skipped_repeating_other": "{{count}} repeating",
  "menu_skipped_both": "{{readOnly}}, {{repeating}}",

  /* right-click — the colour row */
  "menu_event_color": "Event color — {{color}}",

  /* right-click — an empty slot */
  "menu_new_event": "New event here",
  "menu_new_all_day_event": "New all-day event here",
  "menu_paste": "Paste",
  "menu_jump_to_now": "Jump to now",
  "menu_view": "View",

  /* primitives */
  "ui_close": "Close",
  "ui_loading": "Loading",
} as const;
