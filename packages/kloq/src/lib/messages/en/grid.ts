/** English for the time grid: day columns, event blocks, the all-day lane and the hour gutter. */
export const grid = {
  /* day columns — `"Tuesday 5 August, 3 events"`; `{events}` is `count.events` or `count.noEvents` */
  "grid_column_name": "{{day}}, {{events}}",
  "grid_day_unnamed": "Day {{number}}",
  "grid_day_span": "{{first}} – {{last}}",

  /* event blocks — the accessible name; a cross-midnight event is one block per day */
  "grid_event_name": "{{title}}, {{time}}, {{day}}",
  "grid_event_name_continued": "{{title}}, {{time}}, {{day}}, continued from the previous day",
  "grid_event_name_continues": "{{title}}, {{time}}, {{day}}, continues",
  "grid_event_name_middle": "{{title}}, {{time}}, {{day}}, continued from the previous day, continues",
  "grid_event_selected_one": "{{name}}, {{index}} of {{count}} selected",
  "grid_event_selected_other": "{{name}}, {{index}} of {{count}} selected",

  /* all-day lane */
  "grid_lane_label": "All day",
  "grid_lane_events_one": "All-day events, {{count}} event",
  "grid_lane_events_other": "All-day events, {{count}} events",
  "grid_lane_resize": "Resize all-day events",
  "grid_chip_name": "{{title}}, {{days}}, all day",

  /* now */
  "grid_now_jump": "Now",
  "grid_now_time": "Current time, {{time}}",

  /* hour gutter */
  "grid_zones_local": "local",
  "grid_zones_tooltip": "Time zones",
  "grid_zones_change": "Change time zones",

  /* keyboard slot picking (`creatable={false}` with `onSlotClick`) */
  "grid_slot_picker_label": "Pick a time",
  "grid_slot_name": "{{day}}, {{time}}",
  "grid_slot_none": "No available times",
} as const;
