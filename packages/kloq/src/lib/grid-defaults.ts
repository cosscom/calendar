// Grid geometry defaults — public API; the component reads `useKloqSettings()` instead.

export const HOUR_HEIGHT = 64;
const DAY_START_HOUR = 0;
export const DAY_END_HOUR = 24;
export const SNAP_MIN = 15;
export const SNAP_FINE_MIN = 5; // with ⌥ held
export const MIN_EVENT_MIN = 15;
/** Default length of an event created without a drag: quick-create, ⌘K, the timeline. `defaultEventMinutes` overrides it. */
export const DEFAULT_QUICK_ADD_MIN = 30;
export const DRAG_THRESHOLD_PX = 4;

/** Default-geometry px↔time. Configured geometry lives on `KloqSettings`. */
export const minutesToPx = (min: number) => (min / 60) * HOUR_HEIGHT;
export const pxToMinutes = (px: number) => (px / HOUR_HEIGHT) * 60;

export const snapMinutes = (min: number, step: number) =>
  Math.round(min / step) * step;

/** The start of the snap cell holding `min`: where a pointer is, not the line it is nearest. */
export const snapCell = (min: number, step: number) =>
  // the nudge keeps a px→minute round trip that lands a hair under a line in the cell it starts
  Math.floor(min / step + 1e-6) * step;

export const clampMinutes = (min: number) =>
  Math.max(DAY_START_HOUR * 60, Math.min(DAY_END_HOUR * 60, min));
