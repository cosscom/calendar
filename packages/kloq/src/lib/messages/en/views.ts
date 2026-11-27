/** English for the month, year and schedule views, and the “+N more” popover the month shares with the timeline. */
export const views = {
  /* month — the table, a day cell and its number */
  "month_label": "Month of {{month}}",
  "month_day_empty": "{{day}}, no events",
  "month_day_events_one": "{{day}}, {{count}} event",
  "month_day_events_other": "{{day}}, {{count}} events",
  "month_open_day": "Open {{day}}",
  "month_events": "Events",

  /* month — a chip's accessible name: what, when, and for a bar how long */
  "month_event_timed": "{{event}}, {{time}}, {{day}}",
  "month_event_all_day": "{{event}}, all day, {{day}}",
  "month_event_all_day_from_one": "{{event}}, all day, {{count}} day from {{day}}",
  "month_event_all_day_from_other": "{{event}}, all day, {{count}} days from {{day}}",

  /* month — what a full cell hid: the trigger, its name, and the phone's count under the dots */
  "month_more_one": "+{{count}} more",
  "month_more_other": "+{{count}} more",
  "month_show_more_one": "Show {{count}} more event on {{day}}",
  "month_show_more_other": "Show {{count}} more events on {{day}}",
  "month_compact_more_one": "+{{count}}",
  "month_compact_more_other": "+{{count}}",

  /* year */
  "year_open_month": "Open {{month}}",
  "year_day": "{{day}}, {{load}}",
  "year_legend_less": "Less",
  "year_legend_more": "More",

  /* schedule */
  "agenda_empty_title": "Nothing scheduled",
  "agenda_empty_body": "{{range}} is clear.",
  "agenda_day_one": "{{day}}, {{count}} event",
  "agenda_day_other": "{{day}}, {{count}} events",
  "agenda_open_day": "Open {{day}}",
  "agenda_today": "Today",
  "agenda_empty_days_one": "{{count}} empty day hidden",
  "agenda_empty_days_other": "{{count}} empty days hidden",

  /* schedule — a row: its time column, then its accessible name in the order it renders */
  "agenda_continues": "Continues",
  "agenda_row_event": "{{time}}, {{event}}, {{day}}",
  "agenda_row_event_at": "{{time}}, {{event}}, {{location}}, {{day}}",
  "agenda_row_continues": "{{time}}, {{event}}, {{day}}, continues",
  "agenda_row_continues_at": "{{time}}, {{event}}, {{location}}, {{day}}, continues",
} as const;
