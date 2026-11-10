"use client";

/** all-day-lane — the banner strip between the day headers and the scrollable grid. */

import type React from "react";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { PlacedEvent } from "../lib/calendar-types";
import { useSlots } from "./slots";
import { ContextMenu, ContextMenuTrigger } from "../ui/context-menu";
import {
  EventContextMenu,
  fallbackDays,
  GridContextMenu,
  useCalendarContextMenu,
} from "./event-context-menu";
import { useLatest } from "../lib/use-latest";
import { rovingTab } from "../lib/roving";
import { disabledAllDayColumns } from "../lib/constraints";
import { useConstraints } from "./constraints-context";
import { useCoarsePointer } from "./use-responsive";


const ROW_H = 24; // chip height (22) + 2px gap
const ROW_H_TOUCH = 26; // the 24px touch minimum + the same gap
// full rows; a truncated lane adds half a row, so it opens at 3.5 and shrinks to 1.5
const DEFAULT_ROWS = 3;
const MIN_ROWS = 1;
const CHIP_PAD = 3;
const HALF_CHIP = 11;

// shared by the live lane, its pager copies and the fixed gutter; resets on launch
let shownRows = DEFAULT_ROWS;
const listeners = new Set<() => void>();
const subscribeRows = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const setShownRows = (rows: number) => {
  shownRows = rows;
  for (const fn of listeners) fn();
};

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

const LANE_LABEL =
  "flex w-(--kloq-gutter-width,4rem) shrink-0 items-center justify-end pr-2.5 text-2xs text-muted-foreground select-none";

/** The lane before the calendar knows its date: the strip at its resting height, no columns. */
export function AllDayLaneFrame() {
  return (
    <div data-pager-strip className="relative flex shrink-0 border-b pr-(--kloq-scrollbar-width)">
      <div data-pager-gutter className={LANE_LABEL}>All day</div>
      <div className="h-7.5 min-w-0 flex-1 pointer-coarse:h-8" />
    </div>
  );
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
  onSelect?: (id: string | null, opts?: { isNew?: boolean; click?: boolean }) => void;
  /** roving tabindex shared with the grid — see `lib/roving.ts` */
  rovingId?: string | null;
  /** columns under ~64px: chips show a title only */
  cramped?: boolean;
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
  cramped = false,
}: AllDayLaneProps) {
  const C = useSlots();
  const rowH = useCoarsePointer() ? ROW_H_TOUCH : ROW_H;
  const onSelectRef = useLatest(onSelect);
  const onChipActivate = useCallback(
    (ev: PlacedEvent) => onSelectRef.current?.(ev.id, { click: true }),
    [],
  );
  const limit = useSyncExternalStore(subscribeRows, () => shownRows, () => DEFAULT_ROWS);
  const { allDay, rows, usedRows } = useMemo(() => {
    const allDay = events.filter((e) => e.allDay);
    const rows = layoutRows(allDay);
    const usedRows = rows.size ? Math.max(...rows.values()) + 1 : 1;
    return { allDay, rows, usedRows };
  }, [events]);
  const fullRows = Math.min(limit, usedRows);
  const truncated = usedRows > fullRows;
  // a truncated lane ends halfway through the next row, which fades out
  const height = truncated ? fullRows * rowH + CHIP_PAD + HALF_CHIP : usedRows * rowH + 2 * CHIP_PAD;
  const visible = allDay.filter((e) => (rows.get(e.id) ?? 0) <= fullRows);
  const fade = `linear-gradient(to bottom, #000 calc(100% - ${HALF_CHIP + CHIP_PAD}px), transparent)`;

  const resizeTo = (rows: number) => setShownRows(Math.max(MIN_ROWS, Math.min(usedRows, rows)));
  const onResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const handle = e.currentTarget;
    const startY = e.clientY;
    handle.setPointerCapture(e.pointerId);
    let moved = false;
    const onMove = (m: PointerEvent) => {
      if (Math.abs(m.clientY - startY) > 3) moved = true;
      if (moved) resizeTo(fullRows + Math.round((m.clientY - startY) / rowH));
    };
    const onUp = (u: PointerEvent) => {
      if (!moved && u.type === "pointerup") resizeTo(truncated ? usedRows : DEFAULT_ROWS);
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", onUp);
      handle.removeEventListener("pointercancel", onUp);
    };
    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", onUp);
    handle.addEventListener("pointercancel", onUp);
  };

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
    <div data-pager-strip className="relative flex shrink-0 border-b pr-(--kloq-scrollbar-width)">
      {/* gutter width grows with `timeZones`, hence the custom property */}
      <div data-pager-gutter className={LANE_LABEL}>All day</div>
      <ContextMenu open={menu.open} onOpenChange={menu.onOpenChange}>
      <ContextMenuTrigger
        onContextMenuCapture={menu.onContextMenuCapture}
        render={
          <div
            ref={laneRef}
            data-cal-lane
            data-cramped={cramped || undefined}
            data-craft="allday-promote"
            onPointerDown={onLanePointerDown}
            className="relative min-w-0 flex-1 touch-none select-none"
            style={{ height }}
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
          aria-label={`All-day events, ${allDay.length === 1 ? "1 event" : `${allDay.length} events`}`}
          className="pointer-events-none absolute inset-0 overflow-hidden"
          style={truncated ? { maskImage: fade, WebkitMaskImage: fade } : undefined}
        >
          {visible.map((event) => (
            <div key={event.id} role="listitem" style={CONTENTS}>
              <C.AllDayChip
                event={event}
                dayCount={dayCount}
                dayNamesShort={dayNamesShort}
                row={rows.get(event.id) ?? 0}
                rowHeight={rowH}
                selected={event.id === selectedId}
                tabIndex={rovingTab(rovingId, event.id)}
                registerNode={registerNode}
                onPointerDown={onEventPointerDown}
                onActivate={onChipActivate}
              />
            </div>
          ))}
        </div>

        {usedRows > MIN_ROWS ? (
          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label="Resize all-day events"
            aria-valuemin={MIN_ROWS}
            aria-valuemax={usedRows}
            aria-valuenow={fullRows}
            tabIndex={-1}
            data-cal-more
            onPointerDown={onResizePointerDown}
            onKeyDown={(e) => {
              if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
              e.preventDefault();
              e.stopPropagation();
              resizeTo(fullRows + (e.key === "ArrowDown" ? 1 : -1));
            }}
            className="absolute inset-x-0 -bottom-1 z-30 h-2 cursor-grab outline-none active:cursor-grabbing focus-visible:bg-ring/40"
          />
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
