"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import type React from "react";
import type { EventLayout } from "./event-block";
import { useSlots } from "./slots";
import { TimeShade, type WorkingHours } from "./time-shade";
import { snapMinutes, type KloqView, type PlacedEvent } from "../lib/calendar-types";
import { useKloqSettings } from "./settings-context";
import { useMarquee } from "./use-marquee";
import {
  hasSelectionModifier,
  selectionModifiers,
  useKloqSelection,
} from "./use-selection";
// overlap clustering + column assignment lives in a pure module (lib/overlap)
import { bucketByDay, layoutDay } from "../lib/overlap";
import { withoutSegment } from "../lib/recurrence";
import { eventKeyOf } from "../lib/selection";
import { ContextMenu, ContextMenuTrigger } from "../ui/context-menu";
import {
  EventContextMenu,
  fallbackDays,
  GridContextMenu,
  useCalendarContextMenu,
} from "./event-context-menu";

interface WeekGridProps {
  events: PlacedEvent[];
  /** visible column count from the view descriptor */
  dayCount: number;
  /** short day name per visible column (`view.namesShort`) — accessible names */
  dayNamesShort: string[];
  todayIndex: number;
  canvasRef: React.RefObject<HTMLDivElement | null>;
  draftRef: React.RefObject<HTMLDivElement | null>;
  registerNode: (id: string, node: HTMLElement | null) => void;
  /** placement-id → node map shared with the engine — lets the marquee hit-test without DOM queries */
  registry?: Map<string, HTMLElement>;
  onCanvasPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onCanvasDoubleClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
  onEventPointerDown: (e: React.PointerEvent<HTMLElement>, event: PlacedEvent) => void;
  selectedId: string | null;
  /** past-dim + off-hours tint config (false = no working-hours tint) */
  workingHours: WorkingHours | false;
  /**
   * Real date per visible column (`view.days`). The context menu builds
   * instants from it — a column is only a date once you know which dates are
   * on screen. Without it the menu assumes the default Monday-start week
   * (see `fallbackDays`).
   */
  days?: Date[];
  /**
   * Select an event — which is what opens the panel. The context menu's
   * Edit / New-event-here / Duplicate route through this. `isNew` marks a
   * just-created draft so Escape discards it, exactly like drag-create.
   */
  onSelect?: (id: string | null, opts?: { isNew?: boolean }) => void;
  /** current view, for the checked state of the menu's view switches */
  viewSetting?: KloqView;
  /** switch views from the menu; omit and those items don't render */
  onSwitchView?: (view: KloqView) => void;
  /**
   * The grid's scroll container. Only used to auto-scroll a marquee that is
   * dragged past the edge; omit it and the marquee simply stops at the fold.
   */
  scrollRef?: React.RefObject<HTMLDivElement | null>;
  /**
   * The one event that carries `tabIndex={0}` — see `lib/roving.ts`. The whole
   * calendar shares a single roving index, so this is computed once in
   * `calendar-app` over the *combined* reading order and handed to the grid,
   * the lane, the month and the agenda alike. Omit it and each block falls
   * back to `selected ? 0 : -1`, which is the pre-roving behaviour.
   */
  rovingId?: string | null;
}

/**
 * Per-column accessible name: "Tuesday 5 August, 3 events".
 *
 * `suppressHydrationWarning` rides along at the call site because the event
 * layer is client-only (see the `isClient` gate in `calendar-app`), so the
 * server always renders "no events" and the client immediately renders the
 * real count.
 */
function columnLabel(date: Date | undefined, n: number, locale?: string): string {
  const when = date
    ? date.toLocaleDateString(locale, {
        weekday: "long",
        month: "long",
        day: "numeric",
      })
    : "";
  const events = n === 0 ? "no events" : `${n} event${n === 1 ? "" : "s"}`;
  return when ? `${when}, ${events}` : events;
}

/** A `listitem` that adds semantics and no box — geometry is untouched. */
const CONTENTS: React.CSSProperties = { display: "contents" };
const SOLO_LAYOUT: EventLayout = { col: 0, cols: 1 };

export function WeekGrid({
  events,
  dayCount,
  dayNamesShort,
  todayIndex,
  canvasRef,
  draftRef,
  registerNode,
  registry,
  onCanvasPointerDown,
  onCanvasDoubleClick,
  onEventPointerDown,
  selectedId,
  workingHours,
  days,
  onSelect,
  viewSetting,
  onSwitchView,
  scrollRef,
  rovingId,
}: WeekGridProps) {
  const C = useSlots();
  const g = useKloqSettings();
  const selection = useKloqSelection();
  /* Overlap layout is O(events·log events); memoised so unrelated app state
     (selection, palette, drafts) doesn't recluster every column. */
  const { timed, columnEvents, layouts } = useMemo(() => {
    // all-day events render in the lane, not the grid
    const timed = events.filter((e) => !e.allDay);
    const columnEvents = bucketByDay(timed, dayCount);
    const layouts = new Map<string, EventLayout>();
    for (let day = 0; day < dayCount; day++) {
      const dayLayout = layoutDay(columnEvents[day]);
      for (const [id, l] of dayLayout) layouts.set(id, l);
    }
    return { timed, columnEvents, layouts };
  }, [events, dayCount]);

  // right-click layer — resolves its target off the same canvas the engine
  // measures against, so "new event here" snaps like drag-create does
  const columns = days ?? fallbackDays(dayCount, todayIndex);
  const menu = useCalendarContextMenu({
    hostRef: canvasRef,
    events: timed,
    dayCount,
  });

  /* ── marquee ──────────────────────────────────────────────────────
     Read per rAF frame, so the hit test must not allocate: a ref, not the
     render-time array. Mirrored post-render, never during it. */
  const timedRef = useRef(timed);
  useEffect(() => {
    timedRef.current = timed;
  });
  const boxRef = useRef<HTMLDivElement>(null);
  const marquee = useMarquee({
    canvasRef,
    boxRef,
    scrollRef,
    registry,
    dayCount,
    getEvents: () => timedRef.current,
    onCommit: (ids, additive) => selection?.applyMarquee(ids, additive),
  });

  /* The one place the marquee and the drag engine meet: the canvas offers
     the pointerdown to the marquee first, and only arms a create-drag if it
     declines. Two gestures, one pointer, no shared state. */
  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (selection && marquee.tryStart(e)) return;
      onCanvasPointerDown(e);
    },
    [selection, marquee, onCanvasPointerDown],
  );

  /* Where a paste lands. A ref write per pointermove — it is a paste input,
     never a render input, so this costs nothing and re-renders nothing. */
  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      // only while nothing is pressed: mid-drag this would be one forced
      // layout per pointermove, competing with the engine's own rect math —
      // and "where would a paste land" is a question only a resting pointer
      // is asking
      if (e.buttons !== 0) return;
      const hover = selection?.hover;
      const canvas = canvasRef.current;
      if (!hover || !canvas) return;
      const rect = canvas.getBoundingClientRect();
      const col = Math.max(
        0,
        Math.min(
          dayCount - 1,
          Math.floor(((e.clientX - rect.left) / rect.width) * dayCount),
        ),
      );
      const startMin = Math.max(
        g.dayStartMin,
        Math.min(
          g.dayEndMin - g.snapMinutes,
          snapMinutes(g.pxToMinutes(e.clientY - rect.top), g.snapMinutes),
        ),
      );
      hover.current = { col, startMin };
    },
    [selection, canvasRef, dayCount, g],
  );

  const onPointerLeave = useCallback(() => {
    if (selection) selection.hover.current = null;
  }, [selection]);

  /* ⌘-click toggles, ⇧-click extends — and neither may arm a drag, or the
     block would move under a gesture that was only ever about selection.
     Intercepted here rather than in the engine: the engine has no notion of
     a selection set and shouldn't grow one. */
  /* Read through refs so the handlers are stable: the selection handle and
     `onSelect` change on every selection, and a new callback per block would
     re-render all of them (750 in a dense week) to move one highlight. */
  const latest = useRef({ selection, onEventPointerDown, onSelect });
  useEffect(() => {
    latest.current = { selection, onEventPointerDown, onSelect };
  });
  const onBlockPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>, event: PlacedEvent) => {
      const { selection, onEventPointerDown } = latest.current;
      if (selection && e.button === 0 && hasSelectionModifier(e)) {
        e.preventDefault();
        e.stopPropagation();
        selection.click(event.id, selectionModifiers(e));
        return;
      }
      onEventPointerDown(e, event);
    },
    [],
  );
  const onBlockActivate = useCallback(
    (ev: PlacedEvent) => latest.current.onSelect?.(ev.id),
    [],
  );

  /* ── the selection index ──────────────────────────────────────────
     One Map answers `has`/`indexOf` in O(1) per block (a select-all over a
     dense week is otherwise quadratic). Keyed by EVENT KEY, not placement id:
     a cross-midnight event is two blocks and only the lead segment is in the
     selection — selecting the 11pm half must light up the 1am half too. */
  const selectedIndex = new Map<string, number>();
  if (selection) {
    for (let i = 0; i < selection.ids.length; i++)
      selectedIndex.set(withoutSegment(selection.ids[i]), i + 1);
  }
  const isSelected = (e: PlacedEvent) =>
    selection ? selectedIndex.has(eventKeyOf(e)) : eventKeyOf(e) === selectedId;
  const selectionIndexOf = (e: PlacedEvent) => selectedIndex.get(eventKeyOf(e)) ?? 0;

  return (
    <div className="flex min-w-0 flex-1">
      {/* hour gutter — slot: the px↔time scale is handed in, never re-derived */}
      <C.TimeGutter
        minutesToPx={g.minutesToPx}
        /* the first hour sits AT y=0, where a centred label would be clipped
           in half — so labelling starts one hour in, whatever the day range
           starts at (`1` at the 0–24 default, exactly as before) */
        startHour={g.dayStartHour + 1}
        endHour={g.dayEndHour}
        height={g.canvasHeight}
        formatHour={(hour) => g.formatMinutes(hour * 60)}
      />

      {/* canvas — all px↔time math happens against this element. It is also
          the context-menu trigger: `render` keeps it the *same* element, so
          the engine's rect math is untouched. */}
      <ContextMenu open={menu.open} onOpenChange={menu.onOpenChange}>
      <ContextMenuTrigger
        onContextMenuCapture={menu.onContextMenuCapture}
        render={
          <div
            ref={canvasRef}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerLeave={onPointerLeave}
            onDoubleClick={onCanvasDoubleClick}
            data-craft="intent-threshold"
            className="relative min-w-0 flex-1 touch-none select-none cal-hour-lines"
            style={{ height: g.canvasHeight }}
          />
        }
      >
        {/* time-awareness washes: past dim + off-hours tint */}
        <TimeShade
          todayIndex={todayIndex}
          dayCount={dayCount}
          workingHours={workingHours}
        />

        {/* day column separators */}
        {Array.from({ length: dayCount }, (_, i) => (
          <div
            key={i}
            aria-hidden
            className="pointer-events-none absolute inset-y-0 border-l border-border/70"
            style={{ left: `${(i / dayCount) * 100}%` }}
          />
        ))}

        {/* ── the event layer, one labelled list per day column ──────────
            Blocks position in canvas percentages, so each column container is
            a full-size `inset-0` layer — identical geometry, no risk to the
            engine's rect math. NOT `role="grid"`: there are no rows/cells to
            back it up, and `lib/keyboard-scope` treats `[role="grid"]` as a
            widget owning its own keys, which would disable the calendar's
            keyboard layer. `pointer-events-none` (blocks re-enable
            themselves); `listitem` wrappers are `display: contents`. */}
        {Array.from({ length: dayCount }, (_, day) => {
          const column = columnEvents[day];
          return (
            <div
              key={day}
              role="list"
              suppressHydrationWarning
              aria-label={columnLabel(columns[day], column.length, g.locale)}
              className="pointer-events-none absolute inset-0"
            >
              {column.map((event) => (
                <div key={event.id} role="listitem" style={CONTENTS}>
                  <C.EventBlock
                    event={event}
                    dayCount={dayCount}
                    dayNamesShort={dayNamesShort}
                    layout={layouts.get(event.id) ?? SOLO_LAYOUT}
                    selected={isSelected(event)}
                    selection={
                      selection && selection.count > 1 && isSelected(event)
                        ? {
                            index: selectionIndexOf(event),
                            count: selection.count,
                          }
                        : undefined
                    }
                    tabIndex={
                      rovingId === undefined
                        ? undefined
                        : rovingId === event.id
                          ? 0
                          : -1
                    }
                    registerNode={registerNode}
                    onPointerDown={onBlockPointerDown}
                    onActivate={onBlockActivate}
                  />
                </div>
              ))}
            </div>
          );
        })}

        {/* draft block — driven imperatively by the drag engine */}
        <div ref={draftRef} hidden data-cal-draft className="absolute z-30">
          <span aria-hidden data-slot="draft-bar" />
          <span data-slot="draft-label" />
        </div>

        {/* marquee box — position/size written straight to this node by
            `use-marquee`; React never re-renders during the drag */}
        <div
          ref={boxRef}
          hidden
          aria-hidden
          data-cal-marquee
          data-craft="intent-threshold"
          className="pointer-events-none absolute left-0 top-0 z-40 rounded-xs border border-primary/70 bg-primary/10"
        />

        <C.NowIndicator todayIndex={todayIndex} dayCount={dayCount} />
      </ContextMenuTrigger>

      {menu.target?.kind === "event" ? (
        <EventContextMenu
          event={menu.target.event}
          selected={isSelected(menu.target.event)}
          host={canvasRef}
          days={columns}
          onSelect={onSelect}
          close={menu.close}
        />
      ) : menu.target ? (
        <GridContextMenu
          slot={menu.target}
          host={canvasRef}
          days={columns}
          todayIndex={todayIndex}
          viewSetting={viewSetting}
          onSwitchView={onSwitchView}
          onSelect={onSelect}
          close={menu.close}
        />
      ) : null}
      </ContextMenu>
    </div>
  );
}
