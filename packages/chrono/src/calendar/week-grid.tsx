"use client";

import type React from "react";
import type { EventLayout } from "./event-block";
import { useSlots } from "./slots";
import { TimeShade, type WorkingHours } from "./time-shade";
import {
  DAY_END_HOUR,
  minutesToPx,
  type CalEvent,
} from "../lib/calendar-types";


const CANVAS_HEIGHT = minutesToPx(DAY_END_HOUR * 60);

/**
 * Overlap layout — cluster events that overlap in time, then greedily assign
 * columns within each cluster.
 */
function layoutDay(dayEvents: CalEvent[]): Map<string, EventLayout> {
  const out = new Map<string, EventLayout>();
  const sorted = [...dayEvents].sort(
    (a, b) => a.startMin - b.startMin || b.endMin - a.endMin,
  );
  let cluster: CalEvent[] = [];
  let clusterEnd = -1;

  const flush = () => {
    if (!cluster.length) return;
    const colEnds: number[] = [];
    const cols = new Map<string, number>();
    for (const e of cluster) {
      let col = colEnds.findIndex((end) => end <= e.startMin);
      if (col === -1) {
        col = colEnds.length;
        colEnds.push(e.endMin);
      } else {
        colEnds[col] = e.endMin;
      }
      cols.set(e.id, col);
    }
    for (const e of cluster) {
      out.set(e.id, { col: cols.get(e.id)!, cols: colEnds.length });
    }
    cluster = [];
    clusterEnd = -1;
  };

  for (const e of sorted) {
    if (cluster.length && e.startMin >= clusterEnd) flush();
    cluster.push(e);
    clusterEnd = Math.max(clusterEnd, e.endMin);
  }
  flush();
  return out;
}

interface WeekGridProps {
  events: CalEvent[];
  /** visible column count from the view descriptor */
  dayCount: number;
  todayIndex: number;
  canvasRef: React.RefObject<HTMLDivElement | null>;
  draftRef: React.RefObject<HTMLDivElement | null>;
  registerNode: (id: string, node: HTMLElement | null) => void;
  onCanvasPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onCanvasDoubleClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
  onEventPointerDown: (e: React.PointerEvent<HTMLElement>, event: CalEvent) => void;
  selectedId: string | null;
  /** past-dim + off-hours tint config (false = no working-hours tint) */
  workingHours: WorkingHours | false;
}

export function WeekGrid({
  events,
  dayCount,
  todayIndex,
  canvasRef,
  draftRef,
  registerNode,
  onCanvasPointerDown,
  onCanvasDoubleClick,
  onEventPointerDown,
  selectedId,
  workingHours,
}: WeekGridProps) {
  const C = useSlots();
  // all-day events render in the lane, not the grid
  const timed = events.filter((e) => !e.allDay);
  const layouts = new Map<string, EventLayout>();
  for (let day = 0; day < dayCount; day++) {
    const dayLayout = layoutDay(timed.filter((e) => e.dayIndex === day));
    for (const [id, l] of dayLayout) layouts.set(id, l);
  }

  return (
    <div className="flex min-w-0 flex-1">
      {/* hour gutter — slot: the px↔time scale is handed in, never re-derived */}
      <C.TimeGutter
        minutesToPx={minutesToPx}
        startHour={1}
        endHour={DAY_END_HOUR}
        height={CANVAS_HEIGHT}
      />

      {/* canvas — all px↔time math happens against this element */}
      <div
        ref={canvasRef}
        onPointerDown={onCanvasPointerDown}
        onDoubleClick={onCanvasDoubleClick}
        data-craft="intent-threshold"
        className="relative min-w-0 flex-1 touch-none select-none cal-hour-lines"
        style={{ height: CANVAS_HEIGHT }}
      >
        {/* time-awareness washes: past dim + off-hours tint */}
        <TimeShade
          todayIndex={todayIndex}
          dayCount={dayCount}
          workingHours={workingHours}
        />

        {/* day column separators */}
        {Array.from({ length: dayCount }, (_, i) => (
          <div
            key={i}
            aria-hidden
            className="pointer-events-none absolute inset-y-0 border-l border-border/70"
            style={{ left: `${(i / dayCount) * 100}%` }}
          />
        ))}

        {timed.map((event) => (
          <C.EventBlock
            key={event.id}
            event={event}
            dayCount={dayCount}
            layout={layouts.get(event.id) ?? { col: 0, cols: 1 }}
            selected={event.id === selectedId}
            registerNode={registerNode}
            onPointerDown={onEventPointerDown}
          />
        ))}

        {/* draft block — driven imperatively by the drag engine */}
        <div ref={draftRef} hidden data-cal-draft className="absolute z-30">
          <span aria-hidden data-slot="draft-bar" />
          <span data-slot="draft-label" />
        </div>

        <C.NowIndicator todayIndex={todayIndex} dayCount={dayCount} />
      </div>
    </div>
  );
}
