"use client";

/**
 * month-view — the 6×7 cell grid.
 *
 * Reuses the ordinary projection: `resolveView("month", …)` returns 42
 * columns, `projectEvents` places into them, and `lib/month-grid` packs those
 * placements into per-cell rows. Nothing about the store or the projection
 * knows a month view exists.
 *
 * Invariants: accessible names are built from each column's own `Date`, never
 * a canonical weekday list indexed by column; the per-cell chip-row count is
 * measured via `ResizeObserver` (first render uses a fixed default so server
 * and client markup agree); chips carry `data-cal-event` so the view-morph
 * FLIP can track them across views.
 */

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import type React from "react";
import {
  formatRange,
  type TimeFormatOptions,
  type KloqView,
  type PlacedEvent,
  type ViewDescriptor,
} from "../lib/calendar-types";
import { hiddenOn, layoutMonth, type MonthLayout, type MonthChip } from "../lib/month-grid";
import { formatDate } from "../lib/date-format";
import { useKloqSettings } from "./settings-context";
import { cn } from "../lib/utils";
import { ContextMenu, ContextMenuTrigger } from "../ui/context-menu";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { EVENT_COLORS, EVENT_TEXT_CSS } from "../lib/event-palette";
import {
  createJiggle,
  JIGGLE_REST,
  jiggleTransform,
  liftOf,
  stepJiggle,
  type JiggleState,
} from "../lib/drag-physics";
import { springLinear, type CommitResult } from "./use-drag-engine";
import {
  EventContextMenu,
  GridContextMenu,
  type CalendarMenuTarget,
} from "./event-context-menu";

/** Chip row height in px — chip (18) + 2px gap. */
const CHIP_H = 20;
/** Space the date number takes at the top of a cell. */
const CELL_HEAD = 24;
/** Rows assumed before the cell has been measured (and on the server). */
const DEFAULT_SLOTS = 3;
/** Where a "New event here" from a month cell lands. */
const MONTH_NEW_EVENT_MIN = 9 * 60;

export interface MonthViewProps {
  view: ViewDescriptor;
  /** every visible event, placed into the month's 42 columns */
  events: PlacedEvent[];
  selectedId: string | null;
  registerNode: (id: string, node: HTMLElement | null) => void;
  /** select an event — this is what opens the panel */
  onSelect: (id: string | null, opts?: { isNew?: boolean }) => void;
  /** drill into a single day (clicking the date number) */
  onOpenDay: (date: Date) => void;
  viewSetting: KloqView;
  onSwitchView: (view: KloqView) => void;
  /**
   * The one event carrying `tabIndex={0}` — see `lib/roving.ts`. Month chips
   * are real `<button>`s, so without this a 42-cell month puts every visible
   * event in the tab order and Tab takes forty presses to leave the calendar.
   */
  rovingId?: string | null;
  /**
   * Drag a chip to another day: `dayDelta` is whole days, sign included. The
   * host owns the commit (time-of-day is preserved; a series instance gets
   * the scope question). Omit it and chips stay click-only.
   */
  onMoveByDays?: (id: string, dayDelta: number) => CommitResult;
}

/** `0` for the roving event, `-1` for the rest, `undefined` to opt out. */
function rovingTab(rovingId: string | null | undefined, id: string) {
  return rovingId === undefined ? undefined : rovingId === id ? 0 : -1;
}

export function MonthView({
  view,
  events,
  selectedId,
  registerNode,
  onSelect,
  onOpenDay,
  viewSetting,
  onSwitchView,
  rovingId,
  onMoveByDays,
}: MonthViewProps) {
  const g = useKloqSettings();
  const gridRef = useRef<HTMLDivElement>(null);
  const [slots, setSlots] = useState(DEFAULT_SLOTS);

  // Measure a real cell rather than dividing the container: the cell carries
  // its own padding and border, and guessing them is how "+N more" starts
  // lying about how many events are hidden.
  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const cell = grid.querySelector<HTMLElement>("[data-month-day]");
      if (!cell) return;
      const room = cell.clientHeight - CELL_HEAD;
      setSlots(Math.max(1, Math.floor(room / CHIP_H)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(grid);
    return () => ro.disconnect();
  }, []);

  const weeks = Math.max(1, Math.ceil(view.dayCount / 7));
  const layout = useMemo(
    () => layoutMonth(events, { dayCount: view.dayCount, slots }),
    [events, view.dayCount, slots],
  );

  const month = view.month?.getMonth();
  const inMonth = (d: Date) => month === undefined || d.getMonth() === month;

  /* ── context menu ──────────────────────────────────────────────────
     Resolved off the cell under the pointer rather than off pointer x/y
     against a column width: a month cell is a real element, so there's no
     geometry to re-derive and nothing to get wrong at the edges. */
  const [target, setTarget] = useState<CalendarMenuTarget | null>(null);
  const pending = useRef<CalendarMenuTarget | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const onContextMenuCapture = useCallback(
    (e: React.MouseEvent) => {
      pending.current = null;
      const el = e.target as HTMLElement | null;
      const chip = el?.closest?.("[data-cal-event]") as HTMLElement | null;
      const id = chip?.dataset.calEvent;
      if (id) {
        const event = events.find((ev) => ev.id === id);
        if (event) pending.current = { kind: "event", event };
        return;
      }
      const cell = el?.closest?.("[data-month-day]") as HTMLElement | null;
      const col = Number(cell?.dataset.monthDay);
      if (!Number.isFinite(col)) return;
      pending.current = {
        kind: "slot",
        col,
        startMin: MONTH_NEW_EVENT_MIN,
        allDay: false,
      };
    },
    [events],
  );

  const onOpenChange = (next: boolean) => {
    if (next && !pending.current) return;
    if (next) setTarget(pending.current);
    setMenuOpen(next);
  };

  return (
    <ContextMenu open={menuOpen} onOpenChange={onOpenChange}>
      <ContextMenuTrigger
        onContextMenuCapture={onContextMenuCapture}
        render={
          <div
            ref={gridRef}
            role="table"
            aria-label={`Month of ${view.month?.toLocaleDateString(g.locale, { month: "long", year: "numeric" }) ?? ""}`}
            className="flex min-h-0 min-w-0 flex-1 flex-col"
          />
        }
      >
        {/* weekday header row — names come from the real dates in row 1 */}
        <div role="row" className="grid shrink-0 border-b" style={COLS}>
          {view.days.slice(0, 7).map((d, i) => (
            <div
              key={i}
              role="columnheader"
              data-cal-day-header
              className="border-l border-border/70 px-2 py-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground first:border-l-0"
            >
              <abbr
                title={view.namesLong[i]}
                className="no-underline"
                suppressHydrationWarning
              >
                {view.namesShort[i]}
              </abbr>
            </div>
          ))}
        </div>

        <div
          role="rowgroup"
          className="grid min-h-0 flex-1"
          style={{ gridTemplateRows: `repeat(${weeks}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: weeks }, (_, w) => (
            <MonthWeekRow
              key={w}
              week={w}
              view={view}
              layout={layout}
              slots={slots}
              inMonth={inMonth}
              selectedId={selectedId}
              registerNode={registerNode}
              onSelect={onSelect}
              onOpenDay={onOpenDay}
              rovingId={rovingId}
              onMoveByDays={onMoveByDays}
            />
          ))}
        </div>
      </ContextMenuTrigger>

      {target?.kind === "event" ? (
        <EventContextMenu
          event={target.event}
          selected={target.event.id === selectedId}
          host={gridRef}
          days={view.days}
          onSelect={onSelect}
          close={() => setMenuOpen(false)}
        />
      ) : target ? (
        <GridContextMenu
          slot={target}
          host={gridRef}
          days={view.days}
          // there is no hour axis to scroll to in a month — "Jump to now"
          // would be a control that does nothing, so it stays disabled
          todayIndex={-1}
          viewSetting={viewSetting}
          onSwitchView={onSwitchView}
          onSelect={onSelect}
          close={() => setMenuOpen(false)}
        />
      ) : null}
    </ContextMenu>
  );
}

const COLS: React.CSSProperties = {
  gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
};

interface WeekRowProps {
  week: number;
  view: ViewDescriptor;
  layout: ReturnType<typeof layoutMonth>;
  slots: number;
  inMonth: (d: Date) => boolean;
  selectedId: string | null;
  registerNode: (id: string, node: HTMLElement | null) => void;
  onSelect: (id: string | null, opts?: { isNew?: boolean }) => void;
  onOpenDay: (date: Date) => void;
  rovingId?: string | null;
  onMoveByDays?: (id: string, dayDelta: number) => CommitResult;
}

function MonthWeekRow({
  week,
  view,
  layout,
  slots,
  inMonth,
  selectedId,
  registerNode,
  onSelect,
  onOpenDay,
  rovingId,
  onMoveByDays,
}: WeekRowProps) {
  const g = useKloqSettings();
  const first = week * 7;
  const cols = Array.from({ length: 7 }, (_, i) => first + i).filter(
    (d) => d < view.dayCount,
  );
  const chips = layout.chips.filter((c) => c.week === week);

  return (
    <div role="row" className="relative grid border-b" style={COLS}>
      {cols.map((day) => {
        const date = view.days[day];
        const isToday = day === view.todayIndex;
        const count = layout.byDay[day]?.length ?? 0;
        return (
          <div
            key={day}
            role="cell"
            data-month-day={day}
            aria-label={cellLabel(date, view.namesLong[day], count, g.locale)}
            className={cn(
              "relative min-w-0 border-l border-border/70 first:border-l-0",
              !inMonth(date) && "bg-muted/25",
            )}
          >
            <div className="flex h-6 items-center justify-end px-1">
              <button
                type="button"
                onClick={() => onOpenDay(date)}
                suppressHydrationWarning
                aria-label={`Open ${fullDate(date, g.locale)}`}
                className={cn(
                  "flex size-5 cursor-pointer items-center justify-center rounded-full text-[11px] tabular-nums outline-none transition-[background-color,color] duration-150",
                  "hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
                  isToday
                    ? "bg-primary font-medium text-primary-foreground hover:bg-primary"
                    : inMonth(date)
                      ? "text-foreground/80"
                      : "text-muted-foreground/60",
                )}
              >
                {date.getDate()}
              </button>
            </div>

            {layout.overflow[day] > 0 ? (
              <MoreButton
                day={day}
                view={view}
                layout={layout}
                slots={slots}
                onSelect={onSelect}
              />
            ) : null}
          </div>
        );
      })}

      {/* Bars are absolutely positioned over the row, not nested in a day
          cell: a multi-day event is ONE element spanning columns. The wrapper
          is a `cell` so the row's children stay valid ARIA table structure;
          `pointer-events-none` keeps the day cells clickable underneath and
          the chips re-enable themselves. */}
      <div
        role="cell"
        aria-label="Events"
        className="pointer-events-none absolute inset-0"
      >
        {chips.map((chip) => (
          <MonthChipBar
            key={`${chip.event.id}:${chip.week}`}
            chip={chip}
            view={view}
            selected={chip.event.id === selectedId}
            tabIndex={rovingTab(rovingId, chip.event.id)}
            registerNode={registerNode}
            onSelect={onSelect}
            onMoveByDays={onMoveByDays}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * A module-level literal, not an inline object: it is the cache key for the
 * shared formatter (`lib/date-format`), and `toLocaleDateString` would build a
 * new `Intl.DateTimeFormat` on every one of the hundreds of calls a dense
 * month makes.
 */
const FULL_DATE: Intl.DateTimeFormatOptions = {
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
};

const fullDate = (d: Date, locale?: string) =>
  formatDate(d, locale, FULL_DATE);

function cellLabel(
  date: Date,
  nameLong: string,
  count: number,
  locale?: string,
): string {
  const when = fullDate(date, locale) || nameLong;
  if (count === 0) return `${when}, no events`;
  return `${when}, ${count} event${count === 1 ? "" : "s"}`;
}

/** Accessible name for a chip: what, when, and — for a bar — how long. */
export function chipLabel(
  event: PlacedEvent,
  date: Date,
  opts?: TimeFormatOptions,
): string {
  const title = event.title || "Untitled";
  const when = fullDate(date, opts?.locale);
  if (event.allDay) {
    const span = event.endDayIndex - event.dayIndex + 1;
    return span > 1
      ? `${title}, all day, ${span} days from ${when}`
      : `${title}, all day, ${when}`;
  }
  return `${title}, ${when}, ${formatRange(event.startMin, event.endMin, opts)}`;
}

interface ChipBarProps {
  chip: MonthChip;
  view: ViewDescriptor;
  selected: boolean;
  /** roving tabindex from the owning view; `undefined` leaves the button native */
  tabIndex?: number;
  registerNode: (id: string, node: HTMLElement | null) => void;
  onSelect: (id: string | null, opts?: { isNew?: boolean }) => void;
  onMoveByDays?: (id: string, dayDelta: number) => CommitResult;
}

/** Movement below this is a click; past it, a drag. Same feel as the grid. */
const MONTH_DRAG_THRESHOLD = 4;
const MONTH_SPRING = springLinear();
const MONTH_SPRING_MS = 320;

const reducedMotion = () =>
  typeof matchMedia !== "undefined" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;

interface MonthDrag {
  pointerId: number;
  /** where the pointer went down — every offset is measured from here */
  x0: number;
  y0: number;
  /** last pointer position, for velocity and the drop cell */
  x: number;
  y: number;
  t: number;
  fromDay: number | null;
  moved: boolean;
  hover: HTMLElement | null;
  /** the lifted clone that follows the pointer; the chip itself stays as ghost */
  lift: HTMLElement | null;
  origin: DOMRect | null;
  jiggle: JiggleState;
  jiggleT: number;
  vx: number;
  vy: number;
  raf: number;
  reduced: boolean;
}

/** The month cell (0-based column of the 42) under a point, if any. */
function monthDayAt(x: number, y: number): number | null {
  for (const el of document.elementsFromPoint(x, y)) {
    const day = (el as HTMLElement).dataset?.monthDay;
    if (day !== undefined) return Number(day);
  }
  return null;
}

function MonthChipBar({
  chip,
  view,
  selected,
  tabIndex,
  registerNode,
  onSelect,
  onMoveByDays,
}: ChipBarProps) {
  const g = useKloqSettings();
  const { event } = chip;
  const c = EVENT_COLORS[event.color];
  const span = chip.endCol - chip.startCol + 1;
  const banner = event.allDay || span > 1;

  /* ── drag to another day ──────────────────────────────────────────
     A pointer drag on a chip moves the event a whole day at a time —
     time-of-day is the host's to preserve. Self-contained rather than
     wired into the grid drag engine: a month has no minute axis, no
     snapping and no welds, so the engine's machinery would all be dead
     weight here. The chip follows the pointer; the cell it would land on
     is washed with the accent so the target is never a guess; Escape or
     a zero-day drop is a no-op. The `click` that follows a real drag is
     swallowed, so a drop never doubles as a select. */
  const drag = useRef<MonthDrag | null>(null);
  const suppressClick = useRef(false);

  const washCell = (cell: HTMLElement | null) => {
    const d = drag.current;
    if (!d || d.hover === cell) return;
    if (d.hover) d.hover.style.backgroundColor = "";
    if (cell)
      cell.style.backgroundColor =
        "color-mix(in oklab, var(--accent) 55%, transparent)";
    d.hover = cell;
  };

  /* The chip is clipped by the month's own `overflow-hidden` and stacked
     under later rows, so it cannot be the thing that travels. A clone on
     `body` does: fixed at the chip's rect, carrying the lifted shadow via
     `--lift` and the same spring physics the grid uses. The chip itself
     stays put at 0.4 as the origin ghost — the engine's move, inverted. */
  const pickUp = (node: HTMLElement, d: MonthDrag) => {
    const rect = node.getBoundingClientRect();
    const lift = node.cloneNode(true) as HTMLElement;
    lift.removeAttribute("data-cal-event");
    lift.removeAttribute("aria-pressed");
    lift.setAttribute("data-cal-lift", "");
    lift.setAttribute("aria-hidden", "true");
    lift.tabIndex = -1;
    Object.assign(lift.style, {
      position: "fixed",
      left: `${rect.left}px`,
      top: `${rect.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      margin: "0",
      pointerEvents: "none",
      zIndex: "60",
      transformOrigin: "50% 50%",
      opacity: "1",
    } satisfies Partial<CSSStyleDeclaration>);
    lift.style.setProperty("--lift", d.reduced ? "1" : "0");
    // dark mode is a class on an ancestor; the clone has to land inside it
    (node.closest(".dark") ?? document.body).appendChild(lift);
    node.setAttribute("data-cal-lifted", "");
    node.style.opacity = "0.4";
    if (!d.reduced)
      node.animate([{ opacity: 1 }, { opacity: 0.4 }], {
        duration: 160,
        easing: "ease-out",
      });
    d.lift = lift;
    d.origin = rect;
    const frame = () => {
      const dd = drag.current;
      if (!dd || dd.lift !== lift) return;
      const now = performance.now();
      const dt = dd.jiggleT ? (now - dd.jiggleT) / 1000 : 1 / 60;
      dd.jiggleT = now;
      dd.vx *= 0.92;
      dd.vy *= 0.92;
      let tf = `translate(${dd.x - dd.x0}px, ${dd.y - dd.y0}px)`;
      if (!dd.reduced) {
        stepJiggle(dd.jiggle, { vx: dd.vx, vy: dd.vy, dt, tilt: true });
        tf += jiggleTransform(dd.jiggle);
        lift.style.setProperty("--lift", liftOf(dd.jiggle).toFixed(3));
      }
      lift.style.transform = tf;
      dd.raf = requestAnimationFrame(frame);
    };
    d.raf = requestAnimationFrame(frame);
  };

  /** Every chip of this event in the grid — a multi-week span is several. */
  const chipsOf = (node: HTMLElement) =>
    Array.from(
      (node.closest('[role="grid"]') ?? document).querySelectorAll<HTMLElement>(
        `[data-cal-event="${CSS.escape(event.id)}"]`,
      ),
    );

  const unghost = (nodes: HTMLElement[], fade: boolean) => {
    for (const n of nodes) {
      n.removeAttribute("data-cal-lifted");
      n.style.opacity = "";
      if (fade)
        n.animate([{ opacity: 0.4 }, { opacity: 1 }], {
          duration: 120,
          easing: "ease-out",
        });
    }
  };

  const endDrag = (node: HTMLElement, commit: boolean) => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    cancelAnimationFrame(d.raf);
    if (d.hover) d.hover.style.backgroundColor = "";
    if (!d.moved || !d.lift || !d.origin) return;
    suppressClick.current = true;
    const lift = d.lift;
    const origin = d.origin;
    const from = lift.style.transform;
    const lifted = lift.style.getPropertyValue("--lift") || "1";

    // spring home under the ghost, then let the chip take over
    const home = () => {
      const finish = () => {
        lift.remove();
        unghost(chipsOf(node), !d.reduced);
      };
      if (d.reduced) return finish();
      const anim = lift.animate(
        [
          { transform: from, "--lift": lifted },
          { transform: `translate(0px, 0px)${JIGGLE_REST}`, "--lift": "0" },
        ],
        { duration: MONTH_SPRING_MS, easing: MONTH_SPRING },
      );
      anim.onfinish = finish;
    };

    const toDay = commit ? monthDayAt(d.x, d.y) : null;
    if (toDay === null || d.fromDay === null || toDay === d.fromDay)
      return home();

    /* Glide the clone onto the chip React just rendered in the new cell,
       and only then reveal it. The rAF is the seam: the store update has
       rendered by then (a discrete event flushes synchronously; a deferred
       commit flushes before resolving) and nothing has painted yet. */
    const land = () =>
      requestAnimationFrame(() => {
        const next = chipsOf(node);
        const target = next[0];
        if (!target) {
          lift.remove();
          return;
        }
        const to = target.getBoundingClientRect();
        for (const n of next) {
          n.removeAttribute("data-cal-lifted");
          n.style.opacity = "0";
        }
        const finish = () => {
          lift.remove();
          for (const n of next) n.style.opacity = "";
        };
        if (d.reduced) return finish();
        const anim = lift.animate(
          [
            { transform: lift.style.transform, width: `${origin.width}px`, "--lift": lifted },
            {
              transform: `translate(${to.left - origin.left}px, ${to.top - origin.top}px)${JIGGLE_REST}`,
              width: `${to.width}px`,
              "--lift": "0",
            },
          ],
          { duration: MONTH_SPRING_MS * 0.6, easing: MONTH_SPRING },
        );
        anim.onfinish = finish;
      });

    const result = onMoveByDays?.(event.id, toDay - d.fromDay);
    if (result && typeof result.then === "function") {
      // the host is asking (which occurrence?) — stay lifted until it answers
      void result.then(
        (ok) => (ok ? land() : home()),
        () => home(),
      );
      return;
    }
    land();
  };

  const dragHandlers =
    onMoveByDays && !event.readOnly
      ? {
          onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
            if (e.button !== 0 || drag.current) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = {
              pointerId: e.pointerId,
              x0: e.clientX,
              y0: e.clientY,
              x: e.clientX,
              y: e.clientY,
              t: e.timeStamp,
              fromDay: monthDayAt(e.clientX, e.clientY),
              moved: false,
              hover: null,
              lift: null,
              origin: null,
              jiggle: createJiggle(),
              jiggleT: 0,
              vx: 0,
              vy: 0,
              raf: 0,
              reduced: reducedMotion(),
            };
          },
          onPointerMove: (e: React.PointerEvent<HTMLButtonElement>) => {
            const d = drag.current;
            if (!d || e.pointerId !== d.pointerId) return;
            if (
              !d.moved &&
              Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < MONTH_DRAG_THRESHOLD
            )
              return;
            if (!d.moved) {
              d.moved = true;
              pickUp(e.currentTarget, d);
            }
            const dt = Math.max(1, e.timeStamp - d.t);
            d.vx = d.vx * 0.8 + ((e.clientX - d.x) / dt) * 1000 * 0.2;
            d.vy = d.vy * 0.8 + ((e.clientY - d.y) / dt) * 1000 * 0.2;
            d.x = e.clientX;
            d.y = e.clientY;
            d.t = e.timeStamp;
            let cell: HTMLElement | null = null;
            for (const el of document.elementsFromPoint(e.clientX, e.clientY)) {
              if ((el as HTMLElement).dataset?.monthDay !== undefined) {
                cell = el as HTMLElement;
                break;
              }
            }
            washCell(cell);
          },
          onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
            endDrag(e.currentTarget, true);
          },
          onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
            endDrag(e.currentTarget, false);
          },
          onKeyDownCapture: (e: React.KeyboardEvent<HTMLButtonElement>) => {
            if (e.key === "Escape" && drag.current?.moved) {
              e.stopPropagation();
              endDrag(e.currentTarget, false);
            }
          },
        }
      : {};

  return (
    <button
      type="button"
      data-cal-event={event.id}
      ref={(node) => registerNode(event.id, node)}
      onClick={() => {
        if (suppressClick.current) {
          suppressClick.current = false;
          return;
        }
        onSelect(event.id);
      }}
      {...dragHandlers}
      aria-pressed={selected}
      tabIndex={tabIndex}
      aria-label={chipLabel(event, view.days[chip.startDay], g.timeFormat)}
      className={cn(
        "pointer-events-auto absolute z-10 flex cursor-pointer items-center gap-1 overflow-hidden rounded-[4px] px-1 text-left text-[11px] leading-none outline-none transition-[background-color,box-shadow] duration-150",
        "focus-visible:z-20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
        // a banner paints the tint, so it needs the derived ink; a dot chip
        // sits on the plain cell and keeps the theme's own foreground
        banner ? cn(c.tint, c.ink) : "hover:bg-accent/60",
        selected && cn("z-20 ring-2", c.ring),
        // a bar that runs past this row squares off, so the eye reads it as
        // continuing rather than as two separate events
        chip.continuesBefore && "rounded-l-none",
        chip.continuesAfter && "rounded-r-none",
      )}
      style={{
        top: CELL_HEAD + chip.slot * CHIP_H,
        height: CHIP_H - 2,
        left: `calc(${(chip.startCol / 7) * 100}% + 3px)`,
        width: `calc(${(span / 7) * 100}% - 6px)`,
        ...(banner ? { color: EVENT_TEXT_CSS } : null),
      }}
    >
      {banner ? null : (
        <span
          aria-hidden
          className={cn("size-1.5 shrink-0 rounded-full", c.bar)}
        />
      )}
      <span className="truncate font-medium">
        {event.title || "Untitled"}
      </span>
      {banner ? null : (
        <span className="shrink-0 truncate text-muted-foreground">
          {g.formatMinutes(event.startMin)}
        </span>
      )}
    </button>
  );
}

interface MoreButtonProps {
  day: number;
  view: ViewDescriptor;
  /** the whole layout — the hidden list is derived on OPEN, see below */
  layout: MonthLayout;
  slots: number;
  onSelect: (id: string | null, opts?: { isNew?: boolean }) => void;
}

/**
 * The overflow control. The hidden list is derived on OPEN, not on render:
 * React evaluates a popover's children even while closed, and `hiddenOn` +
 * one localised date per hidden event across a dense month is the most
 * expensive render in the calendar. The closed state needs only the count,
 * which `layout.overflow` already has.
 */
function MoreButton({ day, view, layout, slots, onSelect }: MoreButtonProps) {
  const g = useKloqSettings();
  const [open, setOpen] = useState(false);
  const date = view.days[day];
  const n = layout.overflow[day] ?? 0;
  if (n === 0) return null;
  const hidden = open ? hiddenOn(layout, day) : [];

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        data-cal-more
        className="absolute right-1 z-20 cursor-pointer truncate rounded-[4px] px-1 text-[11px] leading-none text-muted-foreground outline-none transition-colors duration-150 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
        style={{ top: CELL_HEAD + (slots - 1) * CHIP_H, height: CHIP_H - 2 }}
        aria-label={`Show ${n} more event${n === 1 ? "" : "s"} on ${fullDate(date, g.locale)}`}
      >
        +{n} more
      </PopoverTrigger>
      <PopoverPopup className="w-56" side="bottom" align="center">
        <div className="flex flex-col gap-1">
          <div
            className="px-1 pb-1 text-xs font-medium text-muted-foreground"
            suppressHydrationWarning
          >
            {fullDate(date, g.locale)}
          </div>
          {hidden.map((event) => {
            const c = EVENT_COLORS[event.color];
            return (
              <button
                key={event.id}
                type="button"
                aria-label={chipLabel(event, date, g.timeFormat)}
                onClick={() => {
                  setOpen(false);
                  onSelect(event.id);
                }}
                className="flex cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-xs outline-none transition-colors duration-150 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span
                  aria-hidden
                  className={cn("size-1.5 shrink-0 rounded-full", c.bar)}
                />
                <span className="truncate font-medium">
                  {event.title || "Untitled"}
                </span>
                {event.allDay ? null : (
                  <span className="ms-auto shrink-0 text-muted-foreground">
                    {g.formatMinutes(event.startMin)}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </PopoverPopup>
    </Popover>
  );
}
