"use client";

/**
 * timeline-block — one bar.
 *
 * Engine contract, mirroring the calendar's EventBlock: the root carries
 * `data-cal-event={id}`, registers its node, forwards pointerdown, exposes a
 * `[data-slot="event-time"]` node for live label updates during a drag, and
 * carries `[data-resize-edge]` zones straddling each edge.
 */

import type React from "react";
import type { PlacedEvent } from "../lib/calendar-types";
import { cn } from "../lib/utils";

export interface TimelineBlockProps {
  event: PlacedEvent;
  left: number;
  width: number;
  top: number;
  height: number;
  selected: boolean;
  registerNode: (id: string, node: HTMLElement | null) => void;
  onPointerDown?: (e: React.PointerEvent<HTMLElement>, event: PlacedEvent) => void;
}

export function TimelineBlock({
  event,
  left,
  width,
  top,
  height,
  selected,
  registerNode,
  onPointerDown,
}: TimelineBlockProps) {
  return (
    <div
      ref={(node) => registerNode(event.id, node)}
      data-cal-event={event.id}
      role="button"
      tabIndex={-1}
      aria-selected={selected}
      onPointerDown={(e) => onPointerDown?.(e, event)}
      className={cn(
        "absolute overflow-hidden rounded-md border px-2 text-xs leading-none",
        "flex items-center gap-1 select-none",
        selected ? "ring-2 ring-primary" : null,
      )}
      style={{ left, width, top, height }}
    >
      <span
        data-resize-edge="start"
        className="absolute inset-y-0 left-0 w-2 cursor-ew-resize"
      />
      <span className="truncate font-medium">{event.title}</span>
      <span data-slot="event-time" className="sr-only" />
      <span
        data-resize-edge="end"
        className="absolute inset-y-0 right-0 w-2 cursor-ew-resize"
      />
    </div>
  );
}
