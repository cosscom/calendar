/** English for the resource timeline: its lanes, bars, menu and live-region sentences. */
export const timeline = {
  /* the canvas */
  "timeline_label": "Timeline",
  "timeline_now": "Current time, {{time}}",
  "timeline_lane_title": "{{lane}} · {{detail}}",

  /* a bar's accessible name and tooltip */
  "timeline_bar_label": "{{event}}, {{time}}",
  "timeline_bar_label_on_day": "{{event}}, {{time}}, {{day}}",
  "timeline_bar_label_selected": "{{event}}, {{time}}, selected",
  "timeline_bar_label_on_day_selected": "{{event}}, {{time}}, {{day}}, selected",

  /* "+N" on a lane with more bookings than sub-rows */
  "timeline_overflow_show_one": "Show {{count}} more booking on {{lane}}",
  "timeline_overflow_show_other": "Show {{count}} more bookings on {{lane}}",
  "timeline_overflow_heading_one": "{{count}} more booking",
  "timeline_overflow_heading_other": "{{count}} more bookings",

  /* context menu */
  "timeline_menu_new_booking": "New booking here",

  /* live region — where a bar landed, said after "moved to" / "resized to" */
  "timeline_announce_lane_day": "{{lane}}, {{day}}",
  "timeline_announce_lane_days_one": "{{lane}}, {{count}} day",
  "timeline_announce_lane_days_other": "{{lane}}, {{count}} days",

  /* live region — keyboard moves and resizes of a selection */
  "timeline_announce_events_moved_one": "{{count}} event moved",
  "timeline_announce_events_moved_other": "{{count}} events moved",
  "timeline_announce_events_not_moved_one": "{{count}} event cannot be moved there",
  "timeline_announce_events_not_moved_other": "{{count}} events cannot be moved there",
  "timeline_announce_resize_one_one": "{{count}} event selected, resize one at a time",
  "timeline_announce_resize_one_other": "{{count}} events selected, resize one at a time",

  /* live region — clipboard */
  "timeline_announce_copied": "{{event}} copied",
  "timeline_announce_events_copied_one": "{{count}} event copied",
  "timeline_announce_events_copied_other": "{{count}} events copied",
  "timeline_announce_cut": "{{event}} cut",
  "timeline_announce_events_cut_one": "{{count}} event cut",
  "timeline_announce_events_cut_other": "{{count}} events cut",
  "timeline_announce_not_cut": "{{event}} cannot be cut",
  "timeline_announce_events_not_cut_one": "{{count}} event cannot be cut",
  "timeline_announce_events_not_cut_other": "{{count}} events cannot be cut",
  "timeline_announce_pasted": "{{event}} pasted to {{lane}}, {{time}}",
  "timeline_announce_pasted_all_day": "{{event}} pasted to {{lane}}, all day",
  "timeline_announce_events_pasted_one": "{{count}} event pasted",
  "timeline_announce_events_pasted_other": "{{count}} events pasted",
} as const;
