"use client";

import { useCallback, useRef } from "react";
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
import { layoutDay } from "../lib/overlap";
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
}

export function WeekGrid({
  events,
  dayCount,
  dayNamesShort,
  todayIndex,
  canvasRef,
  draftRef,
  registerNode,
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
}: WeekGridProps) {
  const C = useSlots();
  const g = useKloqSettings();
  const selection = useKloqSelection();
  // all-day events render in the lane, not the grid
  const timed = events.filter((e) => !e.allDay);
  const layouts = new Map<string, EventLayout>();
  for (let day = 0; day < dayCount; day++) {
    const dayLayout = layoutDay(timed.filter((e) => e.dayIndex === day));
    for (const [id, l] of dayLayout) layouts.set(id, l);
  }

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
     render-time array. */
  const timedRef = useRef(timed);
  timedRef.current = timed;
  const boxRef = useRef<HTMLDivElement>(null);
  const marquee = useMarquee({
    canvasRef,
    boxRef,
    scrollRef,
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
  const onBlockPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>, event: PlacedEvent) => {
      if (selection && e.button === 0 && hasSelectionModifier(e)) {
        e.preventDefault();
        e.stopPropagation();
        selection.click(event.id, selectionModifiers(e));
        return;
      }
      onEventPointerDown(e, event);
    },
    [selection, onEventPointerDown],
  );

  const isSelected = (id: string) =>
    selection ? selection.has(id) : id === selectedId;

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

        {timed.map((event) => (
          <C.EventBlock
            key={event.id}
            event={event}
            dayCount={dayCount}
            dayNamesShort={dayNamesShort}
            layout={layouts.get(event.id) ?? { col: 0, cols: 1 }}
            selected={isSelected(event.id)}
            selection={
              selection && selection.count > 1
                ? { index: selection.indexOf(event.id), count: selection.count }
                : undefined
            }
            registerNode={registerNode}
            onPointerDown={onBlockPointerDown}
          />
        ))}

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
          selected={isSelected(menu.target.event.id)}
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
