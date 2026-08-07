"use client";

/**
 * multi-tz-gutter — a `TimeGutter` slot that shows the same axis in several
 * time zones at once.
 *
 * Two things make this different from the naive version:
 *
 * 1. **Offsets come from `Intl`, not arithmetic.** Rounding
 *    `getTimezoneOffset() / 60` is wrong for every half- and quarter-hour
 *    zone — Asia/Kolkata (+5:30), Asia/Kathmandu (+5:45),
 *    Pacific/Chatham (+12:45) — and wrong for everyone twice a year at a DST
 *    boundary. We format a real instant in each zone instead.
 *
 * 2. **The local column stays the source of truth.** Label rows are
 *    positioned with the `minutesToPx` the grid hands in, so the local
 *    column always lines up with the hour rules. Foreign zones with a
 *    fractional offset legitimately read `:30`/`:45` against those lines —
 *    that's the correct answer, not a bug to round away.
 */

import { cn } from "../lib/utils";
import type { TimeGutterProps } from "./slots";

/** Wall-clock time of an instant in a given IANA zone. */
export function zoneTimeAt(
  instant: Date,
  timeZone: string,
): { hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "numeric",
    hour12: false,
  }).formatToParts(instant);
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? "0");
  // hourCycle h23 still emits "24" for midnight in some engines
  return { hour: get("hour") % 24, minute: get("minute") };
}

/**
 * Short zone label for the column heading — "BST", "PDT", "GMT+5:30".
 * `Intl` already picks the DST-correct abbreviation for the instant.
 */
export function zoneAbbr(instant: Date, timeZone: string): string {
  const part = new Intl.DateTimeFormat("en-US", {
    timeZone,
    timeZoneName: "short",
  })
    .formatToParts(instant)
    .find((p) => p.type === "timeZoneName");
  return part?.value ?? timeZone.split("/").pop()?.replace(/_/g, " ") ?? timeZone;
}

/** True when the zone is offset from local by a non-whole hour. */
export function hasFractionalOffset(instant: Date, timeZone: string): boolean {
  return zoneTimeAt(instant, timeZone).minute !== instant.getMinutes();
}

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Hour label. Minutes are shown only when the zone is offset fractionally —
 * a column of "9:00 10:00 11:00" is noise when every row is on the hour.
 */
export function formatZoneTime(
  hour: number,
  minute: number,
  hour12: boolean,
): string {
  if (!hour12) return minute === 0 ? `${pad(hour)}` : `${pad(hour)}:${pad(minute)}`;
  const period = hour < 12 ? "AM" : "PM";
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return minute === 0 ? `${h} ${period}` : `${h}:${pad(minute)} ${period}`;
}

export interface TimeZoneColumn {
  /** IANA zone id, e.g. "Asia/Tokyo" */
  timeZone: string;
  /** Override the auto-derived heading ("BST", "JST", …) */
  label?: string;
}

export interface MultiTimeZoneGutterProps extends TimeGutterProps {
  /**
   * Extra zones, rendered left of the local column in the order given.
   * The local column is always rightmost and always the axis truth.
   */
  zones?: (string | TimeZoneColumn)[];
  /** 12- or 24-hour labels. Default 12-hour, matching the built-in gutter. */
  hour12?: boolean;
  /**
   * The day the axis represents. Offsets are DST-dependent, so this decides
   * whether London reads GMT or BST. Defaults to today.
   *
   * The `TimeGutter` slot contract does not carry a date yet, so a gutter
   * placed in a week view showing a DST changeover will use today's offset
   * for every column until it does.
   */
  date?: Date;
}

const norm = (z: string | TimeZoneColumn): TimeZoneColumn =>
  typeof z === "string" ? { timeZone: z } : z;

export function MultiTimeZoneGutter({
  minutesToPx,
  startHour,
  endHour,
  height,
  zones = [],
  hour12 = true,
  date,
}: MultiTimeZoneGutterProps) {
  const columns = zones.map(norm);

  // local midnight of the represented day — every row is an offset from here
  const midnight = new Date(date ?? new Date());
  midnight.setHours(0, 0, 0, 0);

  const hours: number[] = [];
  for (let h = Math.max(1, startHour); h < endHour; h++) hours.push(h);

  const instantAtHour = (h: number) =>
    new Date(midnight.getTime() + h * 60 * 60 * 1000);
  const noonish = instantAtHour(12); // a stable instant for the headings

  const fractional = columns.map((c) => hasFractionalOffset(noonish, c.timeZone));
  // each foreign column needs room for "12:45 AM"; local needs "12 PM"
  const width = 56 + columns.reduce((w, _, i) => w + (fractional[i] ? 62 : 46), 0);

  return (
    <div
      aria-hidden
      className="relative shrink-0 select-none"
      style={{ height, width }}
    >
      {/* headings */}
      <div className="absolute inset-x-0 top-1 flex items-baseline justify-between px-2">
        {columns.map((c) => (
          <span
            key={c.timeZone}
            className="text-[9px] font-medium uppercase tracking-wide text-muted-foreground/50"
          >
            {c.label ?? zoneAbbr(noonish, c.timeZone)}
          </span>
        ))}
        <span className="text-[9px] font-medium uppercase tracking-wide text-muted-foreground/50">
          local
        </span>
      </div>

      {hours.map((hour) => {
        const instant = instantAtHour(hour);
        return (
          <span
            key={hour}
            className="absolute inset-x-0 flex -translate-y-1/2 items-baseline justify-between px-2 text-[11px] tabular-nums"
            style={{ top: minutesToPx(hour * 60) }}
          >
            {columns.map((c) => {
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
                  {formatZoneTime(zh, zm, hour12)}
                </span>
              );
            })}
            <span className="pr-0.5 text-muted-foreground/70">
              {formatZoneTime(hour, 0, hour12)}
            </span>
          </span>
        );
      })}
    </div>
  );
}

/**
 * Bind zones once and hand the result straight to `components.TimeGutter`:
 *
 * ```tsx
 * <Chrono components={{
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
