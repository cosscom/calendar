"use client";

/**
 * timeline-block — one bar.
 *
 * Engine contract, mirroring the calendar's EventBlock: the root carries
 * `data-cal-event={id}`, registers its node, forwards pointerdown, exposes a
 * `[data-slot="event-time"]` node for live label updates during a drag, and
 * carries `[data-resize-edge]` zones straddling each edge.
 *
 * Visual treatment mirrors `../calendar/event-block.tsx` exactly: the tint IS
 * the surface (no hairline border), a saturated left accent bar, title + time
 * range, and the same hover/selected/focus states.
 */

import type React from "react";
import { displayDate, minutesOfDate } from "../lib/instant";
import type { PlacedEvent } from "../lib/calendar-types";
import { eventTitle } from "../lib/event-text";
import { EVENT_COLORS, EVENT_TEXT_CSS, EVENT_TIME_CSS } from "../lib/event-palette";
import { instantAtMinute, type TimelineWindow } from "../lib/timeline-window";
import { useKloqSettings } from "../calendar/settings-context";
import type { KloqSettings } from "../lib/calendar-config";
import { cn } from "../lib/utils";

/**
 * Window-relative minutes (a placement's `startMin`/`endMin`, measured from
 * the window origin, never midnight) → the calendar-matching time-range
 * label: convert to a real instant via `instantAtMinute`, read the
 * wall-clock minute-of-day in the display zone, then format through the
 * settings' own formatter so locale/12-24h are honoured. The single source
 * both the static render below AND the drag engine's live label
 * (`use-timeline-drag.ts`'s `formatBarTime` option) call, so the two can
 * never disagree.
 */
export function formatBarRange(
  window: TimelineWindow,
  g: Pick<KloqSettings, "displayZone" | "formatRange">,
  startMin: number,
  endMin: number,
): string {
  const startOfDay = minutesOfDate(
    displayDate(instantAtMinute(window, startMin), g.displayZone),
  );
  return g.formatRange(startOfDay, startOfDay + (endMin - startMin));
}

export interface TimelineBlockProps {
  event: PlacedEvent;
  /** the window the bar's `startMin`/`endMin` are measured from (window origin, not midnight) */
  window: TimelineWindow;
  left: number;
  width: number;
  top: number;
  height: number;
  selected: boolean;
  /** roving tabindex from the owning grid; defaults to -1 (no default focus stop) */
  tabIndex?: number;
  registerNode: (id: string, node: HTMLElement | null) => void;
  onPointerDown?: (e: React.PointerEvent<HTMLElement>, event: PlacedEvent) => void;
  /** keyboard/AT activation — Enter, Space, synthesised clicks; never pointer gestures */
  onActivate?: (event: PlacedEvent) => void;
}

export function TimelineBlock({
  event,
  window,
  left,
  width,
  top,
  height,
  selected,
  tabIndex,
  registerNode,
  onPointerDown,
  onActivate,
}: TimelineBlockProps) {
  const g = useKloqSettings();
  const c = EVENT_COLORS[event.color];
  const title = eventTitle(event);
  const timeText = formatBarRange(window, g, event.startMin, event.endMin);

  const label = `${title}, ${timeText}`;

  return (
    <div
      ref={(node) => registerNode(event.id, node)}
      data-cal-event={event.id}
      role="button"
      tabIndex={tabIndex ?? -1}
      aria-pressed={selected}
      aria-label={label}
      data-selected={selected || undefined}
      onPointerDown={(e) => onPointerDown?.(e, event)}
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
        "group absolute z-10 flex cursor-grab touch-none select-none items-center overflow-hidden rounded-md pl-2.5 pr-2 outline-none transition-[background-color,box-shadow] duration-150",
        "focus-visible:z-20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
        c.tint,
        c.ink,
        selected && cn("z-20 shadow-(--shadow-lg) ring-2", c.ring),
      )}
      style={{ left, width, top, height, color: EVENT_TEXT_CSS }}
    >
      <span
        aria-hidden
        data-slot="event-bar"
        className={cn("absolute inset-y-1 left-1 w-0.75 rounded-full", c.bar)}
      />
      {/* the bar's fixed, density-driven height only ever fits one line —
          title and time sit side by side, never stacked */}
      <div className="flex min-w-0 flex-1 items-baseline gap-1 overflow-hidden">
        <span className="truncate text-[13px] font-medium leading-tight">
          {title}
        </span>
        <span
          className="truncate text-[11px] leading-tight"
          style={{ color: EVENT_TIME_CSS }}
          data-slot="event-time"
        >
          {timeText}
        </span>
      </div>

      <div
        aria-hidden
        data-resize-edge="start"
        className="absolute inset-y-0 -left-1 w-2 cursor-ew-resize pointer-coarse:-left-3 pointer-coarse:w-6"
      />
      <div
        aria-hidden
        data-resize-edge="end"
        className="absolute inset-y-0 -right-1 flex w-2 cursor-ew-resize items-center justify-center pointer-coarse:-right-3 pointer-coarse:w-6"
      >
        <span
          className={cn(
            "h-6 w-0.75 rounded-full opacity-0 transition-opacity duration-150 group-hover:opacity-60",
            c.bar,
          )}
        />
      </div>
    </div>
  );
}
