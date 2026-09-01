"use client";

/** timeline-now — the vertical equivalent of `../calendar/now-indicator.tsx`. */

import { useEffect, useState } from "react";
import { useKloqSettings } from "../calendar/settings-context";
import { displayDate, minutesOfDate } from "../lib/instant";
import {
  instantAtMinute,
  minutesFromStart,
  type TimelineWindow,
} from "../lib/timeline-window";
import type { KloqAxis } from "../lib/axis";

/**
 * Minutes from the window's own origin to "now", ticking every 30s; null
 * until the first client tick. `window.start`/`end` are real instants (not
 * display-zone-shifted), so this reads real wall-clock time, same as the
 * window's own bounds — the display zone only matters when formatting a
 * label off the result.
 */
function useNowInWindow(window: TimelineWindow): number | null {
  const [min, setMin] = useState<number | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const update = () => {
      setMin(minutesFromStart(window, Date.now()));
      timer = setTimeout(update, 30_000 - (Date.now() % 30_000));
    };
    update();
    return () => clearTimeout(timer);
  }, [window]);
  return min;
}

export interface TimelineNowProps {
  window: TimelineWindow;
  axis: KloqAxis;
  /** px width of the sticky resource gutter the line sits past */
  gutterWidth: number;
}

/** A single vertical line + dot spanning every row, shown only when "now" falls inside the window. */
export function TimelineNow({ window, axis, gutterWidth }: TimelineNowProps) {
  const g = useKloqSettings();
  const min = useNowInWindow(window);

  if (min === null || min < axis.startMin || min > axis.endMin) return null;

  const nowOfDay = minutesOfDate(
    displayDate(instantAtMinute(window, min), g.displayZone),
  );

  return (
    <div
      aria-hidden={false}
      className="pointer-events-none absolute inset-y-0 z-20"
      style={{ left: gutterWidth + axis.toPx(min) }}
    >
      <span className="sr-only" suppressHydrationWarning>
        Current time, {g.formatMinutes(Math.round(nowOfDay))}
      </span>
      <span
        aria-hidden
        className="absolute -top-[3px] -ml-[3px] size-1.5 rounded-full bg-red-500"
      />
      <span aria-hidden className="absolute inset-y-0 w-px bg-red-500" />
    </div>
  );
}
