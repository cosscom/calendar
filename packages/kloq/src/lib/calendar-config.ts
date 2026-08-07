/**
 * Configuration — the geometry and formatting knobs that used to be module
 * constants (`HOUR_HEIGHT`, `DAY_START_HOUR`/`DAY_END_HOUR`, `SNAP_MIN`, a
 * hardcoded `en-US` 12-hour clock) and are now props on `<Kloq>`.
 *
 * Two types, and the split matters:
 *
 *  - `KloqConfig` is the INPUT — every field optional, exactly what a host
 *    passes. Nothing consumes it directly.
 *  - `KloqSettings` is the RESOLVED object — defaults filled in, values
 *    validated, and the derived px↔time functions closed over them. This is
 *    what the grid, the gutter, the views and the drag engine read.
 *
 * `createSettings` is called once per render of `<Kloq>` (a `useMemo` keyed on
 * the individual props) and handed down by context. The drag engine keeps it
 * in its existing options ref and reads `optsRef.current.settings` — a
 * property read per frame, never a rebuild. Nothing here allocates inside a
 * rAF loop.
 *
 * ## The clipped day range
 *
 * `dayStartHour`/`dayEndHour` make the canvas cover a WINDOW of the day
 * (7am–8pm) rather than all of it. The whole rest of the codebase keeps
 * speaking in absolute minutes-from-midnight — a 9am event is `540` in every
 * configuration — and this file is the only place that knows the window
 * exists:
 *
 *  - `minutesToPx(540)` is a POSITION on the canvas, so it subtracts the
 *    window's start. y=0 is `dayStartHour`, not midnight.
 *  - `durationToPx(60)` is a LENGTH, so it does not. Every `end - start`
 *    call site uses this one; using `minutesToPx` for a length is the exact
 *    bug a clipped range introduces, and it's silent at the 0–24 default.
 *  - `pxToMinutes` inverts `minutesToPx`, adding the window's start back.
 */

import { formatMinutes, formatRange, type TimeFormatOptions } from "./calendar-types";

/** Config as a host passes it — every field optional. */
export interface KloqConfig {
  /** px per hour on the time grid; default 64. Clamped to ≥ 8. */
  hourHeight?: number;
  /**
   * First hour the grid draws, 0–23; default 0. With `dayEndHour` this
   * CLIPS the day: `{ dayStartHour: 7, dayEndHour: 20 }` renders 7am–8pm and
   * nothing else, and events outside the window are dropped by the
   * projection rather than drawn off-canvas.
   */
  dayStartHour?: number;
  /** Last hour the grid draws, exclusive, 1–24; default 24. */
  dayEndHour?: number;
  /** Drag/keyboard snap grid in minutes; default 15. */
  snapMinutes?: number;
  /** Snap with ⌥ held; default 5. */
  snapFineMinutes?: number;
  /** Shortest event a drag can produce, in minutes; default 15. */
  minEventMinutes?: number;
  /**
   * BCP 47 tag for every date and time label. Default: undefined, which
   * keeps the legacy `en-US` 12-hour output byte-for-byte.
   */
  locale?: string;
  /**
   * Force a 12- or 24-hour clock. Omit and the locale decides (and with no
   * locale either, the legacy 12-hour output is kept).
   */
  hour12?: boolean;
}

/** Resolved, validated config plus the px↔time and formatting functions. */
export interface KloqSettings {
  readonly hourHeight: number;
  readonly dayStartHour: number;
  readonly dayEndHour: number;
  /** `dayStartHour * 60` — the top of the canvas in absolute minutes */
  readonly dayStartMin: number;
  /** `dayEndHour * 60` — the bottom of the canvas in absolute minutes */
  readonly dayEndMin: number;
  /** minutes the canvas spans */
  readonly dayMinutes: number;
  /** total canvas height in px */
  readonly canvasHeight: number;
  readonly snapMinutes: number;
  readonly snapFineMinutes: number;
  readonly minEventMinutes: number;
  readonly locale?: string;
  readonly hour12?: boolean;
  /** the time-format options, pre-bundled for helpers that take them */
  readonly timeFormat: TimeFormatOptions;

  /** absolute minutes-from-midnight → y on the canvas */
  minutesToPx(min: number): number;
  /** a DURATION in minutes → a height in px (no window offset) */
  durationToPx(min: number): number;
  /** y on the canvas → absolute minutes-from-midnight */
  pxToMinutes(px: number): number;
  /** a px LENGTH → a duration in minutes (no window offset) */
  pxToDuration(px: number): number;
  /** clamp absolute minutes into the visible window */
  clampMinutes(min: number): number;
  formatMinutes(min: number): string;
  formatRange(startMin: number, endMin: number): string;
}

/** The values `<Kloq>` uses when a host passes nothing. */
export const DEFAULT_CONFIG: Required<
  Omit<KloqConfig, "locale" | "hour12">
> = {
  hourHeight: 64,
  dayStartHour: 0,
  dayEndHour: 24,
  snapMinutes: 15,
  snapFineMinutes: 5,
  minEventMinutes: 15,
};

const num = (v: number | undefined, fallback: number, lo: number, hi: number) =>
  v === undefined || !Number.isFinite(v)
    ? fallback
    : Math.min(hi, Math.max(lo, v));

/**
 * Resolve a config into the object everything downstream reads.
 *
 * Values are clamped rather than thrown on: a calendar that renders slightly
 * differently than you asked beats one that white-screens because a slider
 * passed `0`. The one relationship that can't be clamped independently is
 * `dayEndHour > dayStartHour`, so an inverted or empty range falls back to a
 * one-hour window starting at `dayStartHour`.
 */
export function createSettings(config: KloqConfig = {}): KloqSettings {
  const hourHeight = num(config.hourHeight, DEFAULT_CONFIG.hourHeight, 8, 480);
  const dayStartHour = num(config.dayStartHour, DEFAULT_CONFIG.dayStartHour, 0, 23);
  const dayEndHour = Math.max(
    dayStartHour + 1,
    num(config.dayEndHour, DEFAULT_CONFIG.dayEndHour, 1, 24),
  );
  const snap = num(config.snapMinutes, DEFAULT_CONFIG.snapMinutes, 1, 1440);
  const snapFine = num(
    config.snapFineMinutes,
    DEFAULT_CONFIG.snapFineMinutes,
    1,
    1440,
  );
  const minEvent = num(
    config.minEventMinutes,
    DEFAULT_CONFIG.minEventMinutes,
    1,
    1440,
  );

  const dayStartMin = dayStartHour * 60;
  const dayEndMin = dayEndHour * 60;
  const dayMinutes = dayEndMin - dayStartMin;
  const perMin = hourHeight / 60;

  const timeFormat: TimeFormatOptions = {
    locale: config.locale,
    hour12: config.hour12,
  };

  return {
    hourHeight,
    dayStartHour,
    dayEndHour,
    dayStartMin,
    dayEndMin,
    dayMinutes,
    canvasHeight: dayMinutes * perMin,
    snapMinutes: snap,
    snapFineMinutes: snapFine,
    minEventMinutes: minEvent,
    locale: config.locale,
    hour12: config.hour12,
    timeFormat,

    minutesToPx: (min) => (min - dayStartMin) * perMin,
    durationToPx: (min) => min * perMin,
    pxToMinutes: (px) => px / perMin + dayStartMin,
    pxToDuration: (px) => px / perMin,
    clampMinutes: (min) => Math.max(dayStartMin, Math.min(dayEndMin, min)),
    formatMinutes: (min) => formatMinutes(min, timeFormat),
    formatRange: (a, b) => formatRange(a, b, timeFormat),
  };
}

/**
 * The settings a component gets with no `<Kloq>` above it — the historical
 * constants exactly (64px, midnight to midnight, 15/5/15, en-US 12-hour).
 */
export const DEFAULT_SETTINGS: KloqSettings = createSettings();
