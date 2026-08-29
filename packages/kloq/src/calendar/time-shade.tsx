"use client";

/**
 * Time-awareness washes over the grid canvas: past wash, working-hours tint,
 * and the unavailable hatch. All pointer-transparent, above hour lines, below events.
 */

import { useEffect, useMemo, useState } from "react";
import { describeUnavailable } from "../lib/announce";
import { disabledBands } from "../lib/constraints";
import { useConstraints } from "./constraints-context";
import { useKloqSettings } from "./settings-context";

export interface WorkingHours {
  /** first working hour, inclusive (e.g. 9) */
  start: number;
  /** end of the working day, exclusive (e.g. 17) */
  end: number;
}

/**
 * "Now" in the display zone as minutes into the day; null until the first client tick.
 * Ticks align to wall-clock 30s boundaries so every consumer moves in the same frame.
 */
export function useNowMinutes(): number | null {
  const g = useKloqSettings();
  const [minutes, setMinutes] = useState<number | null>(null);
  const displayNow = g.displayNow;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const update = () => {
      const now = displayNow();
      setMinutes(now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60);
      timer = setTimeout(update, 30_000 - (Date.now() % 30_000));
    };
    update();
    return () => clearTimeout(timer);
  }, [displayNow]);
  return minutes;
}

interface TimeShadeProps {
  /** column showing today, or -1 (nothing is "past" in a future-only view) */
  todayIndex: number;
  dayCount: number;
  /** false disables the working-hours tint entirely */
  workingHours: WorkingHours | false;
}

// visually hidden but not from AT; inline so it survives a host without the stylesheet
const SR_ONLY = {
  position: "absolute",
  width: "1px",
  height: "1px",
  margin: "-1px",
  padding: 0,
  border: 0,
  overflow: "hidden",
  clip: "rect(0 0 0 0)",
  clipPath: "inset(50%)",
  whiteSpace: "nowrap",
} as const;

export function TimeShade({ todayIndex, dayCount, workingHours }: TimeShadeProps) {
  const g = useKloqSettings();
  const { constraints, days } = useConstraints();
  const minutes = useNowMinutes();
  const colPct = 100 / dayCount;
  const bottom = g.canvasHeight;

  /* Sampled across the visible range at the SNAP resolution, so the hatch's
     edge is exactly where a drag will stop. Memoised on the things that can
     move it — never computed in the drag loop, which reads the same
     `Constraints` object directly and probes only the one slot it needs. */
  const bands = useMemo(
    () =>
      disabledBands({ days: days as Date[] }, constraints, {
        dayStartMin: g.dayStartMin,
        dayEndMin: g.dayEndMin,
        stepMinutes: g.snapMinutes,
        toInstant: g.fromDisplay,
      }),
    [days, constraints, g.dayStartMin, g.dayEndMin, g.snapMinutes, g.fromDisplay],
  );
  // clamp into the visible window: a clipped day range would give negative offsets
  const y = (min: number) => g.minutesToPx(g.clampMinutes(min));

  return (
    <>
      {workingHours ? (
        <>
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

      {bands.map((b) => (
        <div
          key={`${b.dayIndex}:${b.startMin}`}
          aria-hidden
          className="cal-blocked"
          data-cal-blocked=""
          style={{
            top: y(b.startMin),
            height: y(b.endMin) - y(b.startMin),
            left: `${b.dayIndex * colPct}%`,
            width: `${colPct}%`,
          }}
        />
      ))}
      {/* …and the same information without pixels. The hatch says "not here"
          to anyone who can see it; this says it to everyone else. A list
          rather than one sentence, so a screen reader can step through the
          unavailable periods the way it steps through the events. */}
      {bands.length > 0 ? (
        <ul style={SR_ONLY} data-kloq-unavailable="">
          {bands.map((b) => (
            <li key={`${b.dayIndex}:${b.startMin}`}>
              {describeUnavailable({
                day: days[b.dayIndex]?.toLocaleDateString(g.locale, {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                }),
                time: g.formatRange(b.startMin, b.endMin),
              })}
            </li>
          ))}
        </ul>
      ) : null}

      {/* past wash is client-only */}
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
