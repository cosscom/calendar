"use client";

/**
 * all-day-lane — the Cron-style banner strip between the day headers and the
 * scrollable grid. Chips span day columns; the engine drives lane drags
 * (create / move / resize) in lane px coordinates.
 */

import type React from "react";
import { eventEndDay, type CalEvent } from "../lib/calendar-types";
import { cn } from "../lib/utils";
import { EVENT_COLORS } from "./event-block";


const ROW_H = 24; // chip height (22) + 2px gap
const MAX_ROWS = 3;

/** Greedy row assignment — first row whose last chip ends before this one starts. */
function layoutRows(events: CalEvent[]): Map<string, number> {
  const rows: number[] = []; // last occupied day per row
  const out = new Map<string, number>();
  const sorted = [...events].sort(
    (a, b) => a.dayIndex - b.dayIndex || eventEndDay(b) - eventEndDay(a),
  );
  for (const e of sorted) {
    let row = rows.findIndex((last) => last < e.dayIndex);
    if (row === -1) {
      row = rows.length;
      rows.push(eventEndDay(e));
    } else {
      rows[row] = eventEndDay(e);
    }
    out.set(e.id, row);
  }
  return out;
}

interface AllDayLaneProps {
  events: CalEvent[];
  /** visible column count from the view descriptor */
  dayCount: number;
  laneRef: React.RefObject<HTMLDivElement | null>;
  laneDraftRef: React.RefObject<HTMLDivElement | null>;
  selectedId: string | null;
  registerNode: (id: string, node: HTMLElement | null) => void;
  onLanePointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onEventPointerDown: (e: React.PointerEvent<HTMLElement>, event: CalEvent) => void;
}

export function AllDayLane({
  events,
  dayCount,
  laneRef,
  laneDraftRef,
  selectedId,
  registerNode,
  onLanePointerDown,
  onEventPointerDown,
}: AllDayLaneProps) {
  const allDay = events.filter((e) => e.allDay);
  const rows = layoutRows(allDay);
  const usedRows = rows.size ? Math.max(...rows.values()) + 1 : 1;
  const rowCount = Math.max(1, Math.min(MAX_ROWS, usedRows));
  const hidden = allDay.filter((e) => (rows.get(e.id) ?? 0) >= MAX_ROWS).length;

  return (
    <div className="flex shrink-0 border-b">
      <div className="flex w-14 shrink-0 items-center justify-end pr-2.5 text-[10px] uppercase tracking-wide text-muted-foreground/70 select-none">
        all-day
      </div>
      <div
        ref={laneRef}
        data-craft="allday-promote"
        onPointerDown={onLanePointerDown}
        className="relative min-w-0 flex-1 touch-none select-none"
        style={{ height: rowCount * ROW_H + 6 }}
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
          const c = EVENT_COLORS[event.color];
          const startDay = event.dayIndex;
          const endDay = eventEndDay(event);
          return (
            <div
              key={event.id}
              data-cal-event={event.id}
              data-selected={event.id === selectedId || undefined}
              ref={(node) => registerNode(event.id, node)}
              onPointerDown={(e) => onEventPointerDown(e, event)}
              className={cn(
                "group absolute flex h-[22px] cursor-grab items-center overflow-hidden rounded-md pl-2.5 pr-2 transition-[background-color,box-shadow] duration-150",
                c.tint,
                c.text,
                event.id === selectedId && cn("z-20 shadow-md ring-2", c.ring),
              )}
              style={{
                top: row * ROW_H + 3,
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
      </div>
    </div>
  );
}
