/**
 * Geometry and formatting config: `KloqConfig` is the host's input,
 * `KloqSettings` the resolved object with px↔time helpers closed over it.
 */

import {
  displayDate,
  formatMinutes,
  formatRange,
  type TimeFormatOptions,
} from "./calendar-types";
import {
  clampZoom,
  DEFAULT_DENSITY,
  densityTokens,
  isDensity,
  MAX_HOUR_HEIGHT,
  MIN_HOUR_HEIGHT,
  resolveHourHeight,
  ZOOM_DEFAULT,
  type DensityTokens,
  type KloqDensity,
} from "./density";
import {
  coerceTimeZone,
  isValidTimeZone,
  localZone,
  normalizeZoneColumns,
  sameZone,
  unzonedInstant,
  zoneAbbr,
  type InstantLike,
  type TimeZoneColumn,
} from "./timezone";
import { MINUTES_PER_DAY } from "./date-math";

/** Config as a host passes it — every field optional. */
export interface KloqConfig {
  /**
   * px per hour on the time grid, clamped to 8–480. Omit it and `density` picks
   * the base (64 comfortable, 44 compact); pass it and `zoom` multiplies yours.
   */
  hourHeight?: number;
  /** `"comfortable"` (default) or `"compact"` — hour height, event type size and padding together. */
  density?: KloqDensity;
  /** Live zoom as an index into `ZOOM_STEPS` (0–10, default 4 = 100%). */
  zoom?: number;
  /** First hour the grid draws, 0–23; with `dayEndHour` this clips the day. */
  dayStartHour?: number;
  dayEndHour?: number;
  snapMinutes?: number;
  snapFineMinutes?: number;
  minEventMinutes?: number;
  /** BCP 47 tag for every date and time label; undefined means `en-US` 12-hour. */
  locale?: string;
  /** Force a 12- or 24-hour clock; omit and the locale decides. */
  hour12?: boolean;
  /** Draw the calendar in this IANA zone instead of the browser's; unknown ids fall back. */
  displayTimeZone?: string;
  /**
   * Extra gutter zone columns, in order, as ids or `{ timeZone, label }`.
   * Unknown zones and duplicates are dropped; `components.TimeGutter` still wins.
   */
  timeZones?: (string | TimeZoneColumn)[];
}

/** Resolved, validated config plus the px↔time and formatting functions. */
export interface KloqSettings {
  /** px per hour, density and zoom applied; nothing else may re-derive it from props. */
  readonly hourHeight: number;
  readonly density: KloqDensity;
  /** index into `ZOOM_STEPS`; 4 is 100% */
  readonly zoom: number;
  /** the type/padding half of the density — the geometry half is `hourHeight` */
  readonly densityTokens: DensityTokens;
  readonly dayStartHour: number;
  readonly dayEndHour: number;
  /** `dayStartHour * 60` — the top of the canvas in absolute minutes */
  readonly dayStartMin: number;
  /** `dayEndHour * 60` — the bottom of the canvas in absolute minutes */
  readonly dayEndMin: number;
  readonly dayMinutes: number;
  readonly canvasHeight: number;
  readonly snapMinutes: number;
  readonly snapFineMinutes: number;
  readonly minEventMinutes: number;
  readonly locale?: string;
  readonly hour12?: boolean;
  readonly timeFormat: TimeFormatOptions;

  /**
   * The zone the grid is drawn in; always a real IANA id.
   * SSR-unstable without `displayTimeZone` — gate rendering on `hasDisplayZone`.
   */
  readonly timeZone: string;
  /**
   * Zone for the trailing `timeZone` arg of the zone-aware helpers.
   * `undefined` whenever the resolved zone is the browser's; SSR-unstable.
   */
  readonly displayZone: string | undefined;
  /** Is the grid drawn in the browser's own zone? A fast-path flag; SSR-unstable. */
  readonly isLocalZone: boolean;
  /** Did the host ask for a display zone? Derived from props alone, so SSR-stable. */
  readonly hasDisplayZone: boolean;
  /** Extra gutter zone columns, normalised: object form, valid, deduped. */
  readonly timeZones: readonly TimeZoneColumn[];

  /** an instant → a `Date` whose local getters read the DISPLAY zone */
  toDisplay(t: InstantLike): Date;
  /** the inverse: a display-zone `Date` → epoch ms */
  fromDisplay(d: Date): number;
  displayNow(): Date;
  /** the display zone's short label at an instant — `"BST"`, `"JST"` */
  zoneLabel(at?: InstantLike): string;

  /** absolute minutes-from-midnight → y on the canvas */
  minutesToPx(min: number): number;
  /** a DURATION in minutes → a height in px (no window offset) */
  durationToPx(min: number): number;
  /** y on the canvas → absolute minutes-from-midnight */
  pxToMinutes(px: number): number;
  /** a px LENGTH → a duration in minutes (no window offset) */
  pxToDuration(px: number): number;
  clampMinutes(min: number): number;
  formatMinutes(min: number): string;
  formatRange(startMin: number, endMin: number): string;
}

/** The values `<Kloq>` uses when a host passes nothing. */
export const DEFAULT_CONFIG: Required<
  Omit<KloqConfig, "locale" | "hour12" | "displayTimeZone" | "timeZones">
> = {
  hourHeight: 64,
  density: DEFAULT_DENSITY,
  zoom: ZOOM_DEFAULT,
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
 * Resolve a config into the object everything downstream reads. Values are
 * clamped, not thrown on; an inverted day range becomes a one-hour window.
 */
export function createSettings(config: KloqConfig = {}): KloqSettings {
  /* Geometry resolves through ONE function (`resolveHourHeight`) so the
     precedence — host prop beats density base, zoom multiplies whichever won
     — cannot drift between here, the keyboard layer and the ⌘K entries. An
     out-of-range `hourHeight` is clamped before scaling so a host passing 0
     still lands on the floor rather than on 0 × 1.25. */
  const density: KloqDensity = isDensity(config.density)
    ? config.density
    : DEFAULT_DENSITY;
  const zoom = clampZoom(config.zoom);
  const hourHeight = resolveHourHeight({
    hourHeight:
      config.hourHeight === undefined
        ? undefined
        : num(config.hourHeight, DEFAULT_CONFIG.hourHeight, MIN_HOUR_HEIGHT, MAX_HOUR_HEIGHT),
    density,
    zoom,
  });
  const dayStartHour = num(config.dayStartHour, DEFAULT_CONFIG.dayStartHour, 0, 23);
  const dayEndHour = Math.max(
    dayStartHour + 1,
    num(config.dayEndHour, DEFAULT_CONFIG.dayEndHour, 1, 24),
  );
  const snap = num(config.snapMinutes, DEFAULT_CONFIG.snapMinutes, 1, MINUTES_PER_DAY);
  const snapFine = num(
    config.snapFineMinutes,
    DEFAULT_CONFIG.snapFineMinutes,
    1,
    MINUTES_PER_DAY,
  );
  const minEvent = num(
    config.minEventMinutes,
    DEFAULT_CONFIG.minEventMinutes,
    1,
    MINUTES_PER_DAY,
  );

  const dayStartMin = dayStartHour * 60;
  const dayEndMin = dayEndHour * 60;
  const dayMinutes = dayEndMin - dayStartMin;
  const perMin = hourHeight / 60;

  const timeFormat: TimeFormatOptions = {
    locale: config.locale,
    hour12: config.hour12,
  };

  /* The display zone resolves in two shapes on purpose.

     `timeZone` is always a real id, for anything that needs to name a zone
     (a label, `isForeignZone`). `displayZone` is `undefined` unless the host
     actually asked for one, and that undefined is load-bearing: it is the
     value every zone-aware helper treats as "the browser's wall clock", i.e.
     the original, allocation-free, precision-preserving code path. A host
     that passes its own zone explicitly gets the same drawing either way, so
     the identity case is collapsed here rather than in nine call sites. */
  const browser = localZone();
  const hasDisplayZone =
    config.displayTimeZone !== undefined &&
    isValidTimeZone(config.displayTimeZone);
  const timeZone = coerceTimeZone(config.displayTimeZone, browser);
  const isLocalZone = sameZone(timeZone, browser);
  const displayZone = isLocalZone ? undefined : timeZone;
  const timeZones = normalizeZoneColumns(config.timeZones);

  return {
    hourHeight,
    density,
    zoom,
    densityTokens: densityTokens(density),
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

    timeZone,
    displayZone,
    isLocalZone,
    hasDisplayZone,
    timeZones,

    toDisplay: (t) => displayDate(t, displayZone),
    fromDisplay: (d) => (displayZone ? unzonedInstant(d, displayZone) : d.getTime()),
    displayNow: () => displayDate(Date.now(), displayZone),
    zoneLabel: (at) => zoneAbbr(at ?? Date.now(), timeZone),
  };
}

/** The settings a component gets with no `<Kloq>` above it. */
export const DEFAULT_SETTINGS: KloqSettings = createSettings();
