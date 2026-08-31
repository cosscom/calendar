"use client";

/** all-day-lane — the banner strip between the day headers and the scrollable grid. */

import type React from "react";
import { useCallback, useMemo, useState } from "react";
import type { PlacedEvent } from "../lib/calendar-types";
import { useSlots } from "./slots";
import { cn } from "../lib/utils";
import { EVENT_COLORS } from "../lib/event-palette";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { ContextMenu, ContextMenuTrigger } from "../ui/context-menu";
import {
  EventContextMenu,
  fallbackDays,
  GridContextMenu,
  useCalendarContextMenu,
} from "./event-context-menu";
import { useLatest } from "../lib/use-latest";
import { rovingTab } from "../lib/roving";
import { eventTitle, plural } from "../lib/event-text";
import { disabledAllDayColumns } from "../lib/constraints";
import { useConstraints } from "./constraints-context";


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
  /** real date per visible column (`view.days`); see `fallbackDays` */
  days?: Date[];
  /** Select an event / a freshly created chip; this is what opens the panel. */
  onSelect?: (id: string | null, opts?: { isNew?: boolean }) => void;
  /** roving tabindex shared with the grid — see `lib/roving.ts` */
  rovingId?: string | null;
}

/** A `listitem` that adds semantics and no box. */
const CONTENTS: React.CSSProperties = { display: "contents" };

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
  rovingId,
}: AllDayLaneProps) {
  const C = useSlots();
  const onSelectRef = useLatest(onSelect);
  const onChipActivate = useCallback(
    (ev: PlacedEvent) => onSelectRef.current?.(ev.id),
    [],
  );
  const { allDay, rows, rowCount, hidden, visible } = useMemo(() => {
    const allDay = events.filter((e) => e.allDay);
    const rows = layoutRows(allDay);
    const usedRows = rows.size ? Math.max(...rows.values()) + 1 : 1;
    const rowCount = Math.max(1, Math.min(MAX_ROWS, usedRows));
    const hidden = allDay.filter((e) => (rows.get(e.id) ?? 0) >= MAX_ROWS);
    const visible = allDay.filter((e) => (rows.get(e.id) ?? 0) < MAX_ROWS);
    return { allDay, rows, rowCount, hidden, visible };
  }, [events]);

  const columns = days ?? fallbackDays(dayCount, -1);
  const { constraints } = useConstraints();
  const blockedCols = useMemo(
    () => disabledAllDayColumns({ days: columns }, constraints),
    [columns, constraints],
  );
  const menu = useCalendarContextMenu({
    hostRef: laneRef,
    events: allDay,
    dayCount,
    allDay: true,
  });

  return (
    <div className="flex shrink-0 border-b">
      {/* gutter width grows with `timeZones`, hence the custom property */}
      <div className="flex w-[var(--kloq-gutter-width,4rem)] shrink-0 items-center justify-end pr-2.5 text-[11px] text-muted-foreground/70 select-none">
        All-day
      </div>
      <ContextMenu open={menu.open} onOpenChange={menu.onOpenChange}>
      <ContextMenuTrigger
        onContextMenuCapture={menu.onContextMenuCapture}
        render={
          <div
            ref={laneRef}
            data-cal-lane
            data-craft="allday-promote"
            onPointerDown={onLanePointerDown}
            className="relative min-w-0 flex-1 touch-none select-none"
            style={{ height: rowCount * ROW_H + 6 }}
          />
        }
      >
        {Array.from({ length: dayCount }, (_, i) => (
          <div
            key={i}
            aria-hidden
            className="pointer-events-none absolute inset-y-0 border-l border-border/70"
            style={{ left: `${(i / dayCount) * 100}%` }}
          />
        ))}

        {blockedCols.map((col) => (
          <div
            key={col}
            aria-hidden
            className="cal-blocked inset-y-0"
            style={{ left: `${(col / dayCount) * 100}%`, width: `${100 / dayCount}%` }}
          />
        ))}

        {/* one list for the lane; `pointer-events-none` keeps drag-create working between chips */}
        <div
          role="list"
          suppressHydrationWarning
          aria-label={`All-day events, ${allDay.length === 1 ? "1 event" : `${allDay.length} events`}`}
          className="pointer-events-none absolute inset-0"
        >
          {visible.map((event) => (
            <div key={event.id} role="listitem" style={CONTENTS}>
              <C.AllDayChip
                event={event}
                dayCount={dayCount}
                dayNamesShort={dayNamesShort}
                row={rows.get(event.id) ?? 0}
                rowHeight={ROW_H}
                selected={event.id === selectedId}
                tabIndex={rovingTab(rovingId, event.id)}
                registerNode={registerNode}
                onPointerDown={onEventPointerDown}
                onActivate={onChipActivate}
              />
            </div>
          ))}
        </div>

        {hidden.length > 0 ? (
          <LaneMoreButton hidden={hidden} onSelect={onSelect} />
        ) : null}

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

/** The lane's overflow control — same treatment as the month view's. */
function LaneMoreButton({
  hidden,
  onSelect,
}: {
  hidden: PlacedEvent[];
  onSelect?: (id: string | null, opts?: { isNew?: boolean }) => void;
}) {
  const [open, setOpen] = useState(false);
  const n = hidden.length;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        data-cal-more
        className="absolute right-2 bottom-1 z-20 cursor-pointer rounded-[4px] px-1 text-[10px] leading-none text-muted-foreground outline-none transition-colors duration-150 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
        aria-label={`Show ${plural(n, "more all-day event")}`}
      >
        +{n} more
      </PopoverTrigger>
      <PopoverPopup className="w-56" side="bottom" align="end">
        <div className="flex flex-col gap-1">
          <div className="px-1 pb-1 text-xs font-medium text-muted-foreground">
            All-day
          </div>
          {hidden.map((event) => {
            const c = EVENT_COLORS[event.color];
            return (
              <button
                key={event.id}
                type="button"
                onClick={() => {
                  setOpen(false);
                  onSelect?.(event.id);
                }}
                className="flex cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-xs outline-none transition-colors duration-150 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span
                  aria-hidden
                  className={cn("size-1.5 shrink-0 rounded-full", c.bar)}
                />
                <span className="truncate font-medium">
                  {eventTitle(event)}
                </span>
              </button>
            );
          })}
        </div>
      </PopoverPopup>
    </Popover>
  );
}
