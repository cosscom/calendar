"use client";

/**
 * year-view — twelve mini-months, heat-mapped.
 *
 * The one surface that does not consume the projection. `calendar-app` hands it
 * a `Map` of per-day loads built straight off the store (`lib/year-grid.ts`),
 * because 365 columns of `PlacedEvent` is a great deal of machinery to run in
 * order to end up with one integer per day — see the `resolveView` header for
 * the full argument.
 *
 * Craft notes
 *  - **Density is a neutral wash, and never the only channel.** The ramp is
 *    `color-mix`ed from `--foreground` (theme token, no literal colour, same
 *    discipline as `lib/event-palette.ts`), and every cell's accessible name
 *    carries the real count. Colour summarises; the name informs.
 *  - **Adjacent-month days are omitted, not dimmed.** Twelve months on screen
 *    means 31 January would otherwise appear twice, wearing the same heat both
 *    times. See `buildYearGrid`.
 *  - **One tab stop for 365 buttons.** A roving tabindex (`lib/roving.ts`)
 *    keeps exactly one day tabbable; arrows walk the year, `Home`/`End` walk
 *    the month, `PageUp`/`PageDown` walk months. Each mini-month is a real
 *    `role="grid"`, which is what a multi-month date picker is.
 *  - **Arrows are claimed, not shared.** The handler `preventDefault()`s, and
 *    the document-level keyboard layer bails on `defaultPrevented` — so `←`
 *    steps the year when the grid does not have focus, and moves the cursor
 *    when it does, with no ordering games between the two listeners.
 *  - **The tiles stagger in.** 26ms apart on the shared snap easing, and not at
 *    all under `prefers-reduced-motion`, where the year simply appears.
 */

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import type React from "react";
import {
  addDays,
  parseInstant,
  startOfLocalDay,
  toDateOnlyString,
  type ViewDescriptor,
} from "../lib/calendar-types";
import { rovingTarget } from "../lib/roving";
import {
  buildYearGrid,
  densityFill,
  describeLoad,
  DENSITY_LEVELS,
  loadOn,
  weekdayColumns,
  type DayLoad,
} from "../lib/year-grid";
import { cn } from "../lib/utils";
import { useKloqSettings } from "./settings-context";

/** Stagger between mini-month tiles, ms. Twelve of them at 26ms is a beat. */
const TILE_STAGGER_MS = 26;
/** The shared snap easing — every entrance in the component uses it. */
const SNAP_EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";

const reducedMotion = () =>
  typeof matchMedia === "function" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;

export interface YearViewProps {
  /** the resolved year descriptor — `days` is 1 Jan to 31 Dec */
  view: ViewDescriptor;
  /** which column a mini-month starts on */
  weekStartsOn: number;
  /** per-day loads, keyed `"YYYY-MM-DD"` — see `lib/year-grid` */
  density: ReadonlyMap<string, DayLoad>;
  /** drill into one day (day view) */
  onOpenDay: (date: Date) => void;
  /** drill into one month (month view) */
  onOpenMonth: (month: Date) => void;
}

export function YearView({
  view,
  weekStartsOn,
  density,
  onOpenDay,
  onOpenMonth,
}: YearViewProps) {
  const g = useKloqSettings();
  const year = view.year?.getFullYear() ?? view.days[0]?.getFullYear();
  const rootRef = useRef<HTMLDivElement>(null);
  const nodes = useRef(new Map<string, HTMLButtonElement>()).current;

  const months = useMemo(
    () => (year === undefined ? [] : buildYearGrid(year, weekStartsOn)),
    [year, weekStartsOn],
  );
  const weekdays = useMemo(() => weekdayColumns(weekStartsOn), [weekStartsOn]);
  const weekdayNames = useMemo(
    () =>
      weekdays.map((d) => ({
        short: d.toLocaleDateString(g.locale, { weekday: "narrow" }),
        long: d.toLocaleDateString(g.locale, { weekday: "long" }),
      })),
    [weekdays, g.locale],
  );

  /* ── the roving index ──────────────────────────────────────────────
     `order` is every real day of the year in reading order, and the lead is
     wherever the cursor last was. `rovingTarget` resolves the two into the ONE
     button carrying `tabIndex={0}`: a lead that survived, else the first day —
     so Tab reaches the grid on a fresh render and leaves it in one press. */
  const order = useMemo(() => view.days.map(toDateOnlyString), [view.days]);
  const todayKey =
    view.todayIndex >= 0 ? order[view.todayIndex] : undefined;
  /** The month today is in, so its heading reads as the current one. */
  const todayMonth =
    view.todayIndex >= 0 ? view.days[view.todayIndex].getMonth() : -1;
  const [lead, setLead] = useState<string | null>(null);
  /* Today is where the cursor starts when nothing has moved it — it is the day
     someone opening a year view is looking for. Falls back to the first day of
     the year, which is what `rovingTarget` does with a lead it cannot find. */
  const roving = rovingTarget(order, lead ?? todayKey ?? null);

  /** Move the cursor to a day and take focus with it. */
  const focusDay = useCallback(
    (key: string) => {
      setLead(key);
      nodes.get(key)?.focus();
    },
    [nodes],
  );

  const registerNode = useCallback(
    (key: string, node: HTMLButtonElement | null) => {
      if (node) nodes.set(key, node);
      else nodes.delete(key);
    },
    [nodes],
  );

  /* ── arrow-key navigation ──────────────────────────────────────────
     Claimed with `preventDefault()`, which is also what tells the document-
     level keyboard layer to leave the keystroke alone (it returns early on
     `defaultPrevented`). Without focus in here, `←`/`→` step the year instead —
     the same key meaning the more specific thing when you're holding
     something, exactly as the arrows already work over a selection. */
  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      const from = (e.target as HTMLElement | null)?.dataset?.yearDay;
      if (!from) return;
      // `parseInstant` reads a date-only string as LOCAL midnight; `new Date()`
      // on the same string would read it as UTC and be the wrong day in half
      // the world
      const ms = parseInstant(from);
      if (Number.isNaN(ms)) return;
      const cur = startOfLocalDay(new Date(ms));

      let next: Date | null = null;
      switch (e.key) {
        case "ArrowLeft":
          next = addDays(cur, -1);
          break;
        case "ArrowRight":
          next = addDays(cur, 1);
          break;
        case "ArrowUp":
          next = addDays(cur, -7);
          break;
        case "ArrowDown":
          next = addDays(cur, 7);
          break;
        case "Home":
          next = new Date(cur.getFullYear(), cur.getMonth(), 1);
          break;
        case "End":
          next = new Date(cur.getFullYear(), cur.getMonth() + 1, 0);
          break;
        case "PageUp":
          next = new Date(cur.getFullYear(), cur.getMonth() - 1, 1);
          break;
        case "PageDown":
          next = new Date(cur.getFullYear(), cur.getMonth() + 1, 1);
          break;
        default:
          return;
      }
      /* Off the end of the year is a dead end, not a year step: a cursor that
         silently changed the whole visible range under a keypress meant to move
         one day would lose the user their place. */
      const key = toDateOnlyString(next);
      if (!nodes.has(key)) {
        e.preventDefault();
        return;
      }
      e.preventDefault();
      focusDay(key);
    },
    [focusDay, nodes],
  );

  /* ── entrance ──────────────────────────────────────────────────────
     The shared view-morph FLIP animates `[data-cal-event]`, and a year view has
     none — so the tiles bring their own. Keyed on the year so stepping ‹ ›
     replays it, which is the whole feedback that the range moved. */
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || reducedMotion()) return;
    const tiles = root.querySelectorAll<HTMLElement>("[data-year-month]");
    tiles.forEach((tile, i) =>
      tile.animate(
        [
          { opacity: 0, transform: "translateY(4px)" },
          { opacity: 1, transform: "none" },
        ],
        {
          duration: 220,
          delay: i * TILE_STAGGER_MS,
          easing: SNAP_EASE,
          fill: "backwards",
        },
      ),
    );
  }, [year]);

  if (year === undefined) return null;

  return (
    <div
      ref={rootRef}
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto"
      onKeyDown={onKeyDown}
    >
      <div
        className="grid gap-4 p-4"
        style={{ gridTemplateColumns: "repeat(auto-fill, minmax(11rem, 1fr))" }}
      >
        {months.map((m) => {
          const label = m.first.toLocaleDateString(g.locale, {
            month: "long",
            year: "numeric",
          });
          return (
            <section
              key={m.index}
              data-year-month={m.index}
              aria-label={label}
              className="flex min-w-0 flex-col gap-1"
            >
              <button
                type="button"
                onClick={() => onOpenMonth(m.first)}
                suppressHydrationWarning
                aria-label={`Open ${label}`}
                className={cn(
                  "cursor-pointer self-start rounded-[5px] px-1 py-0.5 text-left text-xs font-medium outline-none",
                  "transition-[background-color,color] duration-150",
                  "hover:bg-accent hover:text-foreground",
                  "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
                  m.index === todayMonth
                    ? "text-foreground"
                    : "text-muted-foreground",
                )}
              >
                {m.first.toLocaleDateString(g.locale, { month: "long" })}
              </button>

              <div role="grid" aria-label={label} className="min-w-0">
                <div role="row" className="grid grid-cols-7">
                  {weekdayNames.map((n, i) => (
                    <div
                      key={i}
                      role="columnheader"
                      aria-label={n.long}
                      suppressHydrationWarning
                      className="pb-0.5 text-center text-[9px] font-medium uppercase text-muted-foreground/70"
                    >
                      <span aria-hidden>{n.short}</span>
                    </div>
                  ))}
                </div>

                {m.weeks.map((week, w) => (
                  <div key={w} role="row" className="grid grid-cols-7">
                    {week.map((date, c) =>
                      date === null ? (
                        // an empty slot, not a day: nothing to name, nothing
                        // to focus, and nothing for the ramp to paint
                        <div key={c} role="gridcell" aria-hidden />
                      ) : (
                        <YearDay
                          key={c}
                          date={date}
                          load={loadOn(density, date)}
                          isToday={toDateOnlyString(date) === todayKey}
                          tabbable={toDateOnlyString(date) === roving}
                          locale={g.locale}
                          registerNode={registerNode}
                          onOpenDay={onOpenDay}
                          onFocusDay={setLead}
                        />
                      ),
                    )}
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>

      <DensityLegend />
    </div>
  );
}

interface YearDayProps {
  date: Date;
  load: DayLoad;
  isToday: boolean;
  tabbable: boolean;
  locale?: string;
  registerNode: (key: string, node: HTMLButtonElement | null) => void;
  onOpenDay: (date: Date) => void;
  onFocusDay: (key: string) => void;
}

function YearDay({
  date,
  load,
  isToday,
  tabbable,
  locale,
  registerNode,
  onOpenDay,
  onFocusDay,
}: YearDayProps) {
  const key = toDateOnlyString(date);
  const full = date.toLocaleDateString(locale, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  return (
    <div role="gridcell" className="min-w-0 p-px">
      <button
        type="button"
        data-year-day={key}
        ref={(node) => registerNode(key, node)}
        tabIndex={tabbable ? 0 : -1}
        aria-current={isToday ? "date" : undefined}
        suppressHydrationWarning
        // "Thursday, August 6, 2026, 3 events" — the count is the second
        // channel the wash is a summary of, never the only one
        aria-label={`${full}, ${describeLoad(load)}`}
        onFocus={() => onFocusDay(key)}
        onClick={() => onOpenDay(date)}
        className={cn(
          "flex aspect-square w-full cursor-pointer items-center justify-center rounded-[4px] text-[10px] tabular-nums outline-none",
          "transition-[background-color,color,box-shadow] duration-150",
          "hover:ring-1 hover:ring-border",
          "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
          isToday
            ? "bg-primary font-medium text-primary-foreground hover:ring-0"
            : "text-foreground/80",
        )}
        style={
          isToday ? undefined : { backgroundColor: densityFill(load.bucket) }
        }
      >
        {date.getDate()}
      </button>
    </div>
  );
}

/**
 * Less → More.
 *
 * `aria-hidden` on purpose: the legend decodes a *colour*, and a screen-reader
 * user is being read the real count off every cell. Repeating the scale for
 * them would explain a channel they are not using.
 */
function DensityLegend() {
  return (
    <div
      aria-hidden
      className="flex items-center justify-end gap-1.5 px-4 pb-3 text-[10px] text-muted-foreground"
    >
      <span>Less</span>
      {Array.from({ length: DENSITY_LEVELS + 1 }, (_, i) => (
        <span
          key={i}
          className="size-2.5 rounded-[3px] ring-1 ring-border/60"
          style={{
            backgroundColor: densityFill(i as 0 | 1 | 2 | 3 | 4),
          }}
        />
      ))}
      <span>More</span>
    </div>
  );
}
