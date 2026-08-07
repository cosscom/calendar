"use client";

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
}

const legacyHour = (hour: number) =>
  hour === 12 ? "12 PM" : hour < 12 ? `${hour} AM` : `${hour - 12} PM`;

export function TimeGutter({
  minutesToPx,
  startHour,
  endHour,
  height,
  formatHour = legacyHour,
}: TimeGutterProps) {
  const hours: number[] = [];
  for (let h = startHour; h < endHour; h++) hours.push(h);
  return (
    <div
      aria-hidden
      className="relative w-14 shrink-0 select-none"
      style={{ height }}
    >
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
