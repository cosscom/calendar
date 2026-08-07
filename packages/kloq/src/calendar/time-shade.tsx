"use client";

/**
 * Time-awareness washes over the grid canvas.
 *
 * - Past wash: everything before *now* — full-height on columns left of
 *   today, and today's column down to the now-line. Its bottom edge IS the
 *   now-line: both update on the same 30s cadence, so the boundary between
 *   past and future never drifts from the red line.
 * - Working-hours tint: a barely-there wash outside `workingHours`
 *   (default 9–17), across every column.
 *
 * Both are theme-derived (color-mix on coss tokens), pointer-transparent,
 * and sit above the hour lines but below every event block.
 */

import { useEffect, useState } from "react";
import { useKloqSettings } from "./settings-context";

export interface WorkingHours {
  /** first working hour, inclusive (e.g. 9) */
  start: number;
  /** end of the working day, exclusive (e.g. 17) */
  end: number;
}

/** Same cadence as the now indicator — the shade and the line move together. */
export function useNowMinutes(): number | null {
  const [minutes, setMinutes] = useState<number | null>(null);
  useEffect(() => {
    const update = () => {
      const now = new Date();
      setMinutes(
        now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60,
      );
    };
    update();
    const t = setInterval(update, 30_000);
    return () => clearInterval(t);
  }, []);
  return minutes;
}

interface TimeShadeProps {
  /** column showing today, or -1 (nothing is "past" in a future-only view) */
  todayIndex: number;
  dayCount: number;
  /** false disables the working-hours tint entirely */
  workingHours: WorkingHours | false;
}

export function TimeShade({ todayIndex, dayCount, workingHours }: TimeShadeProps) {
  const g = useKloqSettings();
  const minutes = useNowMinutes();
  const colPct = 100 / dayCount;
  const bottom = g.canvasHeight;
  // every band is clamped into the visible window first: with a clipped day
  // range (7am-8pm) the 9-17 tint has nothing to draw above 7am, and an
  // unclamped `minutesToPx` would hand it a negative offset
  const y = (min: number) => g.minutesToPx(g.clampMinutes(min));

  return (
    <>
      {workingHours ? (
        <>
          {/* before working hours */}
          <div
            aria-hidden
            className="cal-offhours"
            style={{
              top: 0,
              height: y(workingHours.start * 60),
              left: 0,
              width: "100%",
            }}
          />
          {/* after working hours */}
          <div
            aria-hidden
            className="cal-offhours"
            style={{
              top: y(workingHours.end * 60),
              height: bottom - y(workingHours.end * 60),
              left: 0,
              width: "100%",
            }}
          />
        </>
      ) : null}

      {/* past wash — client-only (now is unknowable on the server) */}
      {minutes !== null && todayIndex >= 0 ? (
        <>
          {todayIndex > 0 ? (
            <div
              aria-hidden
              className="cal-past-shade"
              style={{
                top: 0,
                height: bottom,
                left: 0,
                width: `${todayIndex * colPct}%`,
              }}
            />
          ) : null}
          <div
            aria-hidden
            className="cal-past-shade"
            style={{
              top: 0,
              height: y(minutes),
              left: `${todayIndex * colPct}%`,
              width: `${colPct}%`,
            }}
          />
        </>
      ) : null}
    </>
  );
}
