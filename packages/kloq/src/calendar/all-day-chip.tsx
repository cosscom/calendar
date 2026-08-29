"use client";

import { memo } from "react";
import type React from "react";
import {
  formatDaySpan,
  type PlacedEvent,
} from "../lib/calendar-types";
import { cn } from "../lib/utils";
import { EVENT_COLORS, EVENT_TEXT_CSS } from "../lib/event-palette";
import { eventTitle } from "../lib/event-text";

export interface AllDayChipProps {
  event: PlacedEvent;
  /** visible column count from the view descriptor */
  dayCount: number;
  /**
   * Short day name PER VISIBLE COLUMN (`view.namesShort`). The chip's
   * accessible name is a day span, and both ends are columns — a canonical
   * Monday-first list announced the wrong days in a Sunday-start or n-day view.
   */
  dayNamesShort: string[];
  /** stacking row within the lane */
  row: number;
  rowHeight: number;
  selected: boolean;
  /**
   * Roving-tabindex value supplied by the owning lane. When omitted the chip
   * falls back to `selected ? 0 : -1`, so exactly one event stays tabbable.
   */
  tabIndex?: number;
  /**
   * Contract with the drag engine — a custom chip MUST:
   *  - spread `data-cal-event={event.id}` on its root
   *  - register its root via `registerNode(event.id, node)`
   *  - forward pointerdown via `onPointerDown(e, event)`
   *  - mark horizontal resize zones with `data-lane-edge="left" | "right"`
   *  - position itself with the same left/width calc so engine px math holds
   */
  registerNode: (id: string, node: HTMLElement | null) => void;
  onPointerDown: (e: React.PointerEvent<HTMLElement>, event: PlacedEvent) => void;
  /**
   * Keyboard/AT activation — Enter, Space, and synthesised clicks. Pointer
   * gestures never reach this; they go through `onPointerDown` and the engine.
   */
  onActivate?: (event: PlacedEvent) => void;
}

export const AllDayChip = memo(function AllDayChip({
  event,
  dayCount,
  dayNamesShort,
  row,
  rowHeight,
  selected,
  tabIndex,
  registerNode,
  onPointerDown,
  onActivate,
}: AllDayChipProps) {
  const c = EVENT_COLORS[event.color];
  const startDay = event.dayIndex;
  const endDay = event.endDayIndex;
  const title = eventTitle(event);
  // both indices are visible columns and `dayNamesShort` is per column, so the
  // span reads correctly in every view and week start
  const label = `${title}, ${formatDaySpan(startDay, endDay, dayNamesShort)}, all day`;
  return (
    <div
      data-cal-event={event.id}
      data-selected={selected || undefined}
      role="button"
      // aria-pressed rather than aria-selected — role="button" supports the
      // pressed state; aria-selected belongs to option/tab/row/gridcell roles.
      aria-pressed={selected}
      aria-label={label}
      tabIndex={tabIndex ?? (selected ? 0 : -1)}
      ref={(node) => registerNode(event.id, node)}
      onPointerDown={(e) => onPointerDown(e, event)}
      // `detail === 0` marks a click no pointer produced (AT double-tap,
      // dispatched activation) — real pointer sequences go through the engine
      onClick={(e) => {
        if (e.detail === 0) onActivate?.(event);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onActivate?.(event);
        }
      }}
      className={cn(
        "group absolute flex h-[22px] cursor-grab items-center overflow-hidden rounded-md pl-2.5 pr-2 outline-none transition-[background-color,box-shadow] duration-150",
        // the lane's chips sit inside a `pointer-events-none` list wrapper
        "pointer-events-auto",
        "focus-visible:z-20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
        c.tint,
        // `--kloq-event-ink` for the derived, contrast-checked text colour —
        // see lib/event-palette.ts
        c.ink,
        selected && cn("z-20 shadow-md ring-2", c.ring),
      )}
      style={{
        top: row * rowHeight + 3,
        left: `calc(${(startDay / dayCount) * 100}% + 2px)`,
        width: `calc(${((endDay - startDay + 1) / dayCount) * 100}% - 5px)`,
        color: EVENT_TEXT_CSS,
      }}
    >
      <span
        aria-hidden
        className={cn("absolute inset-y-1 left-1 w-0.75 rounded-full", c.bar)}
      />
      <span className="truncate text-xs font-medium leading-none">
        {title}
      </span>

      {/* horizontal resize zones — 8px wide, straddling each end */}
      <div
        aria-hidden
        data-lane-edge="left"
        className="absolute -left-1 top-0 bottom-0 flex w-2 cursor-ew-resize items-center justify-center pointer-coarse:-left-3 pointer-coarse:w-6"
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
        className="absolute -right-1 top-0 bottom-0 flex w-2 cursor-ew-resize items-center justify-center pointer-coarse:-right-3 pointer-coarse:w-6"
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
});
