"use client";

/**
 * all-day-lane — the Cron-style banner strip between the day headers and the
 * scrollable grid. Chips span day columns; the engine drives lane drags
 * (create / move / resize) in lane px coordinates.
 */

import type React from "react";
import type { PlacedEvent } from "../lib/calendar-types";
import { useSlots } from "./slots";
import { ContextMenu, ContextMenuTrigger } from "../ui/context-menu";
import {
  EventContextMenu,
  fallbackDays,
  GridContextMenu,
  useCalendarContextMenu,
} from "./event-context-menu";


const ROW_H = 24; // chip height (22) + 2px gap
const MAX_ROWS = 3;

/** Greedy row assignment — first row whose last chip ends before this one starts. */
function layoutRows(events: PlacedEvent[]): Map<string, number> {
  const rows: number[] = []; // last occupied day per row
  const out = new Map<string, number>();
  const sorted = [...events].sort(
    (a, b) => a.dayIndex - b.dayIndex || b.endDayIndex - a.endDayIndex,
  );
  for (const e of sorted) {
    let row = rows.findIndex((last) => last < e.dayIndex);
    if (row === -1) {
      row = rows.length;
      rows.push(e.endDayIndex);
    } else {
      rows[row] = e.endDayIndex;
    }
    out.set(e.id, row);
  }
  return out;
}

interface AllDayLaneProps {
  events: PlacedEvent[];
  /** visible column count from the view descriptor */
  dayCount: number;
  /** short day name per visible column (`view.namesShort`) — accessible names */
  dayNamesShort: string[];
  laneRef: React.RefObject<HTMLDivElement | null>;
  laneDraftRef: React.RefObject<HTMLDivElement | null>;
  selectedId: string | null;
  registerNode: (id: string, node: HTMLElement | null) => void;
  onLanePointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onEventPointerDown: (e: React.PointerEvent<HTMLElement>, event: PlacedEvent) => void;
  /**
   * Real date per visible column (`view.days`) — the context menu builds
   * instants from it. See `fallbackDays`.
   */
  days?: Date[];
  /** Select an event / a freshly created chip; this is what opens the panel. */
  onSelect?: (id: string | null, opts?: { isNew?: boolean }) => void;
}

export function AllDayLane({
  events,
  dayCount,
  dayNamesShort,
  laneRef,
  laneDraftRef,
  selectedId,
  registerNode,
  onLanePointerDown,
  onEventPointerDown,
  days,
  onSelect,
}: AllDayLaneProps) {
  const C = useSlots();
  const allDay = events.filter((e) => e.allDay);
  const rows = layoutRows(allDay);
  const usedRows = rows.size ? Math.max(...rows.values()) + 1 : 1;
  const rowCount = Math.max(1, Math.min(MAX_ROWS, usedRows));
  const hidden = allDay.filter((e) => (rows.get(e.id) ?? 0) >= MAX_ROWS).length;

  // right-click layer — the lane has no time axis, so every empty slot is an
  // all-day slot in the column under the pointer
  const columns = days ?? fallbackDays(dayCount, -1);
  const menu = useCalendarContextMenu({
    hostRef: laneRef,
    events: allDay,
    dayCount,
    allDay: true,
  });

  return (
    <div className="flex shrink-0 border-b">
      <div className="flex w-14 shrink-0 items-center justify-end pr-2.5 text-[10px] uppercase tracking-wide text-muted-foreground/70 select-none">
        all-day
      </div>
      <ContextMenu open={menu.open} onOpenChange={menu.onOpenChange}>
      <ContextMenuTrigger
        onContextMenuCapture={menu.onContextMenuCapture}
        render={
          <div
            ref={laneRef}
            data-craft="allday-promote"
            onPointerDown={onLanePointerDown}
            className="relative min-w-0 flex-1 touch-none select-none"
            style={{ height: rowCount * ROW_H + 6 }}
          />
        }
      >
        {/* day column separators, continuous with the grid's */}
        {Array.from({ length: dayCount }, (_, i) => (
          <div
            key={i}
            aria-hidden
            className="pointer-events-none absolute inset-y-0 border-l border-border/70"
            style={{ left: `${(i / dayCount) * 100}%` }}
          />
        ))}

        {allDay.map((event) => {
          const row = rows.get(event.id) ?? 0;
          if (row >= MAX_ROWS) return null;
          return (
            <C.AllDayChip
              key={event.id}
              event={event}
              dayCount={dayCount}
              dayNamesShort={dayNamesShort}
              row={row}
              rowHeight={ROW_H}
              selected={event.id === selectedId}
              registerNode={registerNode}
              onPointerDown={onEventPointerDown}
            />
          );
        })}

        {hidden > 0 ? (
          <span className="pointer-events-none absolute right-2 bottom-1 text-[10px] text-muted-foreground">
            +{hidden} more
          </span>
        ) : null}

        {/* draft chip — driven imperatively by the drag engine */}
        <div ref={laneDraftRef} hidden data-cal-lane-draft className="absolute z-30">
          <span data-slot="draft-label" />
        </div>
      </ContextMenuTrigger>

      {menu.target?.kind === "event" ? (
        <EventContextMenu
          event={menu.target.event}
          selected={menu.target.event.id === selectedId}
          host={laneRef}
          days={columns}
          onSelect={onSelect}
          close={menu.close}
        />
      ) : menu.target ? (
        <GridContextMenu
          slot={menu.target}
          host={laneRef}
          days={columns}
          todayIndex={-1}
          onSelect={onSelect}
          close={menu.close}
        />
      ) : null}
      </ContextMenu>
    </div>
  );
}
