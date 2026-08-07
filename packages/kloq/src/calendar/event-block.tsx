"use client";

import type React from "react";
import { cn } from "../lib/utils";
import { masterIdOf } from "../lib/recurrence";
import {
  isBusy,
  type CalEvent,
  type PlacedEvent,
} from "../lib/calendar-types";
import { useKloqSettings } from "./settings-context";

/** Event tint palette — tailwind scale colors, tuned per scheme. */
export const EVENT_COLORS: Record<
  CalEvent["color"],
  { tint: string; bar: string; text: string; solid: string; ring: string }
> = {
  blue: {
    tint: "bg-blue-500/12 hover:bg-blue-500/18 dark:bg-blue-400/16 dark:hover:bg-blue-400/22",
    bar: "bg-blue-500 dark:bg-blue-400",
    text: "text-blue-800 dark:text-blue-200",
    solid: "var(--color-blue-500)",
    ring: "ring-blue-500/70 dark:ring-blue-400/70",
  },
  violet: {
    tint: "bg-violet-500/12 hover:bg-violet-500/18 dark:bg-violet-400/16 dark:hover:bg-violet-400/22",
    bar: "bg-violet-500 dark:bg-violet-400",
    text: "text-violet-800 dark:text-violet-200",
    solid: "var(--color-violet-500)",
    ring: "ring-violet-500/70 dark:ring-violet-400/70",
  },
  emerald: {
    tint: "bg-emerald-500/12 hover:bg-emerald-500/18 dark:bg-emerald-400/16 dark:hover:bg-emerald-400/22",
    bar: "bg-emerald-500 dark:bg-emerald-400",
    text: "text-emerald-800 dark:text-emerald-200",
    solid: "var(--color-emerald-500)",
    ring: "ring-emerald-500/70 dark:ring-emerald-400/70",
  },
  amber: {
    tint: "bg-amber-500/14 hover:bg-amber-500/20 dark:bg-amber-400/16 dark:hover:bg-amber-400/22",
    bar: "bg-amber-500 dark:bg-amber-400",
    text: "text-amber-800 dark:text-amber-200",
    solid: "var(--color-amber-500)",
    ring: "ring-amber-500/70 dark:ring-amber-400/70",
  },
  rose: {
    tint: "bg-rose-500/12 hover:bg-rose-500/18 dark:bg-rose-400/16 dark:hover:bg-rose-400/22",
    bar: "bg-rose-500 dark:bg-rose-400",
    text: "text-rose-800 dark:text-rose-200",
    solid: "var(--color-rose-500)",
    ring: "ring-rose-500/70 dark:ring-rose-400/70",
  },
};



export interface EventLayout {
  /** column within an overlap cluster */
  col: number;
  cols: number;
}

export interface EventBlockProps {
  event: PlacedEvent;
  /** visible column count from the view descriptor */
  dayCount: number;
  /**
   * Short day name PER VISIBLE COLUMN (`view.namesShort`) — the accessible
   * name says which day the block is on, and `dayIndex` is a column. Indexing
   * a canonical Monday-first list by a column announced the wrong day in any
   * `weekStartsOn: 0` week or n-day view.
   */
  dayNamesShort: string[];
  layout: EventLayout;
  selected: boolean;
  /**
   * Multi-selection context, when this block is one of several.
   *
   * Selection used to be a single id, so `aria-pressed` alone said everything
   * there was to say. With a set, "pressed" is true on three blocks at once
   * and a screen-reader user has no way to know that — so the accessible name
   * carries the position ("2 of 3 selected") and the block gets a second,
   * visually distinct treatment. Omitted (or `count <= 1`) renders exactly as
   * before.
   */
  selection?: { index: number; count: number };
  /**
   * Roving-tabindex value supplied by the owning grid. When omitted the block
   * falls back to `selected ? 0 : -1`, which keeps exactly one event in the
   * tab order without the parent having to coordinate anything.
   */
  tabIndex?: number;
  registerNode: (id: string, node: HTMLElement | null) => void;
  onPointerDown: (e: React.PointerEvent<HTMLElement>, event: PlacedEvent) => void;
}

// design-mode annotation anchors — pins attach to these seed events
const CRAFT_PINS: Record<string, string> = {
  "seed-standup": "weld",
  "seed-design": "snap-ease",
  "seed-deep": "resize-handle",
  "seed-oneone": "ghost",
  "seed-lunch": "align-guides",
  "seed-interview": "keyboard-spring",
};

export function EventBlock({ event, dayCount, dayNamesShort, layout, selected, selection, tabIndex, registerNode, onPointerDown }: EventBlockProps) {
  const g = useKloqSettings();
  const c = EVENT_COLORS[event.color];
  const title = event.title || "Untitled";
  // `dayIndex` is a visible column, and `dayNamesShort` is per-column, so the
  // announced day is the real one in every view and week start.
  const dayName = dayNamesShort[event.dayIndex] ?? `Day ${event.dayIndex + 1}`;
  const multi = selected && selection !== undefined && selection.count > 1;
  const label =
    `${title}, ${dayName}, ${g.formatRange(event.startMin, event.endMin)}` +
    (multi ? `, ${selection!.index} of ${selection!.count} selected` : "");
  const top = g.minutesToPx(event.startMin);
  const height = g.durationToPx(event.endMin - event.startMin);
  const dayPct = 100 / dayCount;
  const slice = dayPct / layout.cols;
  const left = event.dayIndex * dayPct + layout.col * slice;
  const width = slice;
  const compact = height < 40;

  return (
    <div
      data-cal-event={event.id}
      /* A recurring instance's id is `${masterId}#${occurrenceStart}`, so
         indexing by it drops the pin for every seed that gained an rrule. */
      data-craft={CRAFT_PINS[masterIdOf(event.id)]}
      ref={(node) => registerNode(event.id, node)}
      onPointerDown={(e) => onPointerDown(e, event)}
      data-selected={selected || undefined}
      /* a second, non-colour channel for "this is one of several": the ring
         alone reads identically at 1 and at 5 */
      data-multi-selected={multi || undefined}
      /* free/busy: "free" means the block should not read as occupied time.
         The canonical treatment is a hatched/outlined block rather than a
         filled one — see chrono.css. Absent `busy` means busy. */
      data-free={isBusy(event) ? undefined : ""}
      role="button"
      // aria-pressed, not aria-selected: role="button" only supports the
      // pressed/toggle state; aria-selected is reserved for option/tab/row/
      // gridcell roles. Selection here is a sticky on/off state on the block.
      aria-pressed={selected}
      aria-label={label}
      tabIndex={tabIndex ?? (selected ? 0 : -1)}
      className={cn(
        "group absolute z-10 flex cursor-grab touch-none select-none flex-col rounded-md pl-2.5 pr-2 outline-none transition-[background-color,box-shadow] duration-150",
        "focus-visible:z-20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
        compact ? "justify-center py-0" : "gap-0.5 py-1.5",
        c.tint,
        c.text,
        selected && cn("z-20 shadow-lg ring-2", c.ring),
        // multi-selection reads as a neutral ring + offset over the palette
        // ring, so a set of five different colours still looks like ONE set
        multi && "ring-ring ring-offset-1 ring-offset-background",
      )}
      style={{
        top,
        height: Math.max(height - 2, 14),
        left: `calc(${left}% + 2px)`,
        width: `calc(${width}% - 5px)`,
      }}
    >
      <span
        aria-hidden
        data-slot="event-bar"
        className={cn("absolute inset-y-1 left-1 w-0.75 rounded-full", c.bar)}
      />
      {/* text clips inside this wrapper — the block itself must not clip,
          the resize hit zones extend past its bounds */}
      <div
        className={cn(
          "flex min-h-0 flex-1 flex-col overflow-hidden",
          compact ? "justify-center" : "gap-0.5",
        )}
      >
        {compact ? (
          <span className="truncate text-xs font-medium leading-none">
            {title}
            <span className="ml-1.5 opacity-60" data-slot="event-time">
              {g.formatRange(event.startMin, event.endMin)}
            </span>
          </span>
        ) : (
          <>
            <span className="truncate text-[13px] font-medium leading-tight">
              {title}
            </span>
            <span className="truncate text-[11px] leading-tight opacity-60" data-slot="event-time">
              {g.formatRange(event.startMin, event.endMin)}
            </span>
          </>
        )}
      </div>

      {/* resize hit zones — 8px tall, straddling the block edge (Fitts's law:
          the target extends 4px beyond the visible bounds) */}
      <div
        aria-hidden
        data-resize-edge="start"
        /* 8px reads fine under a mouse (the cursor hints before you arrive),
           but it is well under WCAG 2.2's 24px target minimum for touch. On a
           coarse pointer the hit zone grows to 24px without moving a pixel of
           the visible block — `-top-3 h-6` is the same edge, a bigger target. */
        className="absolute -top-1 left-0 right-0 h-2 cursor-ns-resize pointer-coarse:-top-3 pointer-coarse:h-6"
      />
      <div
        aria-hidden
        data-resize-edge="end"
        className="absolute -bottom-1 left-0 right-0 flex h-2 cursor-ns-resize items-center justify-center pointer-coarse:-bottom-3 pointer-coarse:h-6"
      >
        {/* the visible grip — appears on hover, after the cursor already hints */}
        <span
          className={cn(
            "h-0.75 w-6 rounded-full opacity-0 transition-opacity duration-150 group-hover:opacity-60",
            c.bar,
          )}
        />
      </div>
    </div>
  );
}
