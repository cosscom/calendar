"use client";

import { createContext, useContext } from "react";
import { useKloqSettings } from "./settings-context";
import { MultiTimeZoneGutter } from "./multi-tz-gutter";

export interface TimeGutterProps {
  /**
   * Contract with the engine's grid math — the scale is handed in so a
   * custom gutter cannot drift from it. `minutesToPx` is THE px↔time
   * mapping; labels must be positioned with it, not re-derived.
   *
   * It takes ABSOLUTE minutes from midnight and already accounts for a
   * clipped day range: with `dayStartHour: 7`, `minutesToPx(7 * 60)` is 0.
   */
  minutesToPx: (min: number) => number;
  /** first labeled hour (inclusive) */
  startHour: number;
  /** end of the axis (exclusive for labels) */
  endHour: number;
  /** total axis height in px, = minutesToPx(endHour * 60) */
  height: number;
  /**
   * Label for an hour, honouring the calendar's `locale`/`hour12`. Optional
   * so a gutter written before configurable formatting still type-checks;
   * `<Kloq>` always passes it, and the fallback is the legacy en-US clock.
   */
  formatHour?: (hour: number) => string;
  /**
   * **The day this axis represents**, as a display-zone `Date` (i.e. one of
   * `view.days`).
   *
   * A gutter that shows a second zone cannot be correct without it: whether
   * London reads GMT or BST against a given hour rule depends on the date,
   * and the answer changes mid-week twice a year. Before this existed the
   * multi-zone gutter used *today's* offsets for every column, so the week of
   * a changeover was an hour wrong on one side of it.
   *
   * `<Kloq>` supplies it through context whether or not the surface passes it
   * as a prop, so a custom gutter can rely on it either way — a prop wins,
   * and `useGutterDate()` is the fallback.
   *
   * One axis serves every visible column, so on a week that straddles a
   * changeover it is necessarily ONE day's offsets. The choice is today's
   * column when today is on screen, else the first — see `gutterDateFor`.
   */
  date?: Date;
}

/**
 * The represented day, supplied by `<Kloq>` for whatever gutter is mounted.
 *
 * A context rather than a prop because the time grid renders the gutter, and
 * the grid is handed columns rather than a date-bearing view descriptor.
 * `TimeGutterProps.date` remains the contract; this is how it gets filled in
 * without every intermediate surface having to forward it.
 */
const GutterDateContext = createContext<Date | undefined>(undefined);

export const GutterDateProvider = GutterDateContext.Provider;

/** The day the axis represents, or `undefined` outside a `<Kloq>`. */
export function useGutterDate(): Date | undefined {
  return useContext(GutterDateContext);
}

/**
 * Which of the visible days the one shared axis should speak for: today when
 * today is on screen, otherwise the first column.
 *
 * Today is the right default because it is the day whose offsets a viewer is
 * checking against right now — "what time is it there" is a question about
 * now far more often than about Thursday.
 */
export function gutterDateFor(
  days: readonly Date[] | undefined,
  todayIndex: number,
): Date | undefined {
  if (!days?.length) return undefined;
  return days[todayIndex >= 0 && todayIndex < days.length ? todayIndex : 0];
}

/** Midday on a display-zone day, as a real instant. `undefined` → now. */
function noonOn(
  day: Date | undefined,
  g: { fromDisplay: (d: Date) => number },
): number | undefined {
  if (!day) return undefined;
  const d = new Date(day);
  d.setHours(12, 0, 0, 0);
  return g.fromDisplay(d);
}

const legacyHour = (hour: number) =>
  hour === 12 ? "12 PM" : hour < 12 ? `${hour} AM` : `${hour - 12} PM`;

/**
 * The hour axis.
 *
 * Delegates to `MultiTimeZoneGutter` as soon as the host configures
 * `timeZones` — one component, one prop, rather than a slot a consumer has to
 * hand-wire. A `components.TimeGutter` override still replaces both.
 */
export function TimeGutter(props: TimeGutterProps) {
  const g = useKloqSettings();
  if (g.timeZones.length > 0) return <MultiTimeZoneGutter {...props} />;
  return <SingleZoneGutter {...props} />;
}

function SingleZoneGutter({
  minutesToPx,
  startHour,
  endHour,
  height,
  formatHour = legacyHour,
  date,
}: TimeGutterProps) {
  const g = useKloqSettings();
  const contextDate = useGutterDate();
  const hours: number[] = [];
  for (let h = startHour; h < endHour; h++) hours.push(h);
  /* The zone label is rendered only when the host asked for a display zone —
     `hasDisplayZone` is derived from props alone, so the server and the
     browser agree on it. Keying it off "is this the browser's zone" would
     make the corner label a hydration mismatch on any zone-aware page. */
  const day = date ?? contextDate;
  // read at midday, not midnight: on a changeover day midnight can still be
  // on the old side of the transition and the corner would say "GMT" for a
  // grid drawn in BST
  const label = g.hasDisplayZone ? g.zoneLabel(noonOn(day, g)) : null;
  return (
    <div
      aria-hidden
      className="relative w-14 shrink-0 select-none"
      style={{ height }}
    >
      {label ? (
        <span className="absolute right-2.5 top-1 text-[9px] font-medium uppercase tracking-wide text-muted-foreground/50">
          {label}
        </span>
      ) : null}
      {hours.map((hour) => (
        <span
          key={hour}
          className="absolute right-2.5 -translate-y-1/2 text-[11px] tabular-nums text-muted-foreground/70"
          style={{ top: minutesToPx(hour * 60) }}
        >
          {formatHour(hour)}
        </span>
      ))}
    </div>
  );
}
