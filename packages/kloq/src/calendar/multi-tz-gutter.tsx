"use client";

/**
 * multi-tz-gutter — the hour axis in several zones at once.
 * Offsets come from `Intl` via `lib/timezone`; each row is resolved from a real instant.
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

/** Wall-clock time of an instant in a given IANA zone. */
export function zoneTimeAt(
  instant: Date | number,
  timeZone: string,
): { hour: number; minute: number } {
  const w = wallClockIn(instant, timeZone);
  return { hour: w.hour, minute: w.minute };
}

/** True when `timeZone` is offset from `relativeTo` (default: browser zone) by a non-whole hour. */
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

export const formatZoneTime = hourLabel;

/** Width of the single-zone gutter, in px — Tailwind's `w-14`. */
export const GUTTER_WIDTH = 56;

/**
 * Gutter width with these extra columns. `<Kloq>` publishes it as `--kloq-gutter-width`
 * so headers and the all-day lane can indent to match.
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
  /** extra zones, left of the main column; omit to use the calendar's `timeZones` */
  zones?: (string | TimeZoneColumn)[];
  /** 12- or 24-hour labels for the foreign columns; defaults to the calendar's `hour12` */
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

  const instantAtHour = (h: number) => {
    const d = new Date(day);
    // wall-clock addition, not ms arithmetic: DST changeover days would slide every row
    d.setHours(h, 0, 0, 0);
    return g.fromDisplay(d);
  };

  /* In-gutter headings survive ONLY on the hand-wired slot path (`zones`
     passed explicitly): the built-in path labels its columns in the sticky
     corner (`GutterZoneLabels`) — headings drawn here scroll away with the
     canvas. */
  const showHeadings = zones !== undefined;

  const hours: number[] = [];
  // hour 0's label would collide with the in-gutter headings
  const firstHour = showHeadings ? Math.max(1, startHour) : startHour;
  for (let h = firstHour; h < endHour; h++) hours.push(h);
  const noonish = instantAtHour(12);

  /* Without a display zone, fractional-offset detection reads the RUNTIME's
     zone — a UTC server and a +5:30 viewer would disagree on the width and
     mismatch on hydration. Until the client resolves, use the whole-hour
     width; the fractional widening lands with the labels. */
  const width = zonesReady
    ? multiZoneGutterWidth(columns, noonish, g.timeZone)
    : GUTTER_WIDTH + columns.length * 46;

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
              if (!zonesReady) return <span key={c.timeZone} />;
              const { hour: zh, minute: zm } = zoneTimeAt(instant, c.timeZone);
              return (
                <span
                  key={c.timeZone}
                  className={cn(
                    "text-muted-foreground/45",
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

// deliberately not `normalizeZoneColumns`: an unknown zone should show up empty, not vanish
const normalizeLocal = (zones: (string | TimeZoneColumn)[]): TimeZoneColumn[] =>
  zones.map((z) => (typeof z === "string" ? { timeZone: z } : z));

/**
 * Bind zones once and hand the result to `components.TimeGutter`.
 * Prefer `<Kloq timeZones={[...]} />` unless one instance needs a different zone list.
 */
export function createMultiTimeZoneGutter(
  zones: (string | TimeZoneColumn)[],
  opts: { hour12?: boolean } = {},
) {
  return function BoundMultiTimeZoneGutter(props: TimeGutterProps) {
    return <MultiTimeZoneGutter {...props} zones={zones} {...opts} />;
  };
}
