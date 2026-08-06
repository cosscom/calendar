"use client";

import type React from "react";
import { eventEndDay, type CalEvent } from "../lib/calendar-types";
import { cn } from "../lib/utils";
import { EVENT_COLORS } from "./event-block";

export interface AllDayChipProps {
  event: CalEvent;
  /** visible column count from the view descriptor */
  dayCount: number;
  /** stacking row within the lane */
  row: number;
  rowHeight: number;
  selected: boolean;
  /**
   * Contract with the drag engine — a custom chip MUST:
   *  - spread `data-cal-event={event.id}` on its root
   *  - register its root via `registerNode(event.id, node)`
   *  - forward pointerdown via `onPointerDown(e, event)`
   *  - mark horizontal resize zones with `data-lane-edge="left" | "right"`
   *  - position itself with the same left/width calc so engine px math holds
   */
  registerNode: (id: string, node: HTMLElement | null) => void;
  onPointerDown: (e: React.PointerEvent<HTMLElement>, event: CalEvent) => void;
}

export function AllDayChip({
  event,
  dayCount,
  row,
  rowHeight,
  selected,
  registerNode,
  onPointerDown,
}: AllDayChipProps) {
  const c = EVENT_COLORS[event.color];
  const startDay = event.dayIndex;
  const endDay = eventEndDay(event);
  return (
    <div
      data-cal-event={event.id}
      data-selected={selected || undefined}
      ref={(node) => registerNode(event.id, node)}
      onPointerDown={(e) => onPointerDown(e, event)}
      className={cn(
        "group absolute flex h-[22px] cursor-grab items-center overflow-hidden rounded-md pl-2.5 pr-2 transition-[background-color,box-shadow] duration-150",
        c.tint,
        c.text,
        selected && cn("z-20 shadow-md ring-2", c.ring),
      )}
      style={{
        top: row * rowHeight + 3,
        left: `calc(${(startDay / dayCount) * 100}% + 2px)`,
        width: `calc(${((endDay - startDay + 1) / dayCount) * 100}% - 5px)`,
      }}
    >
      <span
        aria-hidden
        className={cn("absolute inset-y-1 left-1 w-0.75 rounded-full", c.bar)}
      />
      <span className="truncate text-xs font-medium leading-none">
        {event.title || "Untitled"}
      </span>

      {/* horizontal resize zones — 8px wide, straddling each end */}
      <div
        aria-hidden
        data-lane-edge="left"
        className="absolute -left-1 top-0 bottom-0 flex w-2 cursor-ew-resize items-center justify-center"
      >
        <span
          className={cn(
            "h-3 w-0.75 rounded-full opacity-0 transition-opacity duration-150 group-hover:opacity-60",
            c.bar,
          )}
        />
      </div>
      <div
        aria-hidden
        data-lane-edge="right"
        className="absolute -right-1 top-0 bottom-0 flex w-2 cursor-ew-resize items-center justify-center"
      >
        <span
          className={cn(
            "h-3 w-0.75 rounded-full opacity-0 transition-opacity duration-150 group-hover:opacity-60",
            c.bar,
          )}
        />
      </div>
    </div>
  );
}
