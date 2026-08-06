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
export type { CalEvent, ChronoView, ViewDescriptor } from "./lib/calendar-types";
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
  THEME_RESTORE_SCRIPT,
} from "./lib/themes";
