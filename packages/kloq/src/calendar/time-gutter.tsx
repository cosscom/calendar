"use client";

export interface TimeGutterProps {
  /**
   * Contract with the engine's grid math — the scale is handed in so a
   * custom gutter cannot drift from it. `minutesToPx` is THE px↔time
   * mapping; labels must be positioned with it, not re-derived.
   */
  minutesToPx: (min: number) => number;
  /** first labeled hour (inclusive) */
  startHour: number;
  /** end of the axis (exclusive for labels) */
  endHour: number;
  /** total axis height in px, = minutesToPx(endHour * 60) */
  height: number;
}

export function TimeGutter({
  minutesToPx,
  startHour,
  endHour,
  height,
}: TimeGutterProps) {
  const hours: number[] = [];
  for (let h = Math.max(1, startHour); h < endHour; h++) hours.push(h);
  return (
    <div
      aria-hidden
      className="relative w-14 shrink-0 select-none"
      style={{ height }}
    >
      {hours.map((hour) => {
        const label =
          hour === 12 ? "12 PM" : hour < 12 ? `${hour} AM` : `${hour - 12} PM`;
        return (
          <span
            key={hour}
            className="absolute right-2.5 -translate-y-1/2 text-[11px] tabular-nums text-muted-foreground/70"
            style={{ top: minutesToPx(hour * 60) }}
          >
            {label}
          </span>
        );
      })}
    </div>
  );
}
