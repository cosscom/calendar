"use client";

/**
 * multi-tz-gutter — the hour axis in several zones at once.
 *
 * Reached two ways, and the first is now the normal one:
 *
 *  1. `<Kloq timeZones={["America/Los_Angeles", "Asia/Tokyo"]} />` — the
 *     built-in `TimeGutter` delegates here as soon as the prop is set.
 *  2. `components={{ TimeGutter: createMultiTimeZoneGutter([...]) }}` — the
 *     original hand-wired slot, kept working for anyone already on it.
 *
 * Three things make this different from the naive version:
 *
 * 1. **Offsets come from `Intl`, not arithmetic.** Rounding
 *    `getTimezoneOffset() / 60` is wrong for every half- and quarter-hour
 *    zone — Asia/Kolkata (+5:30), Asia/Kathmandu (+5:45),
 *    Pacific/Chatham (+12:45) — and wrong for everyone twice a year at a DST
 *    boundary. Every reading here goes through `lib/timezone`.
 *
 * 2. **The main column stays the source of truth.** Label rows are
 *    positioned with the `minutesToPx` the grid hands in, so that column
 *    always lines up with the hour rules. Foreign zones with a fractional
 *    offset legitimately read `:30`/`:45` against those lines — that's the
 *    correct answer, not a bug to round away.
 *
 * 3. **Each row is resolved from a REAL INSTANT on the represented day.**
 *    The axis is wall-clock, so "09:00 on the grid" is not a moment until you
 *    say which day and which zone — `settings.fromDisplay` turns the row back
 *    into an instant, and that instant is what each foreign zone formats.
 *    This is what makes a week containing a changeover come out right; the
 *    date arrives as `TimeGutterProps.date` or through `useGutterDate()`.
 */

import { cn } from "../lib/utils";
import { useIsClient } from "../lib/use-is-client";
import { useKloqSettings } from "./settings-context";
import {
  hourLabel,
  wallClockIn,
  zoneAbbr as zoneAbbrOf,
  zoneOffsetMinutes,
  type TimeZoneColumn,
} from "../lib/timezone";
import { useGutterDate, type TimeGutterProps } from "./time-gutter";

export type { TimeZoneColumn };
export { zoneAbbr } from "../lib/timezone";

/**
 * Wall-clock time of an instant in a given IANA zone.
 * Kept as the package's original name for this; `wallClockIn` in
 * `lib/timezone` is the same reading with the date attached.
 */
export function zoneTimeAt(
  instant: Date | number,
  timeZone: string,
): { hour: number; minute: number } {
  const w = wallClockIn(instant, timeZone);
  return { hour: w.hour, minute: w.minute };
}

/**
 * True when `timeZone` is offset from `relativeTo` by a non-whole hour — i.e.
 * when its column will read `:30`/`:45` against hour rules drawn in
 * `relativeTo`, and so needs the extra label width.
 *
 * `relativeTo` defaults to the browser's zone, which is what the axis was
 * always drawn in; the gutter passes the DISPLAY zone, which is what it is
 * drawn in now.
 */
export function hasFractionalOffset(
  instant: Date | number,
  timeZone: string,
  relativeTo?: string,
): boolean {
  const base = relativeTo
    ? zoneOffsetMinutes(instant, relativeTo)
    : -new Date(instant).getTimezoneOffset();
  return (zoneOffsetMinutes(instant, timeZone) - base) % 60 !== 0;
}

/**
 * Hour label. Minutes are shown only when the row is not on the hour — a
 * column of "9:00 10:00 11:00" is noise when every row is whole.
 */
export const formatZoneTime = hourLabel;

/** Width of the single-zone gutter, in px — Tailwind's `w-14`. */
export const GUTTER_WIDTH = 56;

/**
 * How wide the gutter renders with these extra columns.
 *
 * Exported because the gutter is not the only thing that has to know: the day
 * headers and the all-day lane indent by exactly this much, and they are
 * rendered by surfaces that never see the gutter. `<Kloq>` publishes the
 * answer as the `--kloq-gutter-width` custom property on its root.
 *
 * A column offset from the display zone by a whole hour reads `"9 AM"`; one
 * offset fractionally reads `"12:45 AM"` and needs the wider slot.
 */
export function multiZoneGutterWidth(
  columns: readonly TimeZoneColumn[],
  instant: Date | number,
  relativeTo?: string,
): number {
  let w = GUTTER_WIDTH;
  for (const c of columns) {
    w += hasFractionalOffset(instant, c.timeZone, relativeTo) ? 62 : 46;
  }
  return w;
}

export interface MultiTimeZoneGutterProps extends TimeGutterProps {
  /**
   * Extra zones, rendered left of the main column in the order given. The
   * main column is always rightmost and always the axis truth.
   *
   * Omit and the calendar's own `timeZones` prop is used, which is how the
   * built-in gutter reaches this component.
   */
  zones?: (string | TimeZoneColumn)[];
  /**
   * 12- or 24-hour labels for the foreign columns. Omit and the calendar's
   * `hour12` setting decides (defaulting, as everything else does, to 12).
   */
  hour12?: boolean;
}

export function MultiTimeZoneGutter({
  minutesToPx,
  startHour,
  endHour,
  height,
  formatHour,
  date,
  zones,
  hour12,
}: MultiTimeZoneGutterProps) {
  const g = useKloqSettings();
  const contextDate = useGutterDate();
  const isClient = useIsClient();
  const columns = zones ? normalizeLocal(zones) : g.timeZones;
  const use12 = hour12 ?? g.hour12 ?? true;

  /* With a display zone, every row's instant is pure zone math the server
     and the browser agree on. WITHOUT one, the axis is the browser's own
     clock — `fromDisplay` degrades to `getTime()` in the runtime's zone —
     and a server in UTC resolves "8 AM on the grid" to a different instant
     than a viewer in Denver, so every foreign cell (text AND the midnight
     bolding) mismatches on hydration. Those readings wait a render; the
     main column is plain hour arithmetic and never has to. */
  const zonesReady = g.hasDisplayZone || isClient;

  /* The represented day, as a DISPLAY-ZONE date — i.e. one of `view.days`.
     Falling back to "now in the display zone" keeps a standalone render
     (a story, a test) honest rather than silently using the browser's day. */
  const day = date ?? contextDate ?? g.displayNow();

  /** The real instant at which the grid's `h` o'clock rule falls, this day. */
  const instantAtHour = (h: number) => {
    const d = new Date(day);
    // wall-clock addition, not `+ h * 3600e3`: on a day the display zone
    // changes offset, ms arithmetic would slide every row by an hour
    d.setHours(h, 0, 0, 0);
    return g.fromDisplay(d);
  };

  const hours: number[] = [];
  for (let h = Math.max(1, startHour); h < endHour; h++) hours.push(h);
  const noonish = instantAtHour(12); // a stable instant for the headings

  const width = multiZoneGutterWidth(columns, noonish, g.timeZone);

  /* In-gutter headings survive ONLY on the hand-wired slot path (`zones`
     passed explicitly): a standalone gutter has no header corner to speak
     from. The built-in path labels its columns in the STICKY corner instead
     (`GutterZoneLabels`) — headings drawn here scroll away with the canvas,
     which is how three time columns ended up captionless under the all-day
     bar the moment the grid was scrolled anywhere useful. */
  const showHeadings = zones !== undefined;
  /* Only labelled when the host asked for a display zone: with none, the
     value would be the server's zone on the server and the viewer's in the
     browser, i.e. a hydration mismatch printed in the corner. */
  const mainLabel = g.hasDisplayZone ? g.zoneLabel(noonish) : "local";

  return (
    <div
      aria-hidden
      className="relative shrink-0 select-none"
      style={{ height, width }}
    >
      {showHeadings ? (
        <div className="absolute inset-x-0 top-1 flex items-baseline justify-between px-2">
          {columns.map((c) => (
            <span
              key={c.timeZone}
              suppressHydrationWarning
              className="text-[9px] font-medium uppercase tracking-wide text-muted-foreground/50"
            >
              {c.label ?? zoneAbbrOf(noonish, c.timeZone)}
            </span>
          ))}
          <span className="text-[9px] font-medium uppercase tracking-wide text-muted-foreground/50">
            {mainLabel}
          </span>
        </div>
      ) : null}

      {hours.map((hour) => {
        const instant = instantAtHour(hour);
        return (
          <span
            key={hour}
            className="absolute inset-x-0 flex -translate-y-1/2 items-baseline justify-between px-2 text-[11px] tabular-nums"
            style={{ top: minutesToPx(hour * 60) }}
          >
            {columns.map((c) => {
              // pre-hydration placeholder: keeps the row's justify-between
              // geometry so the labels fill in without a reflow
              if (!zonesReady) return <span key={c.timeZone} />;
              const { hour: zh, minute: zm } = zoneTimeAt(instant, c.timeZone);
              return (
                <span
                  key={c.timeZone}
                  className={cn(
                    "text-muted-foreground/45",
                    // a foreign midnight is a day boundary — worth seeing
                    zh === 0 && "font-medium text-muted-foreground/70",
                  )}
                >
                  {hourLabel(zh, zm, use12)}
                </span>
              );
            })}
            <span className="pr-0.5 text-muted-foreground/70">
              {formatHour ? formatHour(hour) : hourLabel(hour, 0, use12)}
            </span>
          </span>
        );
      })}
    </div>
  );
}

/**
 * Local normalisation for the hand-wired path. Deliberately NOT
 * `normalizeZoneColumns`: a slot author who passed a zone this runtime does
 * not know should see an empty column and go looking, not have it silently
 * disappear the way a config prop does.
 */
const normalizeLocal = (zones: (string | TimeZoneColumn)[]): TimeZoneColumn[] =>
  zones.map((z) => (typeof z === "string" ? { timeZone: z } : z));

/**
 * Bind zones once and hand the result straight to `components.TimeGutter`.
 *
 * Prefer `<Kloq timeZones={[...]} />` — it needs no slot at all. This stays
 * for a host that wants a *different* zone list in one instance than its
 * config says, or that is already using it.
 *
 * ```tsx
 * <Kloq components={{
 *   TimeGutter: createMultiTimeZoneGutter(["America/Los_Angeles", "Asia/Tokyo"]),
 * }} />
 * ```
 */
export function createMultiTimeZoneGutter(
  zones: (string | TimeZoneColumn)[],
  opts: { hour12?: boolean } = {},
) {
  return function BoundMultiTimeZoneGutter(props: TimeGutterProps) {
    return <MultiTimeZoneGutter {...props} zones={zones} {...opts} />;
  };
}
