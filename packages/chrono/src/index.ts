// @sean-brydon/chrono — public API

export { CalendarApp as Chrono, type ChronoProps } from "./calendar/calendar-app";
export { EVENT_COLORS } from "./calendar/event-block";
export { springLinear } from "./calendar/use-drag-engine";

// slots — swap any visual piece, keep the physics
export {
  DEFAULT_COMPONENTS,
  type AllDayChipProps,
  type ChronoComponents,
  type DayHeaderProps,
  type EventBlockProps,
  type EventPanelProps,
  type NowIndicatorProps,
  type TimeGutterProps,
} from "./calendar/slots";
export { useChronoStore } from "./calendar/store-context";

// store — controlled/uncontrolled + persistence + optimistic seam
export {
  localStorageAdapter,
  newEventId,
  SEED_EVENTS,
  type ChronoChange,
  type ChronoStore,
  type OnCommit,
  type PersistenceAdapter,
} from "./lib/calendar-store";

export type { WorkingHours } from "./calendar/time-shade";
export type {
  Attendee,
  AttendeeStatus,
  CalEvent,
  ChronoView,
  // what the slots receive: a CalEvent placed into the current view's
  // column/minute space. `dayIndex` is a visible column, not a weekday.
  PlacedEvent,
  ViewDescriptor,
} from "./lib/calendar-types";
export { isBusy } from "./lib/calendar-types";
export {
  addAttendee,
  addAttendees,
  attendeeLabel,
  attendeeStatus,
  initialsFor,
  isValidEmail,
  removeAttendee,
  summarize,
  summaryLabel,
  type AttendeeSummary,
} from "./lib/attendees";
export {
  formatMinutes,
  formatRange,
  minutesToPx,
  pxToMinutes,
  resolveView,
  HOUR_HEIGHT,
  SNAP_MIN,
  SNAP_FINE_MIN,
  MIN_EVENT_MIN,
} from "./lib/calendar-types";

export { downloadICS, toICS, type ToICSOptions } from "./lib/ics";
export { craftBus } from "./lib/craft-bus";
export type { CraftEvent, DragFrame, DragKind } from "./lib/craft-bus";

export {
  THEMES,
  getTheme,
  setTheme,
  getScheme,
  setScheme,
  toggleScheme,
  resolveScheme,
  watchSystemScheme,
  THEME_RESTORE_SCRIPT,
  THEME_STORAGE_KEY,
  SCHEME_STORAGE_KEY,
  type ChronoScheme,
  type ChronoTheme,
} from "./lib/themes";
