"use client";

import { memo } from "react";
import type React from "react";
import { cn } from "../lib/utils";
import { masterIdOf } from "../lib/recurrence";
import {
  continuesAfter,
  continuesBefore,
  displayDate,
  isBusy,
  minutesOfDate,
  parseInstant,
  wallMinutesBetween,
  type PlacedEvent,
} from "../lib/calendar-types";
import type { PlacedOccurrence } from "../lib/projection";
import { useKloqSettings } from "./settings-context";
import {
  EVENT_COLORS,
  EVENT_TEXT_CSS,
  EVENT_TIME_CSS,
} from "../lib/event-palette";
import { eventTitle } from "../lib/event-text";

/* Re-exported for the package entry point; the palette lives in
   `lib/event-palette.ts` so tests can score contrast without React. */
export { EVENT_COLORS };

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
  /**
   * Keyboard/AT activation — Enter, Space, and synthesised clicks. Pointer
   * gestures never reach this; they go through `onPointerDown` and the engine.
   */
  onActivate?: (event: PlacedEvent) => void;
}

// design-mode annotation anchors — pins attach to these seed events
const CRAFT_PINS: Record<string, string> = {
  "seed-standup": "weld",
  "seed-design": "snap-ease",
  "seed-deep": "resize-handle",
  "seed-oneone": "ghost",
  "seed-lunch": "align-guides",
  "seed-interview": "keyboard-spring",
  "seed-vendor": "optimistic-revert",
};

export const EventBlock = memo(function EventBlock({ event, dayCount, dayNamesShort, layout, selected, selection, tabIndex, registerNode, onPointerDown, onActivate }: EventBlockProps) {
  const g = useKloqSettings();
  const c = EVENT_COLORS[event.color];
  const title = eventTitle(event);
  // `dayIndex` is a visible column, and `dayNamesShort` is per-column, so the
  // announced day is the real one in every view and week start.
  const dayName = dayNamesShort[event.dayIndex] ?? `Day ${event.dayIndex + 1}`;
  const multi = selected && selection !== undefined && selection.count > 1;
  /* A cross-midnight event is drawn as one block per day (`segment`). Both
     edges of the cut are squared off so the two read as one continuous thing,
     and the accessible name says so — the same "continues" wording the agenda
     and the month view's multi-day bars already use. */
  const before = continuesBefore(event);
  const after = continuesAfter(event);
  /* A segment's own minutes are the clipped day slice — as a LABEL that
     reads as a lie ("12:00 AM – 5:00 AM" on the morning half of an 11pm–5am
     event). Both halves show the event's real span; a placement has always
     carried its own instants. */
  const own = event as Partial<PlacedOccurrence>;
  const timeText =
    event.segment.n > 1 && own.start && own.end
      ? (() => {
          const s = minutesOfDate(
            displayDate(parseInstant(own.start!), g.displayZone),
          );
          return g.formatRange(
            s,
            s + wallMinutesBetween(own.start!, own.end!, g.displayZone),
          );
        })()
      : g.formatRange(event.startMin, event.endMin);
  const label =
    `${title}, ${dayName}, ${timeText}` +
    (before ? ", continued from the previous day" : "") +
    (after ? ", continues" : "") +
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
      data-selected={selected || undefined}
      /* a second, non-colour channel for "this is one of several": the ring
         alone reads identically at 1 and at 5 */
      data-multi-selected={multi || undefined}
      /* free/busy: "free" means the block should not read as occupied time.
         The canonical treatment is a hatched/outlined block rather than a
         filled one — see chrono.css. Absent `busy` means busy. */
      data-free={isBusy(event) ? undefined : ""}
      data-continues-before={before || undefined}
      data-continues-after={after || undefined}
      role="button"
      // aria-pressed, not aria-selected: role="button" only supports the
      // pressed/toggle state; aria-selected is reserved for option/tab/row/
      // gridcell roles. Selection here is a sticky on/off state on the block.
      aria-pressed={selected}
      aria-label={label}
      tabIndex={tabIndex ?? (selected ? 0 : -1)}
      className={cn(
        "group absolute z-10 flex cursor-grab touch-none select-none flex-col rounded-md pl-2.5 pr-2 outline-none transition-[background-color,box-shadow] duration-150",
        // the cut edges of a split event are square, so midnight reads as a
        // seam rather than as the end of one block and the start of another
        before && "rounded-t-none",
        after && "rounded-b-none",
        // the block sits inside a `pointer-events-none` per-column list (see
        // week-grid) — that layer exists only to give the grid structure, and
        // must not swallow the gesture that lands on the block
        "pointer-events-auto",
        "focus-visible:z-20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
        compact ? "justify-center py-0" : "gap-0.5 py-1.5",
        c.tint,
        // sets `--kloq-event-ink`, which EVENT_TEXT_CSS mixes with the theme's
        // own `--foreground`. NOT `c.text`: that was a hardcoded Tailwind step
        // over a theme-token background with nothing checking the pairing.
        c.ink,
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
        color: EVENT_TEXT_CSS,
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
        {/* The time label used to be `opacity-60`, which composites against
            whatever is behind the block — the past-shade wash included — so
            its contrast was neither derived nor checkable. It is now a real
            colour mixed toward `--background`, scored across the whole theme
            matrix in `event-contrast.test.ts`. */}
        {compact ? (
          <span className="truncate text-xs font-medium leading-none">
            {title}
            <span
              className="ml-1.5"
              style={{ color: EVENT_TIME_CSS }}
              data-slot="event-time"
            >
              {timeText}
            </span>
          </span>
        ) : (
          <>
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
          </>
        )}
      </div>

      {/* resize hit zones — 8px tall, straddling the block edge (Fitts's law:
          the target extends 4px beyond the visible bounds) */}
      {/* Resize edges exist only where the block's edge is the EVENT's edge.
          On a segment, midnight is a cut: a handle there would claim to drag
          a boundary the event does not have. */}
      {before ? null : (
      <div
        aria-hidden
        data-resize-edge="start"
        /* 8px reads fine under a mouse (the cursor hints before you arrive),
           but it is well under WCAG 2.2's 24px target minimum for touch. On a
           coarse pointer the hit zone grows to 24px without moving a pixel of
           the visible block — `-top-3 h-6` is the same edge, a bigger target. */
        className="absolute -top-1 left-0 right-0 h-2 cursor-ns-resize pointer-coarse:-top-3 pointer-coarse:h-6"
      />
      )}
      {after ? null : (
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
      )}
    </div>
  );
});
