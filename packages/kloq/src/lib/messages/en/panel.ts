/**
 * English for the panel area: the event editor (`panel.*`), its recurrence
 * builder (`recurrence.*`) and the "this / following / all" chooser (`scope.*`).
 */
export const panel = {
  /* the panel — its name, the title field, the footer */
  "panel_label": "{{event}} — event details",
  "panel_opened": "Event details open, press Tab to edit",
  "panel_title_label": "Event title",
  "panel_read_only": "Read-only",
  "panel_delete": "Delete event",
  "panel_export": "Export .ics",
  "panel_close_hint": "close",
  "panel_close": "Close",
  "panel_discard": "Discard",
  "panel_create": "Create event",
  "panel_done": "Done",

  /* the time line */
  "panel_day_range": "{{start}} – {{end}}",
  "panel_time_change": "Change time, currently {{range}}",
  "panel_time_edit": "Event time — a range like 11pm-5am; an inverted range ends the next day",
  "panel_time_invalid": "Enter a range like 11am–1pm",

  /* one occurrence of a series */
  "panel_series_all": "Editing all events",
  "panel_series_all_at": "Editing all events · occurrence {{index}}",
  "panel_series_change": "Change…",
  "panel_series_previous": "Previous occurrence",
  "panel_series_next": "Next occurrence",

  /* property rows — the label column, and the same words on the Add row's buttons */
  "panel_row_calendar": "Calendar",
  "panel_row_color": "Color",
  "panel_row_show_as": "Show as",
  "panel_row_rrule": "Repeat",
  "panel_row_reminders": "Remind",
  "panel_row_location": "Place",
  "panel_row_meeting_url": "Meet",
  "panel_row_attendees": "Guests",
  "panel_row_add": "Add",

  /* the Add row — each button's accessible name */
  "panel_add_rrule": "Add recurrence",
  "panel_add_reminders": "Add reminder",
  "panel_add_location": "Add location",
  "panel_add_meeting_url": "Add video call",
  "panel_add_attendees": "Add guests",

  /* calendar */
  "panel_calendar_none": "No calendar",
  "panel_calendar_trigger": "Calendar — {{calendar}}",
  "panel_calendar_option": "{{calendar}} — {{account}}",

  /* color — the swatches are named by `color.*` */
  "panel_color_label": "Event color",

  /* show as */
  "panel_availability_label": "Availability",
  "panel_availability_busy": "Busy",
  "panel_availability_free": "Free",

  /* reminders — `custom` is the row of controls: `{amount}` the number field, `{unit}` the unit menu */
  "panel_reminders_label": "Reminders",
  "panel_reminders_trigger": "Reminders — {{summary}}",
  "panel_reminders_custom": "{{amount}} {{unit}} before",
  "panel_reminders_amount_label": "Custom reminder amount",
  "panel_reminders_unit_label": "Custom reminder unit",
  "panel_reminders_unit_minutes": "min",
  "panel_reminders_unit_hours": "hours",
  "panel_reminders_unit_days": "days",
  "panel_reminders_unit_weeks": "weeks",
  "panel_reminders_add_custom": "Add custom reminder",
  "panel_reminders_limit_one": "{{count}} reminder is the limit — remove one to add another.",
  "panel_reminders_limit_other": "{{count}} reminders is the limit — remove one to add another.",

  /* location, video call, description */
  "panel_location_label": "Location",
  "panel_location_placeholder": "Add location",
  "panel_meeting_url_label": "Video call link",
  "panel_meeting_url_placeholder": "Add video call link",
  "panel_meeting_url_join": "Join call",
  "panel_meeting_url_join_url": "Join {{url}}",
  "panel_description_label": "Event description",
  "panel_description_placeholder": "Add description",

  /* guests — your own answer, then each guest's row */
  "panel_rsvp_label": "Your RSVP",
  "panel_rsvp_question": "Going?",
  "panel_rsvp_answer": "Going? {{status}}",
  "panel_guests_add": "Add guest by email",
  "panel_guests_invalid": "Enter a valid email address",
  "panel_guests_you": "you",
  "panel_guests_detail_organizer": "{{status}} · Organizer",
  "panel_guests_detail_optional": "{{status}} · Optional",
  "panel_guests_detail_organizer_optional": "{{status}} · Organizer · Optional",
  "panel_guests_make_required": "Mark as required",
  "panel_guests_make_optional": "Mark as optional",
  "panel_guests_make_required_named": "Mark {{guest}} as required",
  "panel_guests_make_optional_named": "Mark {{guest}} as optional",
  "panel_guests_change_status": "{{status}} — change",
  "panel_guests_set_status": "Set RSVP for {{guest}} — currently {{status}}",
  "panel_guests_remove": "Remove guest",
  "panel_guests_remove_named": "Remove {{guest}}",

  /* recurrence — the trigger and the custom editor's frame */
  "recurrence_trigger": "Recurrence — {{summary}}",
  "recurrence_custom": "Custom recurrence",
  "recurrence_back": "Back",
  "recurrence_remove": "Remove recurrence",
  "recurrence_done": "Done",

  /* recurrence — the editor's label column, then the names of its controls */
  "recurrence_row_every": "Every",
  "recurrence_row_on": "On",
  "recurrence_row_in": "In",
  "recurrence_row_ends": "Ends",
  "recurrence_label_interval": "Repeat interval",
  "recurrence_label_unit": "Repeat unit",
  "recurrence_label_on": "Repeat on",
  "recurrence_label_month": "Month",
  "recurrence_label_until": "Repeat until",
  "recurrence_label_count": "Number of occurrences",

  /* recurrence — the unit after the interval field, counted by what is typed there */
  "recurrence_unit_day_one": "day",
  "recurrence_unit_day_other": "days",
  "recurrence_unit_week_one": "week",
  "recurrence_unit_week_other": "weeks",
  "recurrence_unit_month_one": "month",
  "recurrence_unit_month_other": "months",
  "recurrence_unit_year_one": "year",
  "recurrence_unit_year_other": "years",

  /* recurrence — which day of the month */
  "recurrence_monthly_day": "Day {{day}}",
  "recurrence_monthly_nth": "The {{ordinal}} {{weekday}}",
  "recurrence_monthly_last": "The last {{weekday}}",

  /* recurrence — how it ends; `{input}` is the number field */
  "recurrence_end_never": "Never",
  "recurrence_end_until": "On date",
  "recurrence_end_count": "After",
  "recurrence_end_occurrences_one": "{{input}} occurrence",
  "recurrence_end_occurrences_other": "{{input}} occurrences",

  /* scope — the "this / following / all" chooser */
  "scope_edit_title": "Edit recurring event",
  "scope_delete_title": "Delete recurring event",
  "scope_edit_label": "Edit scope",
  "scope_delete_label": "Delete scope",
  "scope_subject": "{{event}} · {{summary}}",
  "scope_this": "This event",
  "scope_following": "This and following",
  "scope_all": "All events",
  "scope_edit_hint_this": "Detaches from the series",
  "scope_edit_hint_following": "Earlier ones stay as they are",
  "scope_edit_hint_all": "Past and future, together",
  "scope_delete_hint_this": "The rest of the series stays",
  "scope_delete_hint_following": "Earlier ones stay as they are",
  "scope_delete_hint_all": "Removes the whole series",
  "scope_edit_confirm_this": "Change this event",
  "scope_edit_confirm_following": "Change following",
  "scope_edit_confirm_all": "Change all",
  "scope_delete_confirm_this": "Delete this event",
  "scope_delete_confirm_following": "Delete following",
  "scope_delete_confirm_all": "Delete all",
  "scope_cancel": "Cancel",
} as const;
