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
import { useSlots } from "../calendar/slots";
import type { WorkingHours } from "../calendar/time-shade";
import { ContextMenu, ContextMenuTrigger } from "../ui/context-menu";
import {
  TimelineEventContextMenu,
  TimelineSlotContextMenu,
  useTimelineContextMenu,
} from "./timeline-context-menu";
import type { TimelineCreateInput } from "./use-timeline-drag";
import { TimelineNow } from "./timeline-now";

/* the one gutter width — timeline-app positions the track by it */
export const GUTTER_WIDTH = 160;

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
  onCanvasDoubleClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
  onEventPointerDown?: (
    e: React.PointerEvent<HTMLElement>,
    event: PlacedEvent,
  ) => void;
  onEventActivate?: (event: PlacedEvent) => void;
  selectedId: string | null;
  /** false = no working-hours tint, mirroring `WeekGrid`'s `workingHours` prop */
  workingHours?: WorkingHours | false;
  /** the one event carrying `tabIndex={0}` — see `lib/roving.ts` */
  rovingId?: string | null;
  /** Select an event, or a freshly created bar (`isNew` marks a draft) — what the context menu's Edit/New booking items call. */
  onSelect?: (id: string | null, opts?: { isNew?: boolean }) => void;
  /** the SAME create the drag engine and double-click use — the "New booking here" menu item calls it too. */
  commitCreate?: (input: TimelineCreateInput) => string;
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
  onCanvasDoubleClick,
  onEventPointerDown,
  onEventActivate,
  selectedId,
  workingHours,
  rovingId,
  onSelect,
  commitCreate,
}: TimelineGridProps) {
  const C = useSlots();
  const axis = useMemo(() => createHorizontalAxis(window), [window]);
  const buckets = useMemo(
    () => bucketByLane(events, lanes.length),
    [events, lanes.length],
  );
  const slice = lanes.slice(from, to);

  const menu = useTimelineContextMenu({ hostRef: canvasRef, events, window, trackRef });

  return (
    <ContextMenu open={menu.open} onOpenChange={menu.onOpenChange}>
      <ContextMenuTrigger
        onContextMenuCapture={menu.onContextMenuCapture}
        render={
          <div
            ref={canvasRef}
            role="grid"
            className="relative flex flex-col"
            onPointerDown={onCanvasPointerDown}
            onDoubleClick={onCanvasDoubleClick}
            data-slot="timeline-canvas"
          />
        }
      >
        {slice.map((lane, i) => (
          <div key={lane.id} role="row" className="flex">
            <C.ResourceGutter
              lane={lane}
              height={lane.height ?? rowHeight}
              width={GUTTER_WIDTH}
            />
            <C.TimelineRow
              lane={lane}
              events={buckets[from + i] ?? []}
              axis={axis}
              window={window}
              rowHeight={rowHeight}
              barHeight={barHeight}
              selectedId={selectedId}
              workingHours={workingHours}
              registerNode={registerNode}
              onEventPointerDown={onEventPointerDown}
              onEventActivate={onEventActivate}
              rovingId={rovingId}
              trackRef={i === 0 ? trackRef : undefined}
            />
          </div>
        ))}

        <TimelineNow window={window} axis={axis} gutterWidth={GUTTER_WIDTH} />
      </ContextMenuTrigger>

      {menu.target?.kind === "event" ? (
        <TimelineEventContextMenu
          event={menu.target.event}
          selected={menu.target.event.id === selectedId}
          window={window}
          host={canvasRef}
          onSelect={onSelect}
          close={menu.close}
        />
      ) : menu.target?.kind === "slot" && commitCreate ? (
        <TimelineSlotContextMenu
          slot={menu.target}
          window={window}
          commitCreate={commitCreate}
          host={canvasRef}
          onSelect={onSelect}
          close={menu.close}
        />
      ) : null}
    </ContextMenu>
  );
}
