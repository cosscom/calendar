"use client";

/**
 * Appointment book — the chart a front desk runs its day from, on kloq's resource timeline.
 *
 * A row for each thing that gets booked and a bar for each appointment. Drag a bar to move it,
 * drag it across rows to hand it to another row, drag an edge to change how long it runs. "Find a
 * slot" asks what the person at the desk asks (which service, when) and answers in the rows:
 * every row that can take it shows an opening, and one click books it.
 *
 * The book here is a twelve-chair salon. A clinic's rooms, a garage's bays or a studio's artists
 * are the same chart with different rows, services and rules: all of that is in `salon.ts`.
 *
 * Four files:
 *   appointment-book.tsx  this one: the frame around the chart, the finder, the action bar
 *   chart.tsx             the four timeline slots that draw the book
 *   use-book.tsx          the day as React state, and the props that hand it to <Kloq>
 *   salon.ts              the sample business: rows, services, a day of appointments, the rules
 *
 * The bare core is enough: `timelineView` for the chart and `cossParts` for the two controls the
 * core draws. No event panel is mounted; the bar under the chart is this block's own.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Kloq, formatInstant, useIsClient } from "@kloq/kloq/core";
import { cossParts } from "@kloq/kloq/parts";
import { timelineView } from "@kloq/kloq/timeline";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  CHART_CLASSES,
  CHART_HEIGHT,
  LANES,
  BOOK_COMPONENTS,
  SCROLLBAR,
  TONE,
  useFitSlot,
} from "./chart";
import {
  MIN,
  SERVICES,
  SLOT_MIN,
  STATUS_LABEL,
  chairOf,
  clock,
  findSlots,
  nextOpening,
  serviceOf,
  shownOf,
  tally,
  type Chair,
  type Search,
  type Service,
  type Shown,
} from "./salon";
import {
  BookProvider,
  SearchContext,
  useBook,
  useBookState,
  type ActiveSearch,
} from "./use-book";

// module level: a new array each render would remount every plugin
const PLUGINS = [cossParts, timelineView];
const QUARTER = SLOT_MIN * MIN;
const DEFAULT_SERVICE = SERVICES.findIndex((s) => s.id === "blow-dry");
const STATUSES: Shown[] = ["booked", "in-chair", "late", "done"];

/* ── the finder: which service, and when ───────────────────────────────── */

function Stepper({
  label,
  previous,
  next,
  onStep,
  canPrevious,
  canNext,
  children,
  className,
}: {
  label: string;
  previous: string;
  next: string;
  onStep: (by: 1 | -1) => void;
  canPrevious: boolean;
  canNext: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex items-center gap-1">
      <Button
        variant="outline"
        size="icon-sm"
        aria-label={previous}
        disabled={!canPrevious}
        onClick={() => onStep(-1)}
      >
        <ChevronLeft className="rtl:rotate-180" />
      </Button>
      <output
        className={cn(
          "px-1 text-center text-sm text-foreground tabular-nums",
          className,
        )}
      >
        {children}
      </output>
      <Button
        variant="outline"
        size="icon-sm"
        aria-label={next}
        disabled={!canNext}
        onClick={() => onStep(1)}
      >
        <ChevronRight className="rtl:rotate-180" />
      </Button>
    </div>
  );
}

function Finder({
  service,
  ahead,
  lastAhead,
  search,
  onService,
  onAhead,
  onShowNext,
}: {
  service: number;
  ahead: number;
  lastAhead: number;
  search: Search;
  onService: (index: number) => void;
  onAhead: (ahead: number) => void;
  onShowNext: (ahead: number) => void;
}) {
  const s = SERVICES[service];
  const open = [...search.fits.values()].filter((f) => f.fit === "open").length;
  const next = open ? null : nextOpening(search);
  return (
    <>
      <Stepper
        label="Service"
        previous="Previous service"
        next="Next service"
        canPrevious={service > 0}
        canNext={service < SERVICES.length - 1}
        onStep={(by) => onService(service + by)}
        // as wide as the longest service, so stepping through them moves nothing
        className="min-w-48"
      >
        <span className="font-medium">{s.name}</span>{" "}
        <span className="text-muted-foreground">{s.minutes} min</span>
      </Stepper>
      <Stepper
        label="Time"
        previous="Fifteen minutes earlier"
        next="Fifteen minutes later"
        canPrevious={ahead > 0}
        canNext={ahead < lastAhead}
        onStep={(by) => onAhead(ahead + by)}
        className="min-w-18 font-medium"
      >
        {ahead === 0 ? "Now" : clock(search.from)}
      </Stepper>
      <p
        role="status"
        className="flex min-w-56 flex-1 flex-wrap items-center gap-x-3 gap-y-1 text-sm"
      >
        {open ? (
          <span className="text-foreground">
            <span className="font-medium tabular-nums">
              {open} {open === 1 ? "chair" : "chairs"} free
            </span>{" "}
            <span className="text-muted-foreground tabular-nums">
              until {clock(search.to)}
            </span>
          </span>
        ) : (
          <>
            <span className="text-foreground tabular-nums">
              No chair for a {s.name.toLowerCase()}{" "}
              {ahead === 0 ? "right now" : `at ${clock(search.from)}`}.
            </span>
            {next ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  onShowNext(
                    ahead + Math.round((next.at - search.from) / QUARTER),
                  )
                }
              >
                Show {clock(next.at)}, {next.chair.name.toLowerCase()}
              </Button>
            ) : (
              <span className="text-muted-foreground">
                Nothing that long opens before close.
              </span>
            )}
          </>
        )}
      </p>
    </>
  );
}

/* ── under the chart: what is selected, and the one thing to do with it ── */

function Legend() {
  return (
    <ul className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
      {STATUSES.map((status) => (
        <li key={status} className="flex items-center gap-1.5">
          <span
            aria-hidden
            className={cn(
              "pointer-events-none h-3 w-5 rounded-xs",
              TONE[status],
            )}
          />
          {STATUS_LABEL[status]}
        </li>
      ))}
    </ul>
  );
}

function ActionBar() {
  const book = useBook();
  const a = book.selected;
  const chair = a ? chairOf(a.resourceId) : undefined;
  const shown = a ? shownOf(a, book.now) : null;
  // the second line shows a refusal, or the appointment's note; the bar keeps its height either way
  const second = book.notice ?? a?.note ?? "";

  return (
    <div className="flex min-h-15 shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-t px-4 py-2.5 text-sm">
      <div className="flex min-h-9 min-w-48 flex-1 flex-col justify-center">
        {a && shown ? (
          <span className="truncate font-medium text-foreground">
            {a.title}
            <span className="font-normal text-muted-foreground tabular-nums">
              {" · "}
              {serviceOf(a.service)?.name ?? "Appointment"} · {chair?.name}
              {chair?.stylist ? ` with ${chair.stylist}` : ""} ·{" "}
              {clock(a.start)}–{clock(a.end)} ·{" "}
              {STATUS_LABEL[shown].toLowerCase()}
            </span>
          </span>
        ) : (
          <span className="text-pretty text-muted-foreground">
            Select an appointment to check it in. Drag one to move it, or across
            rows to change its chair.
          </span>
        )}
        {second ? (
          <span
            aria-hidden
            className={cn(
              "truncate text-xs",
              book.notice ? "text-foreground" : "text-muted-foreground",
            )}
          >
            {second}
          </span>
        ) : null}
        <span role="status" data-slot="book-notice" className="sr-only">
          {book.notice ?? ""}
        </span>
      </div>
      {a ? (
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => book.remove(a.id)}>
            Cancel appointment
          </Button>
          {a.status === "booked" ? (
            <Button
              size="sm"
              className="min-w-22"
              onClick={() => book.patch(a.id, { status: "in-chair" })}
            >
              Check in
            </Button>
          ) : a.status === "in-chair" ? (
            <Button
              size="sm"
              className="min-w-22"
              onClick={() => book.patch(a.id, { status: "done" })}
            >
              Finish
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              className="min-w-22"
              onClick={() => book.patch(a.id, { status: "in-chair" })}
            >
              Reopen
            </Button>
          )}
        </div>
      ) : (
        <Legend />
      )}
    </div>
  );
}

function Readout({ className }: { className?: string }) {
  const { appointments, now } = useBook();
  const t = tally(appointments, now);
  return (
    <p className={cn("text-xs text-muted-foreground tabular-nums", className)}>
      <span className="font-medium text-foreground">
        {t.appointments} appointments
      </span>
      {" · "}
      {t.inChair} in chair
      {t.late ? ` · ${t.late} late` : ""}
      {" · "}
      {t.free} {t.free === 1 ? "chair" : "chairs"} free
    </p>
  );
}

/* ── the block ─────────────────────────────────────────────────────────── */

export function AppointmentBook({ className }: { className?: string }) {
  const book = useBookState();
  // the sample day is written around the visitor's clock, so nothing of it renders on the server
  const isClient = useIsClient();
  const [finding, setFinding] = useState(false);
  const [service, setService] = useState(DEFAULT_SERVICE);
  // quarter hours after the coming one; 0 is "now"
  const [ahead, setAhead] = useState(0);

  // five hours across the box when there is room; 22px a quarter hour and a sideways scroll when there is not
  const [fit, pxPerSlot, scrolls] = useFitSlot(22, 56);
  const window = useMemo(
    () => ({
      start: book.start,
      end: book.end,
      slotMinutes: SLOT_MIN,
      pxPerSlot,
    }),
    [book.start, book.end, pxPerSlot],
  );

  const { appointments, now, add, say } = book;
  const close = book.end.getTime();
  const nowSlot = Math.ceil(now / QUARTER) * QUARTER;
  const from = nowSlot + ahead * QUARTER;
  const lastAhead = Math.max(0, Math.floor((close - nowSlot) / QUARTER) - 1);

  const bar = useRef<HTMLDivElement>(null);
  const search = useMemo<ActiveSearch>(() => {
    const found = findSlots(appointments, SERVICES[service], from, close);
    const take = (chair: Chair) => {
      const picked: Service = found.service;
      const id = add({
        title: "Walk-in",
        resourceId: chair.id,
        start: formatInstant(new Date(found.from)),
        end: formatInstant(new Date(found.to)),
        service: picked.id,
        status: ahead === 0 ? "in-chair" : "booked",
      });
      say(
        `Booked a ${picked.name.toLowerCase()} at ${chair.name.toLowerCase()} with ${chair.stylist}, until ${clock(found.to)}.`,
      );
      // a slot taken is the search answered: back to the sheet, with focus on the new appointment
      setFinding(false);
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLElement>(`[data-appointment="${id}"]`)
          ?.focus(),
      );
    };
    return { ...found, take, close: () => setFinding(false) };
  }, [appointments, service, from, close, ahead, add, say]);

  // "Show 10:15": the button that was pressed is gone once the time moves, so the keyboard goes
  // to the opening it asked for
  const showNext = useCallback(
    (next: number) => {
      setAhead(next);
      requestAnimationFrame(() =>
        fit.current?.querySelector<HTMLElement>("[data-opening]")?.focus(),
      );
    },
    [fit],
  );

  // opening the finder puts the keyboard on the service; leaving it hands focus back to the button
  const wasFinding = useRef(false);
  useEffect(() => {
    if (finding === wasFinding.current) return;
    wasFinding.current = finding;
    const target = finding
      ? 'button[aria-label="Next service"]'
      : "[data-find]";
    bar.current?.querySelector<HTMLElement>(target)?.focus();
  }, [finding]);

  const open = useCallback(() => {
    setAhead(0);
    setFinding(true);
  }, []);

  return (
    <BookProvider value={book}>
      <SearchContext.Provider value={finding ? search : null}>
        {/* data-kloq-root: the strips above and below the chart use the calendar's tokens too */}
        <div
          data-kloq-root
          className={cn(
            "flex flex-col bg-background text-foreground",
            className,
          )}
        >
          <div
            ref={bar}
            className="flex min-h-13 flex-wrap items-center gap-x-6 gap-y-2 border-b px-4 py-2.5"
          >
            {finding ? (
              <div
                role="group"
                aria-label="Find a slot"
                className="flex flex-1 flex-wrap items-center gap-x-6 gap-y-2"
                onKeyDown={(e) => {
                  if (e.key !== "Escape") return;
                  e.stopPropagation();
                  setFinding(false);
                }}
              >
                <Finder
                  service={service}
                  ahead={ahead}
                  lastAhead={lastAhead}
                  search={search}
                  onService={setService}
                  onAhead={setAhead}
                  onShowNext={showNext}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setFinding(false)}
                >
                  Done
                </Button>
              </div>
            ) : (
              <>
                <Button size="sm" data-find onClick={open}>
                  Find a slot
                </Button>
                {isClient ? <Readout className="ml-auto" /> : null}
              </>
            )}
          </div>
          <div
            ref={fit}
            className={CHART_CLASSES}
            style={{ height: CHART_HEIGHT + (scrolls ? SCROLLBAR : 0) }}
          >
            {isClient ? (
              <Kloq
                view="timeline"
                plugins={PLUGINS}
                components={BOOK_COMPONENTS}
                lanes={LANES}
                timelineWindow={window}
                density="compact"
                workingHours={false}
                persistence={false}
                designMode={false}
                storage={false}
                {...book.kloq}
              />
            ) : null}
          </div>
          <ActionBar />
        </div>
      </SearchContext.Provider>
    </BookProvider>
  );
}

export default AppointmentBook;
