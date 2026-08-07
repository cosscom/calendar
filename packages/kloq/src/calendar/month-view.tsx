"use client";

/**
 * month-view — the 6×7 cell grid.
 *
 * Reuses the ordinary projection: `resolveView("month", …)` returns 42
 * columns, `projectEvents` places into them, and `lib/month-grid` packs those
 * placements into per-cell rows. Nothing about the store or the projection
 * knows a month view exists.
 *
 * Craft notes
 *  - **Cells carry real dates.** Every accessible name is built from the
 *    column's own `Date` and `view.namesLong`, never from a canonical weekday
 *    list indexed by column — that indirection is exactly the a11y bug the
 *    date model was refactored to kill.
 *  - **`+N more` is a real control.** The all-day lane's version is a
 *    `pointer-events-none` span: unreachable by mouse, keyboard and screen
 *    reader alike. This one is a `<button>` that opens a popover listing the
 *    hidden events, each of them focusable and selectable.
 *  - **Slot count is measured, not assumed.** The number of chip rows a cell
 *    can hold comes from its real height via a `ResizeObserver`, so the
 *    overflow count is honest at every container size. The first render uses
 *    a fixed default so server and client markup agree.
 *  - **Chips enter on the shared FLIP.** They carry `data-cal-event`, so the
 *    view-morph in `calendar-app` glides an event from its grid block to its
 *    month chip and back.
 */

import { useCallback, useLayoutEffect, useRef, useState } from "react";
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
  const layout = layoutMonth(events, { dayCount: view.dayCount, slots });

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

      {/* Bars are absolutely positioned over the row, not nested in a cell:
          a multi-day event is ONE element spanning columns, which is what
          makes it read as a continuous banner instead of N repeats. */}
      {chips.map((chip) => (
        <MonthChipBar
          key={`${chip.event.id}:${chip.week}`}
          chip={chip}
          view={view}
          selected={chip.event.id === selectedId}
          tabIndex={rovingTab(rovingId, chip.event.id)}
          registerNode={registerNode}
          onSelect={onSelect}
        />
      ))}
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
}

function MonthChipBar({
  chip,
  view,
  selected,
  tabIndex,
  registerNode,
  onSelect,
}: ChipBarProps) {
  const g = useKloqSettings();
  const { event } = chip;
  const c = EVENT_COLORS[event.color];
  const span = chip.endCol - chip.startCol + 1;
  const banner = event.allDay || span > 1;

  return (
    <button
      type="button"
      data-cal-event={event.id}
      ref={(node) => registerNode(event.id, node)}
      onClick={() => onSelect(event.id)}
      aria-pressed={selected}
      tabIndex={tabIndex}
      aria-label={chipLabel(event, view.days[chip.startDay], g.timeFormat)}
      className={cn(
        "absolute z-10 flex cursor-pointer items-center gap-1 overflow-hidden rounded-[4px] px-1 text-left text-[11px] leading-none outline-none transition-[background-color,box-shadow] duration-150",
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
 * The overflow control. A real button with a real accessible name, opening a
 * real popover — the all-day lane's `pointer-events-none` count is the exact
 * mistake this exists not to repeat.
 *
 * ## The hidden list is built on open, not on render
 *
 * The popover's contents are portalled and are NOT mounted while it is closed
 * — but React still evaluates the children you hand it, and building them
 * means `hiddenOn` plus one `chipLabel` (a full localised date) per hidden
 * event. Every cell in a dense month overflows, so that was the entire store
 * formatted into accessible names, on every render, for a popup nobody opened.
 * Measured at 5,764 hidden events: **340ms per render**, the largest single
 * cost anywhere in the calendar — more than the projection that produced them.
 *
 * The count is the only thing the closed state needs, and `layout.overflow`
 * already has it. So the closed control costs one array read, and the list is
 * derived the moment it is actually asked for. Nothing about the rendered
 * markup, the accessible name, or the popover's contents changes.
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
