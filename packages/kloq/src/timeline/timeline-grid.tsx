"use client";

/**
 * timeline-grid — the scrollable canvas: a sticky resource gutter beside one
 * row per lane.
 *
 * `from`/`to` slice the lanes from the very first commit. v1 always passes the
 * whole array, but the signature is what lets a windowing layer be added later
 * without touching any caller.
 */

import { useMemo } from "react";
import type React from "react";
import { createHorizontalAxis, type TimelineWindow } from "../lib/timeline-window";
import type { PlacedEvent } from "../lib/calendar-types";
import { bucketByLane, type Lane } from "../lib/lane";
import type { PlacedOccurrence } from "../lib/projection";
import { ResourceGutter } from "./resource-gutter";
import { TimelineRow } from "./timeline-row";

const GUTTER_WIDTH = 160;

export interface TimelineGridProps {
  lanes: readonly Lane[];
  /** first lane to render, inclusive */
  from: number;
  /** last lane to render, exclusive */
  to: number;
  events: PlacedOccurrence[];
  window: TimelineWindow;
  rowHeight: number;
  barHeight: number;
  canvasRef: React.RefObject<HTMLDivElement | null>;
  /**
   * the drag engine's horizontal origin — see `TimelineDragOpts.trackRef`'s
   * doc (`use-timeline-drag.ts`). Optional: a host measuring geometry itself
   * (or a test rendering the grid in isolation) doesn't need it. Forwarded to
   * the first rendered row, whose left edge is the same as every other row's.
   */
  trackRef?: React.RefObject<HTMLDivElement | null>;
  registerNode: (id: string, node: HTMLElement | null) => void;
  onCanvasPointerDown?: (e: React.PointerEvent<HTMLDivElement>) => void;
  onEventPointerDown?: (
    e: React.PointerEvent<HTMLElement>,
    event: PlacedEvent,
  ) => void;
  selectedId: string | null;
}

export function TimelineGrid({
  lanes,
  from,
  to,
  events,
  window,
  rowHeight,
  barHeight,
  canvasRef,
  trackRef,
  registerNode,
  onCanvasPointerDown,
  onEventPointerDown,
  selectedId,
}: TimelineGridProps) {
  const axis = useMemo(() => createHorizontalAxis(window), [window]);
  const buckets = useMemo(
    () => bucketByLane(events, lanes.length),
    [events, lanes.length],
  );
  const slice = lanes.slice(from, to);

  return (
    <div
      ref={canvasRef}
      role="grid"
      className="relative flex flex-col"
      onPointerDown={onCanvasPointerDown}
      data-slot="timeline-canvas"
    >
      {slice.map((lane, i) => (
        <div key={lane.id} role="row" className="flex">
          <ResourceGutter
            lane={lane}
            height={lane.height ?? rowHeight}
            width={GUTTER_WIDTH}
          />
          <TimelineRow
            lane={lane}
            events={buckets[from + i] ?? []}
            axis={axis}
            rowHeight={rowHeight}
            barHeight={barHeight}
            selectedId={selectedId}
            registerNode={registerNode}
            onEventPointerDown={onEventPointerDown}
            trackRef={i === 0 ? trackRef : undefined}
          />
        </div>
      ))}
    </div>
  );
}
