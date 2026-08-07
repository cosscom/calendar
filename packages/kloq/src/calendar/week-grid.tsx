"use client";

import type React from "react";
import type { EventLayout } from "./event-block";
import { useSlots } from "./slots";
import { TimeShade, type WorkingHours } from "./time-shade";
import type { KloqView, PlacedEvent } from "../lib/calendar-types";
import { useKloqSettings } from "./settings-context";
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
}: WeekGridProps) {
  const C = useSlots();
  const g = useKloqSettings();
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
            onPointerDown={onCanvasPointerDown}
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
            selected={event.id === selectedId}
            registerNode={registerNode}
            onPointerDown={onEventPointerDown}
          />
        ))}

        {/* draft block — driven imperatively by the drag engine */}
        <div ref={draftRef} hidden data-cal-draft className="absolute z-30">
          <span aria-hidden data-slot="draft-bar" />
          <span data-slot="draft-label" />
        </div>

        <C.NowIndicator todayIndex={todayIndex} dayCount={dayCount} />
      </ContextMenuTrigger>

      {menu.target?.kind === "event" ? (
        <EventContextMenu
          event={menu.target.event}
          selected={menu.target.event.id === selectedId}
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
