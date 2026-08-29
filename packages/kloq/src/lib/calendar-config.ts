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
   * px per hour on the time grid. Clamped to 8–480.
   *
   * Omit it and `density` picks the base (64 comfortable, 44 compact). Pass
   * it and it IS the base: density then only moves type and padding, and
   * `zoom` multiplies your number rather than ours.
   */
  hourHeight?: number;
  /**
   * `"comfortable"` (default) or `"compact"` — one control over hour height,
   * event type size and event padding together. Tier 4 item 23.
   *
   * Changing one of those three without the others gives you a grid that is
   * tall and empty or short and cramped, which is why it is a single setting
   * and not three props.
   */
  density?: KloqDensity;
  /**
   * Live zoom, as an index into `ZOOM_STEPS` (0–10, default 4 = 100%). It
   * multiplies the resolved hour height and leaves type alone.
   *
   * A ladder index rather than a multiplier so that n presses of `⇧⌘.` are
   * undone by exactly n presses of `⇧⌘,` and `⇧⌘0` lands back on the number
   * you started with — see `lib/density.ts`.
   */
  zoom?: number;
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
  /**
   * **Draw the calendar in this zone instead of the browser's** — "travel to
   * time zone". `"Asia/Tokyo"` and a 9am London call renders at 5pm, in
   * Tokyo's column, with Tokyo's day headers, Tokyo's now-line and Tokyo's
   * gutter; a new event dragged out is stored with a `+09:00` offset.
   *
   * The events do not change. Their instants are absolute; only the wall
   * you're reading them against does.
   *
   * Omit for the browser's own zone, which is the default and costs nothing —
   * the conversion is skipped entirely rather than performed as an identity.
   * An id the runtime doesn't know falls back to the browser's zone rather
   * than throwing.
   */
  displayTimeZone?: string;
  /**
   * Extra zone columns in the gutter, left of the main one and in the order
   * given — `["America/Los_Angeles", "Asia/Tokyo"]`, or the object form
   * `{ timeZone, label }` to override a heading.
   *
   * This is the `±` control Notion's gutter corner has. Unknown zones and
   * duplicates are dropped. Setting it swaps the built-in `TimeGutter` for
   * the multi-zone one; a `components.TimeGutter` override still wins.
   */
  timeZones?: (string | TimeZoneColumn)[];
}

/** Resolved, validated config plus the px↔time and formatting functions. */
export interface KloqSettings {
  /**
   * px per hour, density and zoom already applied. THE geometry number —
   * everything from `minutesToPx` to the drag engine's rect math derives from
   * it, and nothing else may re-derive it from the props.
   */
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

  /* ── time zone ───────────────────────────────────────────────────── */

  /**
   * The zone the grid is drawn in — the host's `displayTimeZone` if it named
   * a valid one, otherwise the browser's. Always a real IANA id, never
   * undefined, so nothing downstream has to decide what "no zone" means.
   *
   * **SSR:** with no `displayTimeZone` this is the *server's* zone on the
   * server and the *browser's* in the browser. Anything rendered from it must
   * therefore be gated on `displayZone` (below) or on `useIsClient()`.
   */
  readonly timeZone: string;
  /**
   * The zone to pass to the helpers that take an optional trailing
   * `timeZone` — `instantAt`, `instantPlus`, `formatInstant`,
   * `wallMinutesBetween`, `resolveView`, `projectEvents`.
   *
   * `undefined` when the host asked for no display zone, which is exactly the
   * value those helpers treat as "use the browser's wall clock". So the whole
   * feature is `..., g.displayZone)` appended at each call site, and the
   * default path stays the untouched original code.
   *
   * It is `undefined` whenever the resolved zone IS the browser's, including
   * when the host named that zone explicitly. Both branches draw the same
   * clock, so the collapse is invisible — but it means the value differs
   * between server and client, and only what it *draws* is stable. To branch
   * rendering, use `hasDisplayZone`.
   */
  readonly displayZone: string | undefined;
  /** Is the grid drawn in the browser's own zone? A fast-path flag; SSR-unstable. */
  readonly isLocalZone: boolean;
  /**
   * Did the host ask for a display zone at all? Derived from props alone, so
   * this is the SSR-stable flag: a zone label rendered behind it says the same
   * thing on the server and in the browser.
   */
  readonly hasDisplayZone: boolean;
  /** Extra gutter zone columns, normalised: object form, valid, deduped. */
  readonly timeZones: readonly TimeZoneColumn[];

  /** an instant → a `Date` whose local getters read the DISPLAY zone */
  toDisplay(t: InstantLike): Date;
  /** the inverse: a display-zone `Date` → epoch ms */
  fromDisplay(d: Date): number;
  /** now, on the display zone's clock */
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
  /** clamp absolute minutes into the visible window */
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
 * Resolve a config into the object everything downstream reads.
 *
 * Values are clamped rather than thrown on: a calendar that renders slightly
 * differently than you asked beats one that white-screens because a slider
 * passed `0`. The one relationship that can't be clamped independently is
 * `dayEndHour > dayStartHour`, so an inverted or empty range falls back to a
 * one-hour window starting at `dayStartHour`.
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

/**
 * The settings a component gets with no `<Kloq>` above it — the historical
 * constants exactly (64px, midnight to midnight, 15/5/15, en-US 12-hour).
 */
export const DEFAULT_SETTINGS: KloqSettings = createSettings();
