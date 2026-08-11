"use client";

import { useKloqSettings } from "./settings-context";
import { useNowMinutes } from "./time-shade";

/** Current-time line across today's column. Tracks real time, 30s cadence. */
export interface NowIndicatorProps {
  /** column showing today, or -1 */
  todayIndex: number;
  /** visible column count from the view descriptor */
  dayCount: number;
}

export function NowIndicator({ todayIndex, dayCount }: NowIndicatorProps) {
  const g = useKloqSettings();
  const minutes = useNowMinutes();

  // client-only — avoids SSR/client time mismatch
  if (minutes === null || todayIndex < 0) return null;
  // a clipped day range can put "now" outside the canvas entirely — draw no
  // line rather than one pinned to an edge it is not actually at
  if (minutes < g.dayStartMin || minutes > g.dayEndMin) return null;

  const pct = 100 / dayCount;
  return (
    <div
      className="pointer-events-none absolute z-20 flex items-center"
      style={{
        top: g.minutesToPx(minutes),
        left: `${todayIndex * pct}%`,
        width: `${pct}%`,
      }}
    >
      {/* The line is pure colour and position: to anything that isn't looking
          at it, the grid has no "now" at all. This is its text alternative —
          static content, not a live region, so it is there to be found rather
          than announced every thirty seconds. */}
      <span className="sr-only" suppressHydrationWarning>
        Current time, {g.formatMinutes(Math.round(minutes))}
      </span>
      <span aria-hidden className="-ml-[3px] size-1.5 rounded-full bg-red-500" />
      <span aria-hidden className="h-px flex-1 bg-red-500" />
    </div>
  );
}
