"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type React from "react";
import type { EventLayout } from "./event-block";
import { useSlots } from "./slots";
import { gridBox, gridCellAt, type GridSlot, type SlotStepKey } from "./grid-slot";
import { NoSlotPreview, SlotPreviewLayer } from "./slot-preview";
import { TimeShade, type WorkingHours } from "./time-shade";
import type { KloqView, PlacedEvent } from "../lib/calendar-types";
import { useKloqSettings } from "./settings-context";
import { useMarquee } from "./use-marquee";
import {
  hasSelectionModifier,
  selectionModifiers,
  useKloqSelection,
} from "./use-selection";
import { bucketByDay, layoutDay } from "../lib/overlap";
import { withoutSegment } from "../lib/recurrence";
import { eventKeyOf } from "../lib/selection";
import { fallbackDays, gridMenuTarget } from "./menu-host";
import { useLatest } from "../lib/use-latest";
import { rovingTab } from "../lib/roving";
import { fullDate } from "../lib/event-text";
import type { KloqTranslate } from "../lib/i18n";
import { isRtl, logicalArrow } from "../lib/inline-direction";

interface WeekGridProps {
  events: PlacedEvent[];
  dayCount: number;
  dayNamesShort: string[];
  todayIndex: number;
  canvasRef: React.RefObject<HTMLDivElement | null>;
  draftRef: React.RefObject<HTMLDivElement | null>;
  registerNode: (id: string, node: HTMLElement | null) => void;
  /** placement-id → node map shared with the engine; lets the marquee hit-test without DOM queries */
  registry?: Map<string, HTMLElement>;
  onCanvasPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onCanvasDoubleClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
  onEventPointerDown: (e: React.PointerEvent<HTMLElement>, event: PlacedEvent) => void;
  /** The slot a click at a point would report; the live grid's only, and what the `SlotPreview` slot draws. */
  slotAt?: (point: { clientX: number; clientY: number }) => GridSlot | null;
  /** Keyboard slot picking on the live grid when `creatable={false}` and `onSlotClick` is set. */
  slotPicker?: {
    first: () => GridSlot | null;
    step: (current: GridSlot, key: SlotStepKey) => GridSlot | null;
    pick: (slot: GridSlot) => void;
    announce: (slot: GridSlot | null) => void;
    label: (slot: GridSlot | null) => string;
  };
  selectedId: string | null;
  /** false = no working-hours tint */
  workingHours: WorkingHours | false;
  /** Real date per visible column; without it the menu assumes `fallbackDays`. */
  days?: Date[];
  /** Select an event (opens the panel). `isNew` marks a draft so Escape discards it. */
  onSelect?: (id: string | null, opts?: { isNew?: boolean; click?: boolean }) => void;
  viewSetting?: KloqView;
  /** omit and the menu's view-switch items don't render */
  onSwitchView?: (view: KloqView) => void;
  /** Scroll container, used only to auto-scroll a marquee dragged past the edge. */
  scrollRef?: React.RefObject<HTMLDivElement | null>;
  /** The one event carrying `tabIndex={0}` — see `lib/roving.ts`. */
  rovingId?: string | null;
  /** columns under ~64px: blocks show a title only */
  cramped?: boolean;
}

/** Per-column accessible name: "Tuesday 5 August, 3 events". */
function columnLabel(
  date: Date | undefined,
  n: number,
  locale: string | undefined,
  t: KloqTranslate,
): string {
  const when = date ? fullDate(date, locale) : "";
  const events = n === 0 ? t("count_no_events") : t.n("count_events", n);
  return when ? t("grid_column_name", { day: when, events }) : events;
}

const CONTENTS: React.CSSProperties = { display: "contents" };
const SOLO_LAYOUT: EventLayout = { col: 0, cols: 1 };

/** The grid before the calendar knows its date: the hour axis and its rules, no day columns. */
export function WeekGridFrame({ dayCount = 0 }: { dayCount?: number }) {
  const C = useSlots();
  const g = useKloqSettings();
  // hour labels are printed only when they cannot differ between server and browser:
  // foreign-zone hours depend on the day, and `hour12` without a locale formats in the runtime's
  const deterministic =
    g.timeZones.length === 0 && (g.locale !== undefined || g.hour12 === undefined);
  return (
    <div className="flex min-w-0 flex-1">
      <div data-pager-gutter className="shrink-0">{deterministic ? (
        <C.TimeGutter
          minutesToPx={g.minutesToPx}
          startHour={g.dayStartHour + 1}
          endHour={g.dayEndHour}
          height={g.canvasHeight}
          formatHour={(hour) => g.formatMinutes(hour * 60)}
        />
      ) : (
        <div className="w-(--kloq-gutter-width) shrink-0" />
      )}</div>
      <div className="relative cal-hour-lines min-w-0 flex-1" style={{ height: g.canvasHeight }}>
        {Array.from({ length: dayCount }, (_, i) => (
          <div key={i} className="absolute inset-y-0 border-s border-border/70" style={{ insetInlineStart: `${(i / dayCount) * 100}%` }} />
        ))}
      </div>
    </div>
  );
}

export const WeekGrid = memo(function WeekGrid({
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
  slotAt,
  slotPicker,
  selectedId,
  workingHours,
  days,
  onSelect,
  viewSetting,
  onSwitchView,
  scrollRef,
  rovingId,
  cramped = false,
}: WeekGridProps) {
  const C = useSlots();
  const g = useKloqSettings();
  const selection = useKloqSelection();
  const { timed, columnEvents, layouts } = useMemo(() => {
    const timed = events.filter((e) => !e.allDay);
    const columnEvents = bucketByDay(timed, dayCount);
    const layouts = new Map<string, EventLayout>();
    for (let day = 0; day < dayCount; day++) {
      const dayLayout = layoutDay(columnEvents[day]);
      for (const [id, l] of dayLayout) layouts.set(id, l);
    }
    return { timed, columnEvents, layouts };
  }, [events, dayCount]);

  const columns = days ?? fallbackDays(dayCount, todayIndex);

  // read per rAF frame, so the hit test goes through a ref and must not allocate
  const timedRef = useLatest(timed);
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

  const [focusedSlot, setFocusedSlot] = useState<GridSlot | null>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const pickerRef = useLatest(slotPicker);
  const rangeKey = `${columns[0]?.getTime()}:${dayCount}`;

  useEffect(() => {
    const picker = pickerRef.current;
    if (!picker) {
      setFocusedSlot(null);
      return;
    }
    if (cursorRef.current && document.activeElement === cursorRef.current) {
      const next = picker.first();
      setFocusedSlot(next);
      picker.announce(next);
    } else {
      setFocusedSlot(null);
    }
  }, [rangeKey, pickerRef]);

  const revealCursor = useCallback(() => {
    requestAnimationFrame(() =>
      cursorRef.current?.scrollIntoView?.({ block: "nearest" }),
    );
  }, []);

  const onCursorFocus = useCallback(() => {
    const picker = pickerRef.current;
    if (!picker) return;
    const next = picker.first();
    setFocusedSlot(next);
    picker.announce(next);
    if (next) revealCursor();
  }, [pickerRef, revealCursor]);

  const onCursorBlur = useCallback(() => {
    setFocusedSlot(null);
  }, []);

  const onCursorKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const picker = pickerRef.current;
      if (!picker || e.metaKey || e.ctrlKey || e.altKey) return;
      if (
        e.key === "ArrowUp" ||
        e.key === "ArrowDown" ||
        e.key === "ArrowLeft" ||
        e.key === "ArrowRight" ||
        e.key === "Home" ||
        e.key === "End"
      ) {
        e.preventDefault();
        const key = logicalArrow(e.key, isRtl(e.currentTarget)) as SlotStepKey;
        const next = focusedSlot ? picker.step(focusedSlot, key) : picker.first();
        if (next) {
          setFocusedSlot(next);
          picker.announce(next);
          revealCursor();
        } else if (!focusedSlot) {
          picker.announce(null);
        }
        return;
      }
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        if (focusedSlot) picker.pick(focusedSlot);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setFocusedSlot(null);
        cursorRef.current?.blur();
      }
    },
    [focusedSlot, pickerRef, revealCursor],
  );

  // marquee gets first refusal on the pointerdown; create-drag only if it declines
  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      setFocusedSlot(null);
      if (selection && marquee.tryStart(e)) return;
      onCanvasPointerDown(e);
    },
    [selection, marquee, onCanvasPointerDown],
  );

  // where a paste lands; a ref write, never a render input — measured once per frame, not per move
  const hoverPoint = useRef({ x: 0, y: 0 });
  const hoverFrame = useRef(0);
  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.buttons !== 0) return;
      const hover = selection?.hover;
      if (!hover) return;
      hoverPoint.current = { x: e.clientX, y: e.clientY };
      if (hoverFrame.current) return;
      hoverFrame.current = requestAnimationFrame(() => {
        hoverFrame.current = 0;
        const canvas = canvasRef.current;
        if (!canvas) return;
        const { x, y } = hoverPoint.current;
        hover.current = gridCellAt(
          gridBox(canvas),
          { clientX: x, clientY: y },
          dayCount,
          g,
          g.snapMinutes,
        );
      });
    },
    [selection, canvasRef, dayCount, g],
  );

  const onPointerLeave = useCallback(() => {
    cancelAnimationFrame(hoverFrame.current);
    hoverFrame.current = 0;
    if (selection) selection.hover.current = null;
  }, [selection]);
  useEffect(() => () => cancelAnimationFrame(hoverFrame.current), []);

  // modifier-clicks select and must not arm a drag; refs keep the handlers stable
  const latest = useLatest({ selection, onEventPointerDown, onSelect });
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
    [latest],
  );
  const onBlockActivate = useCallback(
    (ev: PlacedEvent) => latest.current.onSelect?.(ev.id, { click: true }),
    [latest],
  );

  // keyed by event key, not placement id: both segments of a cross-midnight event light up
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
      <div data-pager-gutter className="shrink-0"><C.TimeGutter
        minutesToPx={g.minutesToPx}
        /* the first hour sits at y=0 where a centred label would clip, so labels start one hour in */
        startHour={g.dayStartHour + 1}
        endHour={g.dayEndHour}
        height={g.canvasHeight}
        formatHour={(hour) => g.formatMinutes(hour * 60)}
      /></div>

      {/* `render` keeps the canvas the same element the engine measures against */}
      <C.MenuHost
        resolveTarget={(e) =>
          gridMenuTarget(e, { host: canvasRef.current, events: timed, dayCount, settings: g })
        }
        host={canvasRef}
        days={columns}
        todayIndex={todayIndex}
        isSelected={isSelected}
        viewSetting={viewSetting}
        onSwitchView={onSwitchView}
        onSelect={onSelect}
        render={
          <div
            ref={canvasRef}
            data-cal-canvas
            data-cramped={cramped || undefined}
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
        <TimeShade
          todayIndex={todayIndex}
          dayCount={dayCount}
          workingHours={workingHours}
          columns={columns}
        />

        {Array.from({ length: dayCount }, (_, i) => (
          <div
            key={i}
            aria-hidden
            className="pointer-events-none absolute inset-y-0 border-s border-border/70"
            style={{ insetInlineStart: `${(i / dayCount) * 100}%` }}
          />
        ))}

        {/* not `role="grid"`: `lib/keyboard-scope` would treat it as owning its own keys */}
        {Array.from({ length: dayCount }, (_, day) => {
          const column = columnEvents[day];
          return (
            <div
              key={day}
              role="list"
              aria-label={columnLabel(columns[day], column.length, g.locale, g.t)}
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
                    tabIndex={rovingTab(rovingId, event.id)}
                    registerNode={registerNode}
                    onPointerDown={onBlockPointerDown}
                    onActivate={onBlockActivate}
                  />
                </div>
              ))}
            </div>
          );
        })}

        {slotAt && C.SlotPreview !== NoSlotPreview ? (
          <SlotPreviewLayer
            /* another page under a resting pointer is other days: start over */
            key={rangeKey}
            Preview={C.SlotPreview}
            canvasRef={canvasRef}
            dayCount={dayCount}
            slotAt={slotAt}
            focusedSlot={focusedSlot}
            minutesToPx={g.minutesToPx}
          />
        ) : null}

        {slotPicker ? (
          <div
            ref={cursorRef}
            data-cal-slot-cursor
            role="button"
            tabIndex={0}
            aria-label={focusedSlot ? slotPicker.label(focusedSlot) : g.t("grid_slot_picker_label")}
            onFocus={onCursorFocus}
            onBlur={onCursorBlur}
            onKeyDown={onCursorKeyDown}
            className={
              focusedSlot
                ? "pointer-events-none absolute z-4 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                : "pointer-events-none absolute left-0 top-0 size-0 overflow-hidden outline-none"
            }
            style={
              focusedSlot && focusedSlot.dayIndex < dayCount
                ? {
                    top: g.minutesToPx(focusedSlot.startMin),
                    height: g.minutesToPx(focusedSlot.endMin) - g.minutesToPx(focusedSlot.startMin),
                    insetInlineStart: `${(focusedSlot.dayIndex / dayCount) * 100}%`,
                    width: `${100 / dayCount}%`,
                  }
                : undefined
            }
          />
        ) : null}

        <div ref={draftRef} hidden data-cal-draft className="absolute z-30">
          <span aria-hidden data-slot="draft-bar" />
          <span data-slot="draft-label" />
        </div>

        <div
          ref={boxRef}
          hidden
          aria-hidden
          data-cal-marquee
          data-craft="intent-threshold"
          className="pointer-events-none absolute left-0 top-0 z-40 rounded-xs border border-primary/70 bg-primary/10"
        />

        <C.NowIndicator todayIndex={todayIndex} dayCount={dayCount} />
      </C.MenuHost>
    </div>
  );
});
