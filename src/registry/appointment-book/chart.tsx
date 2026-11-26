"use client";

/**
 * Appointment book: the four timeline slots that draw it.
 *
 *   TimelineBlock   an appointment: client, service, and its status as the fill
 *   ResourceGutter  the ledger column: section, chair number, who works it
 *   TimelineHeader  the hours, with how many chairs are busy printed over each half hour
 *   TimelineRow     the stock row, plus the opening a slot search lays into it
 *
 * Each is an ordinary component handed to `<Kloq components>`. The bar keeps the contract the drag
 * engine needs (see `useBar`); everything else about it is yours to redraw.
 */

import {
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { AlarmClock } from "lucide-react";
import {
  useKloqSettings,
  type KloqComponents,
  type ResourceGutterProps,
  type TimelineBlockProps,
  type TimelineHeaderProps,
  type TimelineRowProps,
} from "@kloq/kloq/core";
import { TimelineRow } from "@kloq/kloq/timeline";
import { cn } from "@/lib/utils";
import {
  CHAIRS,
  DAY_MIN,
  MIN,
  SLOT_MIN,
  STATUS_LABEL,
  chairLanes,
  chairOf,
  chairsBusy,
  clock,
  serviceOf,
  shownOf,
  startsSection,
  type Appointment,
  type Chair,
  type Shown,
} from "./salon";
import { SearchContext, useBook } from "./use-book";

/* ── geometry ──────────────────────────────────────────────────────────── */

/** 33px rows: a 24px bar with 4px of air above and below, and the row's own rule. */
const ROW = 33;
const BAR_NUDGE = 4;
const HEADER = 65;
const GUTTER = 160;
const SLOTS = DAY_MIN / SLOT_MIN;

export const LANES = chairLanes(ROW);
/** the header and every chair: the whole shop, nothing to scroll */
export const CHART_HEIGHT = HEADER + CHAIRS.length * ROW;
/** added only when the box is too narrow for the day and the chart scrolls sideways */
export const SCROLLBAR = 15;

/**
 * Px per quarter hour that makes the whole day fill the box. Below `min` the bars stop being
 * readable, so the chart keeps `min` and scrolls sideways instead.
 */
export function useFitSlot(min: number, max: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [px, setPx] = useState(min);
  const [scrolls, setScrolls] = useState(false);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const fit = () => {
      const exact = Math.floor((node.clientWidth - GUTTER) / SLOTS);
      setPx(Math.max(min, Math.min(max, exact)));
      setScrolls(exact < min);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(node);
    return () => observer.disconnect();
  }, [min, max]);
  return [ref, px, scrolls] as const;
}

/* ── status, as fill ───────────────────────────────────────────────────── */

// Opaque on purpose: a see-through tint lets the grid lines show inside the bar.
export const TONE: Record<Shown, string> = {
  booked:
    "bg-background text-foreground ring-1 ring-inset ring-foreground/25 hover:bg-muted",
  "in-chair":
    "bg-foreground text-background hover:bg-[color-mix(in_oklab,var(--foreground)_88%,var(--background))]",
  late: "bg-[color-mix(in_oklab,var(--warning)_14%,var(--background))] text-foreground ring-1 ring-inset ring-warning hover:bg-[color-mix(in_oklab,var(--warning)_22%,var(--background))]",
  done: "bg-[color-mix(in_oklab,var(--foreground)_7%,var(--background))] text-muted-foreground hover:bg-[color-mix(in_oklab,var(--foreground)_11%,var(--background))]",
};

/* ── the bar ───────────────────────────────────────────────────────────── */

const BAR =
  "group absolute z-10 flex cursor-grab touch-none items-center gap-1.5 rounded-sm px-1.5 select-none transition-[background-color,box-shadow] duration-150 focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring data-cramped:px-0.5 pointer-coarse:before:absolute pointer-coarse:before:inset-x-0 pointer-coarse:before:-inset-y-1";

/**
 * What the drag engine reads off a bar: `data-cal-event`, the registered node, the forwarded
 * pointerdown, and keyboard activation. The appointment is read from the book, not the
 * placement, so a status change repaints the bar even though it has not moved.
 */
function useBar(props: TimelineBlockProps) {
  const {
    event,
    window,
    left,
    width,
    top,
    height,
    selected,
    registerNode,
    onPointerDown,
    onActivate,
  } = props;
  const g = useKloqSettings();
  const book = useBook();
  const a = book.byId.get(event.source.id) ?? (event.source as Appointment);
  const chair = chairOf(a.resourceId);
  const service = serviceOf(a.service);
  const shown = shownOf(a, book.now);

  const from = new Date(window.start.getTime() + event.startMin * MIN);
  const fromOfDay = from.getHours() * 60 + from.getMinutes();
  const time = g.formatRange(
    fromOfDay,
    fromOfDay + (event.endMin - event.startMin),
  );

  const id = event.id;
  const ref = useCallback(
    (node: HTMLElement | null) => registerNode(id, node),
    [registerNode, id],
  );
  const { setHot } = book;
  const what = service?.name ?? "Appointment";

  return {
    a,
    service,
    shown,
    time,
    root: {
      ref,
      "data-cal-event": id,
      "data-appointment": a.id,
      "data-status": shown,
      "data-selected": selected || undefined,
      "data-cramped": width < 40 || undefined,
      role: "button",
      tabIndex: props.tabIndex ?? -1,
      "aria-pressed": selected,
      "aria-label": `${a.title}, ${what}, ${chair?.name ?? "no chair"}${chair?.stylist ? ` with ${chair.stylist}` : ""}, ${time}, ${STATUS_LABEL[shown].toLowerCase()}`,
      title: `${a.title} · ${what} · ${time}${a.note ? ` · ${a.note}` : ""}`,
      onPointerDown: (e: React.PointerEvent<HTMLElement>) =>
        onPointerDown?.(e, event),
      onPointerEnter: (e: React.PointerEvent<HTMLElement>) => {
        if (e.pointerType === "mouse") setHot(a.resourceId);
      },
      onPointerLeave: () => setHot(null),
      onClick: (e: React.MouseEvent<HTMLElement>) => {
        if (e.detail === 0) onActivate?.(event);
      },
      onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onActivate?.(event);
        }
      },
      style: { left, width, top: top + BAR_NUDGE, height } as CSSProperties,
    },
  };
}

function AppointmentBar(props: TimelineBlockProps) {
  const bar = useBar(props);
  // during a slot search, a chair that cannot do the service steps back
  const aside =
    useContext(SearchContext)?.fits.get(bar.a.resourceId)?.fit === "other";
  return (
    <div
      {...bar.root}
      className={cn(
        BAR,
        TONE[bar.shown],
        props.selected &&
          "z-20 shadow-lg outline-2 outline-offset-1 outline-ring",
        aside && "not-data-selected:opacity-40",
      )}
    >
      {/* one line tall and wrapping: what does not fit beside the name drops out whole, the time first */}
      <span className="flex h-lh min-w-0 flex-1 flex-wrap items-baseline gap-x-1.5 overflow-hidden text-2xs leading-tight">
        <span className="flex max-w-full items-center gap-1 font-medium">
          {bar.shown === "late" ? (
            <AlarmClock
              aria-hidden
              className="size-3 shrink-0 text-warning-foreground"
            />
          ) : null}
          <span className="truncate">{bar.a.title}</span>
        </span>
        {bar.service ? (
          <span className="whitespace-nowrap opacity-72">
            {bar.service.name}
          </span>
        ) : null}
        <span
          data-slot="event-time"
          className="whitespace-nowrap tabular-nums opacity-72"
        >
          {bar.time}
        </span>
      </span>
      {/* the two resize zones the engine looks for; wider under a finger */}
      <span
        aria-hidden
        data-resize-edge="start"
        className="absolute inset-y-0 -left-1 w-2 cursor-ew-resize pointer-coarse:-left-3 pointer-coarse:w-6"
      />
      <span
        aria-hidden
        data-resize-edge="end"
        className="absolute inset-y-0 -right-1 w-2 cursor-ew-resize pointer-coarse:-right-3 pointer-coarse:w-6"
      />
    </div>
  );
}

/* ── the ledger column ─────────────────────────────────────────────────── */

const COLUMN_LABEL =
  "text-3xs font-medium tracking-wider text-muted-foreground uppercase";
/** the rule across the sheet where a section begins: a shadow, so no row grows by a pixel */
const SECTION_RULE =
  "shadow-[inset_0_1px_0_0_color-mix(in_oklab,var(--foreground)_32%,transparent)]";

function ChairGutter({ lane, height, width, narrow }: ResourceGutterProps) {
  const chair = lane.data as Chair;
  const { hot, selected, setHot } = useBook();
  const search = useContext(SearchContext);
  const fit = search?.fits.get(chair.id);
  const aside = fit?.fit === "other" || !chair.stylist;
  const first = startsSection(chair) && chair.n > 1;
  const lit = hot === chair.id || selected?.resourceId === chair.id;
  const answer =
    !search || !fit
      ? ""
      : fit.fit === "open"
        ? ` · free at ${clock(search.from)}`
        : fit.fit === "busy"
          ? fit.freeFrom
            ? ` · free from ${clock(fit.freeFrom)}`
            : " · booked out"
          : "";
  return (
    <div
      data-slot="resource-gutter"
      data-section-start={first ? "" : undefined}
      className={cn(
        "sticky left-0 z-50 flex shrink-0 items-center gap-2 border-r border-b border-border bg-background px-3 text-xs transition-colors duration-150",
        first && SECTION_RULE,
        lit && "bg-muted",
      )}
      style={{ width, height }}
      title={`${lane.label} · ${lane.sublabel}${answer}`}
      onPointerEnter={(e) => e.pointerType === "mouse" && setHot(chair.id)}
      onPointerLeave={() => setHot(null)}
    >
      {narrow ? null : (
        <span className={cn("w-12 shrink-0", COLUMN_LABEL)}>
          {startsSection(chair) ? chair.section : ""}
        </span>
      )}
      <span
        className={cn(
          "w-4 shrink-0 font-medium tabular-nums",
          aside ? "text-muted-foreground/64" : "text-foreground",
        )}
      >
        {chair.n}
      </span>
      <span
        className={cn(
          "min-w-0 flex-1 truncate",
          aside ? "text-muted-foreground/64" : "text-muted-foreground",
        )}
      >
        {chair.stylist ?? "Nobody"}
      </span>
    </div>
  );
}

/* ── the hours, and how full the shop is ───────────────────────────────── */

function BookHeader({ window, gutterWidth }: TimelineHeaderProps) {
  const g = useKloqSettings();
  const { appointments } = useBook();
  const perMin = window.pxPerSlot / window.slotMinutes;
  const start = window.start.getTime();
  const total = (window.end.getTime() - start) / MIN;
  const narrow = gutterWidth < GUTTER;

  const busy = useMemo(
    () => chairsBusy(appointments, start, total),
    [appointments, start, total],
  );
  const staffed = CHAIRS.filter((c) => c.stylist).length;

  const hours = Array.from({ length: Math.ceil(total / 60) }, (_, i) => {
    const at = new Date(start + i * 60 * MIN);
    return {
      min: i * 60,
      label: g.formatMinutes(at.getHours() * 60 + at.getMinutes()),
    };
  });

  return (
    <div className="flex border-b border-border" data-slot="timeline-header">
      <div
        className="sticky left-0 z-10 flex shrink-0 flex-col border-r border-border bg-background"
        style={{ width: gutterWidth }}
      >
        <div
          className={cn(
            "flex h-9 items-end justify-end border-b border-border px-3 pb-1",
            COLUMN_LABEL,
          )}
        >
          Chairs busy
        </div>
        <div className={cn("flex h-7 items-center gap-2 px-3", COLUMN_LABEL)}>
          {narrow ? null : <span className="w-12 shrink-0">Section</span>}
          <span className="shrink-0">Chair</span>
        </div>
      </div>
      <div className="shrink-0" style={{ width: total * perMin }}>
        <div
          role="img"
          aria-label={`Chairs busy in each half hour, out of ${staffed}. Busiest: ${Math.max(0, ...busy)}.`}
          className="relative h-9 border-b border-border"
        >
          {busy.map((chairs, i) =>
            chairs ? (
              <div
                key={i}
                className="absolute inset-y-0 flex flex-col items-center justify-end gap-0.5 px-0.5"
                style={{ left: i * 30 * perMin, width: 30 * perMin }}
              >
                <span className="text-3xs leading-none text-muted-foreground tabular-nums">
                  {chairs}
                </span>
                <span
                  className={cn(
                    "w-full rounded-t-xs",
                    chairs >= staffed ? "bg-foreground/45" : "bg-foreground/20",
                  )}
                  style={{
                    height: Math.max(2, Math.round((chairs / staffed) * 18)),
                  }}
                />
              </div>
            ) : null,
          )}
        </div>
        <div aria-hidden className="relative h-7 overflow-hidden">
          {hours.map((h) => (
            <div
              key={h.min}
              className="absolute inset-y-0 border-l border-border"
              style={{ left: h.min * perMin }}
            >
              <span className="pl-1.5 text-2xs leading-7 whitespace-nowrap text-muted-foreground tabular-nums">
                {h.label}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ── the row, and the opening a search lays into it ────────────────────── */

function ChairRow(props: TimelineRowProps) {
  const { lane, axis, window } = props;
  const search = useContext(SearchContext);
  const chair = lane.data as Chair;
  const open = search?.fits.get(chair.id)?.fit === "open";
  const best = search?.best === chair.id;

  return (
    <div className="relative shrink-0">
      <TimelineRow {...props} />
      {search && open ? (
        <button
          type="button"
          data-opening={chair.id}
          aria-label={`${best ? "Best fit. " : ""}Book ${search.service.name} at ${chair.name} with ${chair.stylist}, ${clock(search.from)} to ${clock(search.to)}`}
          className={cn(
            // the same box as a bar: 4px down, 24px tall
            "absolute top-1 z-10 flex h-6 cursor-pointer touch-manipulation items-center rounded-sm border border-dashed border-success px-1.5 text-2xs text-success-foreground transition-[background-color,scale] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.98] pointer-coarse:before:absolute pointer-coarse:before:inset-x-0 pointer-coarse:before:-inset-y-1",
            best
              ? "border-solid bg-[color-mix(in_oklab,var(--success)_18%,var(--background))] hover:bg-[color-mix(in_oklab,var(--success)_26%,var(--background))]"
              : "bg-[color-mix(in_oklab,var(--success)_7%,var(--background))] hover:bg-[color-mix(in_oklab,var(--success)_15%,var(--background))]",
          )}
          style={{
            left: axis.toPx((search.from - window.start.getTime()) / MIN),
            width: axis.durationToPx((search.to - search.from) / MIN),
          }}
          // a press here books; it must not start the canvas's drag-to-create underneath
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onClick={() => search.take(chair)}
          // the finder's own Escape, for when the keyboard is on an opening instead of in the bar above
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            e.stopPropagation();
            search.close();
          }}
        >
          <span className="flex h-lh min-w-0 flex-1 flex-wrap items-baseline gap-x-1.5 overflow-hidden leading-tight">
            <span className="max-w-full truncate font-medium">
              {best ? "Best fit" : "Book"}
            </span>
            <span className="whitespace-nowrap tabular-nums opacity-80">
              until {clock(search.to)}
            </span>
          </span>
        </button>
      ) : null}
    </div>
  );
}

/** The slot set for `<Kloq components>`. Module level: the object's identity is what kloq compares. */
export const BOOK_COMPONENTS: Partial<KloqComponents> = {
  TimelineBlock: AppointmentBar,
  ResourceGutter: ChairGutter,
  TimelineHeader: BookHeader,
  TimelineRow: ChairRow,
};

/**
 * Classes for the box the chart sits in. They reach what the slots cannot: the rule across a row
 * where a section begins, the drag-to-create draft (moved down with the bars), the now line (sent
 * behind the bars, where it no longer cuts through a name), and the scroller.
 *
 * The scroller: kloq brings the bars in from 6px below on first paint. In a box that hugs its
 * rows exactly, that is enough to overflow it, and scrollbars would flash in and out with the
 * entrance. The box is the height of its rows, so there is never anything to scroll to vertically.
 */
export const CHART_CLASSES = cn(
  "[&_[data-slot=timeline-lane]:has([data-section-start])]:shadow-[inset_0_1px_0_0_color-mix(in_oklab,var(--foreground)_32%,transparent)]",
  "[&_[data-cal-draft]]:translate-y-1",
  "[&_[data-slot=timeline-now]]:z-5",
  "[&_[data-slot=timeline-scroll]]:overflow-y-hidden",
);
/** ...and nothing sideways either, while the whole day fits the box. */
export const CHART_FITS = "[&_[data-slot=timeline-scroll]]:overflow-x-hidden";
