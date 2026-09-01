"use client";

/** timeline-header — the two-tier tick strip above the rows. */

import { useMemo } from "react";
import { createHorizontalAxis, ticksOf, type TimelineWindow } from "../lib/timeline-window";
import { cn } from "../lib/utils";

export interface TimelineHeaderProps {
  window: TimelineWindow;
  locale?: string;
  /** px width of the sticky resource gutter, so the ticks line up with the canvas */
  gutterWidth: number;
}

export function TimelineHeader({ window, locale, gutterWidth }: TimelineHeaderProps) {
  const axis = useMemo(() => createHorizontalAxis(window), [window]);
  const ticks = useMemo(() => ticksOf(window, locale), [window, locale]);

  return (
    <div className="flex border-b border-border" data-slot="timeline-header">
      <div style={{ width: gutterWidth, flex: "0 0 auto" }} />
      <div className="relative" style={{ width: axis.extentPx, height: 32 }}>
        {ticks.map((tick) => (
          <div
            key={tick.min}
            className={cn(
              "absolute top-0 h-full border-l tabular-nums",
              tick.major ? "border-border" : "border-border/40",
            )}
            style={{ left: axis.toPx(tick.min) }}
          >
            {tick.major ? (
              <span className="pl-1.5 text-xs text-muted-foreground">
                {tick.label}
              </span>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
