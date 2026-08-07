"use client";

/**
 * agenda-view — the schedule list.
 *
 * A chronological list grouped by day, empty days dropped. It's the natural
 * mobile default and the only surface here with no geometry at all: no
 * columns, no overlap, no px↔time math. Grouping lives in `lib/agenda` so the
 * decisions that matter (which days show, what order inside a day) are
 * testable without rendering.
 *
 * Craft notes
 *  - **Sticky day headings.** The date you're reading under stays pinned, so
 *    a long scroll never leaves you without an answer to "which day is this".
 *  - **Rows are buttons in a list.** `role="list"`/`role="listitem"` with a
 *    per-row accessible name built from the row's own real date — not a
 *    canonical weekday indexed by column.
 *  - **Continuations are labelled, not repeated silently.** A multi-day event
 *    appears on every day it covers (that's the point of an agenda), and the
 *    repeats say "continues" rather than reading as separate events.
 *  - **Chips carry `data-cal-event`**, so the view-morph FLIP in
 *    `calendar-app` glides events between the grid and the list.
 */

import { useCallback, useRef, useState } from "react";
import type React from "react";
import { groupAgenda, type AgendaEntry } from "../lib/agenda";
import {
  formatRange,
  type TimeFormatOptions,
  type KloqView,
  type PlacedEvent,
  type ViewDescriptor,
} from "../lib/calendar-types";
import { cn } from "../lib/utils";
import { useKloqSettings } from "./settings-context";
import { formatDate } from "../lib/date-format";
import { ContextMenu, ContextMenuTrigger } from "../ui/context-menu";
import { EVENT_COLORS } from "../lib/event-palette";
import {
  EventContextMenu,
  GridContextMenu,
  type CalendarMenuTarget,
} from "./event-context-menu";

/** Where a "New event here" from an agenda row lands. */
const AGENDA_NEW_EVENT_MIN = 9 * 60;

export interface AgendaViewProps {
  view: ViewDescriptor;
  events: PlacedEvent[];
  selectedId: string | null;
  registerNode: (id: string, node: HTMLElement | null) => void;
  onSelect: (id: string | null, opts?: { isNew?: boolean }) => void;
  /** drill into a single day (clicking a day heading) */
  onOpenDay: (date: Date) => void;
  viewSetting: KloqView;
  onSwitchView: (view: KloqView) => void;
  /**
   * The one event carrying `tabIndex={0}` — see `lib/roving.ts`. Agenda rows
   * are real `<button>`s, and a 30-day agenda can hold a hundred of them; the
   * roving index keeps the whole list to one tab stop.
   */
  rovingId?: string | null;
}

export function AgendaView({
  view,
  events,
  selectedId,
  registerNode,
  onSelect,
  onOpenDay,
  viewSetting,
  onSwitchView,
  rovingId,
}: AgendaViewProps) {
  const g = useKloqSettings();
  const hostRef = useRef<HTMLDivElement>(null);
  const agenda = groupAgenda(events, view);

  const [target, setTarget] = useState<CalendarMenuTarget | null>(null);
  const pending = useRef<CalendarMenuTarget | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const onContextMenuCapture = useCallback(
    (e: React.MouseEvent) => {
      pending.current = null;
      const el = e.target as HTMLElement | null;
      const row = el?.closest?.("[data-cal-event]") as HTMLElement | null;
      const id = row?.dataset.calEvent;
      if (id) {
        const event = events.find((ev) => ev.id === id);
        if (event) pending.current = { kind: "event", event };
        return;
      }
      const group = el?.closest?.("[data-agenda-day]") as HTMLElement | null;
      const col = Number(group?.dataset.agendaDay);
      if (!Number.isFinite(col)) return;
      pending.current = {
        kind: "slot",
        col,
        // clamped into the configured day range: with a 10am start, 9am is
        // not a slot this calendar has
        startMin: g.clampMinutes(AGENDA_NEW_EVENT_MIN),
        allDay: false,
      };
    },
    [events, g],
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
            ref={hostRef}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
          />
        }
      >
        {agenda.days.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-muted-foreground">
            Nothing scheduled in this range.
          </p>
        ) : (
          <div role="list" aria-label="Schedule">
            {agenda.days.map((day) => {
              /* Every row's accessible name repeats this day's full date, and
                 a day can hold hundreds of rows. Formatted once here rather
                 than once per row — the string is identical by construction,
                 so this is pure deduplication. */
              const dateLabel = fullDate(day.date, g.locale);
              return (
                <section
                  key={day.dayIndex}
                  data-agenda-day={day.dayIndex}
                  role="listitem"
                  aria-label={`${dateLabel}, ${day.entries.length} event${day.entries.length === 1 ? "" : "s"}`}
                  className="border-b last:border-b-0"
                >
                  <h3 className="sticky top-0 z-10 flex items-baseline gap-2 border-b bg-background/90 px-4 py-1.5 backdrop-blur">
                    <button
                      type="button"
                      onClick={() => onOpenDay(day.date)}
                      suppressHydrationWarning
                      aria-label={`Open ${dateLabel}`}
                      className={cn(
                        "cursor-pointer rounded-md px-1 text-sm font-medium outline-none transition-colors duration-150 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
                        day.isToday ? "text-foreground" : "text-foreground/80",
                      )}
                    >
                      {formatDate(day.date, g.locale, HEADING_DATE)}
                    </button>
                    {day.isToday ? (
                      <span className="rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-medium text-primary-foreground">
                        Today
                      </span>
                    ) : null}
                    <span
                      className="ms-auto text-[11px] text-muted-foreground"
                      suppressHydrationWarning
                    >
                      {day.date.getFullYear()}
                    </span>
                  </h3>

                  <ul className="flex flex-col py-1">
                    {day.entries.map((entry) => (
                      <li key={`${entry.event.id}:${day.dayIndex}`}>
                        <AgendaRow
                          entry={entry}
                          dateLabel={dateLabel}
                          selected={entry.event.id === selectedId}
                          // A continuation row is the SAME event in the DOM
                          // twice. Both carry `data-cal-event` so the context
                          // menu resolves either one, but only the first day
                          // registers the node — otherwise the registry (and
                          // every FLIP and scroll-into-view that reads it) would
                          // point at whichever row happened to render last.
                          registerNode={
                            entry.continuesBefore ? undefined : registerNode
                          }
                          // Only the FIRST day of a multi-day event can be the
                          // roving target: the continuation rows are the same id
                          // and would put two tab stops on one event.
                          tabIndex={
                            rovingId === undefined || entry.continuesBefore
                              ? undefined
                              : rovingId === entry.event.id
                                ? 0
                                : -1
                          }
                          onSelect={onSelect}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}

            {agenda.emptyDays > 0 ? (
              <p className="px-4 py-3 text-center text-[11px] text-muted-foreground">
                {agenda.emptyDays} empty {agenda.emptyDays === 1 ? "day" : "days"}{" "}
                hidden
              </p>
            ) : null}
          </div>
        )}
      </ContextMenuTrigger>

      {target?.kind === "event" ? (
        <EventContextMenu
          event={target.event}
          selected={target.event.id === selectedId}
          host={hostRef}
          days={view.days}
          onSelect={onSelect}
          close={() => setMenuOpen(false)}
        />
      ) : target ? (
        <GridContextMenu
          slot={target}
          host={hostRef}
          days={view.days}
          // no hour axis to scroll to — "Jump to now" stays disabled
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

/**
 * Module-level literals, so they are stable cache keys for the shared
 * formatter (`lib/date-format`). `toLocaleDateString` builds a fresh
 * `Intl.DateTimeFormat` per call, and an agenda builds one full date string
 * per ROW — the accessible name — so at a few thousand rows the formatter
 * construction was costing more than the projection, the grouping and the
 * layout put together.
 */
const FULL_DATE: Intl.DateTimeFormatOptions = {
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
};
const HEADING_DATE: Intl.DateTimeFormatOptions = {
  weekday: "long",
  month: "long",
  day: "numeric",
};

const fullDate = (d: Date, locale?: string) =>
  formatDate(d, locale, FULL_DATE);

interface AgendaRowProps {
  entry: AgendaEntry;
  /** the row's day, already formatted — see the hoist at the call site */
  dateLabel: string;
  selected: boolean;
  /** roving tabindex from the owning view; `undefined` leaves the button native */
  tabIndex?: number;
  registerNode?: (id: string, node: HTMLElement | null) => void;
  onSelect: (id: string | null, opts?: { isNew?: boolean }) => void;
}

/** The time column: a range for a timed event, "All day" otherwise. */
export function agendaTimeLabel(
  entry: AgendaEntry,
  opts?: TimeFormatOptions,
): string {
  const { event, continuesBefore } = entry;
  if (continuesBefore) return "Continues";
  if (event.allDay) return "All day";
  return formatRange(event.startMin, event.endMin, opts);
}

function AgendaRow({
  entry,
  dateLabel,
  selected,
  tabIndex,
  registerNode,
  onSelect,
}: AgendaRowProps) {
  const g = useKloqSettings();
  const { event } = entry;
  const c = EVENT_COLORS[event.color];
  const time = agendaTimeLabel(entry, g.timeFormat);

  return (
    <button
      type="button"
      data-cal-event={event.id}
      ref={registerNode ? (node) => registerNode(event.id, node) : undefined}
      onClick={() => onSelect(event.id)}
      aria-pressed={selected}
      tabIndex={tabIndex}
      aria-label={rowLabel(event, dateLabel, time, entry.continuesAfter)}
      className={cn(
        "flex w-full cursor-pointer items-center gap-3 px-4 py-1.5 text-left outline-none transition-[background-color,box-shadow] duration-150",
        "hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        selected && cn("bg-accent/60 ring-2 ring-inset", c.ring),
      )}
    >
      <span
        className="w-28 shrink-0 text-xs tabular-nums text-muted-foreground"
        suppressHydrationWarning
      >
        {time}
      </span>
      <span
        aria-hidden
        className={cn("size-2 shrink-0 rounded-full", c.bar)}
      />
      <span className="min-w-0 flex-1 truncate text-sm font-medium">
        {event.title || "Untitled"}
      </span>
      {event.location ? (
        <span className="hidden shrink-0 truncate text-xs text-muted-foreground sm:block">
          {event.location}
        </span>
      ) : null}
    </button>
  );
}

function rowLabel(
  event: PlacedEvent,
  dateLabel: string,
  time: string,
  continuesAfter: boolean,
): string {
  const title = event.title || "Untitled";
  const tail = continuesAfter ? ", continues" : "";
  return `${title}, ${dateLabel}, ${time}${tail}`;
}
