"use client";

/** timeline-row — one lane's strip of canvas, with its bars stacked into sub-rows. */

import { useMemo } from "react";
import type React from "react";
import type { KloqAxis } from "../lib/axis";
import type { PlacedEvent } from "../lib/calendar-types";
import type { Lane } from "../lib/lane";
import { layoutLane, maxSubRows, overflowCount } from "../lib/timeline-layout";
import type { PlacedOccurrence } from "../lib/projection";
import { useSlots } from "../calendar/slots";

export interface TimelineRowProps {
  lane: Lane;
  events: PlacedOccurrence[];
  axis: KloqAxis;
  rowHeight: number;
  barHeight: number;
  selectedId: string | null;
  registerNode: (id: string, node: HTMLElement | null) => void;
  onEventPointerDown?: (
    e: React.PointerEvent<HTMLElement>,
    event: PlacedEvent,
  ) => void;
  /**
   * the drag engine's horizontal origin (`TimelineDragOpts.trackRef`) — every
   * row's own left edge lines up with every other's (a fixed-width gutter
   * precedes each one), so any one row can stand in for "the track". Passed
   * only on the first rendered row.
   */
  trackRef?: React.RefObject<HTMLDivElement | null>;
}

export function TimelineRow({
  lane,
  events,
  axis,
  rowHeight,
  barHeight,
  selectedId,
  registerNode,
  onEventPointerDown,
  trackRef,
}: TimelineRowProps) {
  const C = useSlots();
  const height = lane.height ?? rowHeight;
  const cap = maxSubRows(lane, rowHeight, barHeight);
  const layout = useMemo(() => layoutLane(events, cap), [events, cap]);
  const hidden = overflowCount(layout);

  return (
    <div
      ref={trackRef}
      className="relative border-b border-border"
      style={{ width: axis.extentPx, height }}
      data-slot="timeline-row"
      data-lane={lane.id}
    >
      {events.map((event) => {
        const slot = layout.get(event.id);
        if (!slot || slot.hidden) return null;
        return (
          <C.TimelineBlock
            key={event.id}
            event={event}
            left={axis.toPx(event.startMin)}
            width={Math.max(2, axis.durationToPx(event.endMin - event.startMin))}
            top={slot.row * barHeight}
            height={barHeight - 2}
            selected={event.id === selectedId}
            registerNode={registerNode}
            onPointerDown={onEventPointerDown}
          />
        );
      })}
      {hidden > 0 ? (
        <span className="absolute right-1 bottom-1 text-[11px] text-foreground/50">
          +{hidden} more
        </span>
      ) : null}
    </div>
  );
}
