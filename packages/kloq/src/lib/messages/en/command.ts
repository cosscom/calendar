/**
 * English for ⌘K — the palette, quick add and move-to — and the keyboard
 * shortcuts sheet. The quick-add and move-to parsers read English only, so the
 * example phrases here are ones they understand.
 */
export const command = {
  /* the palette */
  "palette_label": "Command menu",
  "palette_placeholder": "Search or type a command…",
  "palette_empty": "Nothing matches.",
  "palette_back": "Back",
  "palette_footer_navigate": "navigate",
  "palette_footer_run": "run",
  "palette_footer_close": "close",
  "palette_footer_back": "back",

  /* its commands */
  "palette_command_new_event": "New event",
  "palette_command_quick_add": "Quick add…",
  "palette_command_quick_add_hint": "Type “lunch tomorrow 1pm”",
  "palette_command_quick_add_query": "Quick add “{{title}}”",
  "palette_command_move_to": "Move “{{event}}” to…",
  "palette_command_move_to_hint": "“next tuesday”, “3pm”, “+2h”",
  "palette_command_reset": "Reset sample events",
  "palette_command_today": "Go to today",
  "palette_command_go_to_date": "Go to date…",
  "palette_command_go_to_day": "Go to {{day}}",
  "palette_command_jump_to_day": "Jump to {{weekday}} {{day}}",
  "palette_command_light_mode": "Switch to light mode",
  "palette_command_dark_mode": "Switch to dark mode",
  "palette_command_system_appearance": "Match system appearance",
  "palette_command_set_theme": "Set theme…",
  "palette_command_shortcuts": "Keyboard shortcuts",
  "palette_command_design_mode": "Toggle design mode",

  /* the pickers' own groups */
  "palette_group_go_to": "Go to",
  "palette_group_quick_jumps": "Quick jumps",
  "palette_group_in_view": "In view",
  "palette_group_theme": "Theme",

  /* go to date */
  "palette_date_title": "Go to date",
  "palette_date_placeholder": "Try “next friday”, “12 aug”, “tomorrow”…",
  "palette_date_today": "Today",
  "palette_date_tomorrow": "Tomorrow",
  "palette_date_yesterday": "Yesterday",
  "palette_date_next_monday": "Next Monday",
  "palette_date_next_week": "Next week",

  /* set theme */
  "palette_theme_title": "Set theme",
  "palette_theme_placeholder": "Search themes…",
  "palette_theme_light": "Light",
  "palette_theme_dark": "Dark",
  "palette_theme_system": "Match system",

  /* quick add */
  "quick_add_title": "Quick add",
  "quick_add_label": "Quick add an event",
  "quick_add_placeholder": "lunch with sam@acme.com tomorrow 1pm at Padella",
  "quick_add_hint":
    "Type a sentence — a date, a time, “for 45 minutes”, “at Padella”, or an email address all get picked up.",
  "quick_add_ignored": "ignored: {{phrases}}",
  "quick_add_no_date": "no date found",
  "quick_add_partial": "partial match",
  "quick_add_create": "create",
  "quick_add_kind_date": "date",
  "quick_add_kind_time": "time",
  "quick_add_kind_duration": "duration",
  "quick_add_kind_location": "location",
  "quick_add_kind_attendee": "person",

  /* move to */
  "move_to_title": "Move “{{event}}”",
  "move_to_label": "Move {{event}} to",
  "move_to_placeholder": "next tuesday · 3pm · +2h · a day later",
  "move_to_spoken": "Moves to {{when}}",
  "move_to_same_day": "same day",
  "move_to_same_time": "same time",
  "move_to_refused_same_day": "already on that day",
  "move_to_refused_all_day": "all-day events move by date",
  "move_to_move": "move",
  "move_to_by_date": "moves by date",
  "move_to_duration_kept": "duration is kept",

  /* the shortcuts sheet */
  "shortcuts_title": "Keyboard shortcuts",
  "shortcuts_customize": "Customize shortcuts…",

  /* its sections — the keymap's own groups come from `keys.group.*` */
  "shortcuts_section_select": "Select",
  "shortcuts_section_clipboard": "Clipboard",
  "shortcuts_section_pointer": "Pointer",
  "shortcuts_section_keyboard": "Keyboard",
  "shortcuts_section_command": "Inside ⌘K",

  /* its fixed rows — a remappable one prints `keys.action.*` */
  "shortcuts_row_draw": "Draw an event on the grid",
  "shortcuts_row_create_under_cursor": "New 30-min event under the cursor",
  "shortcuts_row_open": "Open the selected event",
  "shortcuts_row_save": "Save the open panel",
  "shortcuts_row_escape": "Close the panel, then clear the selection / cancel a drag",
  "shortcuts_row_recolor": "Recolor the selected event",
  "shortcuts_row_export": "Export the selected event as .ics",
  "shortcuts_row_marquee": "Marquee-select (⇧ adds to the selection)",
  "shortcuts_row_toggle_single": "Add / remove one event",
  "shortcuts_row_extend_to": "Extend the selection to this event",
  "shortcuts_row_extend_walk": "Extend as the arrows walk",
  "shortcuts_row_select_all": "Select all visible events",
  "shortcuts_row_copy": "Copy the selection (.ics + text)",
  "shortcuts_row_cut": "Cut the selection",
  "shortcuts_row_paste": "Paste at the hovered slot",
  "shortcuts_row_duplicate": "Duplicate in place",
  "shortcuts_row_delete": "Delete the selection",
  "shortcuts_row_drag_duplicate": "Move → duplicate (ghost solidifies)",
  "shortcuts_row_fine_snap": "Create/resize → 5-minute snap",
  "shortcuts_row_resize": "Resize — handles overhang the block",
  "shortcuts_row_step_unselected": "Previous / next range (nothing selected)",
  "shortcuts_row_step": "Previous / next range",
  "shortcuts_row_walk": "Walk selection between events",
  "shortcuts_row_nudge": "Nudge the selected event",
  "shortcuts_row_resize_end": "Grow / shrink from the end",
  "shortcuts_row_resize_start": "Grow / shrink from the start",
  "shortcuts_row_undo": "Undo",
  "shortcuts_row_redo": "Redo",
  "shortcuts_row_command_menu": "Command menu — every action, grouped",
  "shortcuts_row_design_mode": "Design mode",
  "shortcuts_row_zoom": "Zoom hours out / in",
  "shortcuts_row_zoom_reset": "Default hour size",
  "shortcuts_row_this_sheet": "This sheet",
  "shortcuts_row_quick_add": "Quick add — write “lunch tomorrow 1pm”",
  "shortcuts_row_search": "Search every event, not just this week",
  "shortcuts_row_go_to": "Go to date… · Go to today · Jump to a day",
  "shortcuts_row_theme": "Set theme… · light / dark / system",
  "shortcuts_row_step_back": "Step back out of a ⌘K picker",

  /* gestures and joiners between key caps */
  "shortcuts_word_drag": "drag",
  "shortcuts_word_click": "click",
  "shortcuts_word_double_click": "dbl-click",
  "shortcuts_word_arrows": "arrows",
  "shortcuts_word_edges": "edges",
  "shortcuts_word_or": "or",
} as const;
