"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  DesignModeHint,
  DesignModeOverlay,
  DesignModeProvider,
} from "../design-mode";
import {
  controlledStore,
  InternalStore,
  localStorageAdapter,
  newEventId,
  SEED_EVENTS,
  useStoreEvents,
  type OnCommit,
  type PersistenceAdapter,
} from "../lib/calendar-store";
import { watchSystemScheme } from "../lib/themes";
import { StoreProvider } from "./store-context";
import {
  dateOnlyAfter,
  dateOnlyAt,
  instantAt,
  instantPlus,
  parseInstant,
  isTimeGridView,
  resolveView,
  snapMinutes,
  startOfLocalDay,
  wallMinutesBetween,
  type CalEvent,
  type CalEventPatch,
  type KloqView,
} from "../lib/calendar-types";
import { createSettings, type KloqConfig } from "../lib/calendar-config";
import { SettingsProvider, useKloqSettings } from "./settings-context";
import {
  ChromeProvider,
  KloqNav,
  KloqReset,
  KloqToolbar,
  type KloqChrome,
} from "./chrome";
import {
  rangeOfView,
  stepAnchor,
  todayAnchor,
  type StepDirection,
} from "../lib/navigation";
import { projectEvents, type Projection } from "../lib/projection";
import { masterIdOf, nodeFor } from "../lib/recurrence";
import { SelectionProvider, useSelectionController } from "./use-selection";
import {
  defaultCalendarId,
  filterVisibleEvents,
  getCalendarSources,
  resolveEventColor,
  useCalendarSources,
} from "../lib/calendar-sources";
import { useIsClient } from "../lib/use-is-client";
import { AgendaView } from "./agenda-view";
import { MonthView } from "./month-view";
import { AllDayLane } from "./all-day-lane";
import { KloqCommandMenu, DEFAULT_QUICK_ADD_MIN } from "./kloq-command";
import { ShortcutsOverlay } from "./shortcuts-overlay";
import { useCalendarKeys } from "./use-calendar-keys";
import { useHistory } from "./use-history";
import { KEYBOARD_SPRING, KEYBOARD_SPRING_MS } from "./use-drag-engine";
import {
  DEFAULT_COMPONENTS,
  SlotsProvider,
  useSlots,
  type KloqComponents,
} from "./slots";
import { JumpToNow } from "./jump-to-now";
import { GutterDateProvider, gutterDateFor } from "./time-gutter";
import { GUTTER_WIDTH, multiZoneGutterWidth } from "./multi-tz-gutter";
import type { WorkingHours } from "./time-shade";
import { springLinear, useDragEngine } from "./use-drag-engine";
import { WeekGrid } from "./week-grid";
import { cn } from "../lib/utils";
import type React from "react";

export interface KloqProps extends KloqConfig {
  /**
   * The calendar's own chrome, composed by you.
   *
   * `<Kloq>` renders NO app bar of its own and fills its container; anything
   * you pass here renders above the surface, inside the component's root, and
   * can read the live view state through `useKloq()` — which is how
   * `<Kloq.Toolbar>` / `<Kloq.Nav>` / `<Kloq.Reset>` work. See `chrome.tsx`
   * for why they're children rather than siblings.
   */
  children?: ReactNode;
  /** Merged onto the root element's classes. The root is `h-full`. */
  className?: string;
  /**
   * The current view — `"day"`, `"week"`, `"month"`, `"agenda"`, or an n-day
   * span (2–14).
   *
   * CONTROLLED when provided: the prop is authoritative, the in-app switcher
   * and ⌘K only *request* a change through `onViewChange`, and nothing moves
   * until you pass a new value. Omit it and the component owns the view,
   * starting from `defaultView` — `onViewChange` still fires either way.
   */
  view?: KloqView;
  /** Uncontrolled starting view; default `"week"`. Ignored when `view` is set. */
  defaultView?: KloqView;
  /** Fired whenever something asks to change the view, controlled or not. */
  onViewChange?: (view: KloqView) => void;
  /**
   * Slot overrides — swap any visual piece while the engine keeps the
   * physics. See slots.ts for each contract.
   */
  components?: Partial<KloqComponents>;
  /** 0 = Sunday … 6 = Saturday; default Monday */
  weekStartsOn?: number;
  /**
   * Anchor date for the view. CONTROLLED when provided, exactly like `view`:
   * prev/next, Today, ⌘K jump-to-day and the arrow keys all report through
   * `onDateChange` and change nothing on their own.
   */
  date?: Date;
  /** Uncontrolled starting anchor; defaults to today. Ignored when `date` is set. */
  defaultDate?: Date;
  /** Fired whenever something asks to move the anchor date. */
  onDateChange?: (date: Date) => void;
  /**
   * The visible range changed — `[start, end)`, `end` being midnight after
   * the last visible day. Fires once on mount and then on every view or date
   * change, so a host with a real backend knows exactly what to fetch.
   */
  onRangeChange?: (start: Date, end: Date) => void;
  /**
   * Controlled events, carrying real instants. Providing this switches the
   * internal store off entirely — pair with `onEventsChange`.
   */
  events?: CalEvent[];
  onEventsChange?: (events: CalEvent[]) => void;
  /** Uncontrolled starting events; default: the sample seeds. */
  defaultEvents?: CalEvent[];
  /**
   * Uncontrolled persistence: `false` = ephemeral, omit = localStorage,
   * or bring your own adapter. `save` fires only on committed changes.
   */
  persistence?: false | PersistenceAdapter;
  /**
   * Optimistic seam — called on every committed change. Reject the
   * returned promise and the change reverts with the cancel spring + a
   * shake on the affected blocks.
   */
  onCommit?: OnCommit;
  /** Figma-style design mode (⌥D). Default on; `{ hint: false }` hides the pill. */
  designMode?: boolean | { hint?: boolean };
  /**
   * Working-hours tint boundaries (default 9–17); `false` disables the
   * tint. The past-dim wash is always on and tracks the now-line.
   */
  workingHours?: WorkingHours | false;
  /**
   * Controlled-mode undo/redo — ⌘Z/⇧⌘Z call these when provided. In
   * uncontrolled mode history is built in and these are ignored.
   */
  onUndo?: () => void;
  onRedo?: () => void;
  /**
   * Let ⌘K / ⌘Z / ⌥D fire even when focus is outside the calendar. Off by
   * default: an embedded component has no business claiming page-wide keys.
   * Everything else (arrows, `c`, `?`, 1–5) is always scoped to the calendar
   * regardless of this flag.
   */
  globalShortcuts?: boolean;
  /**
   * Who "you" are, as an email address. Enables the RSVP control in the event
   * panel (shown only when that address is actually on the invite) and makes
   * conflict detection answer "does this clash for *me*" rather than "do
   * these two overlap".
   */
  currentUserEmail?: string;
}

/* ────────────────────────────────────────────────────────────────────
   View-switch FLIP — capture geometry before the switch, morph after.
   Events shared across views glide to their new column; leavers fade
   out is unnecessary (React removes them), enterers fade in.
   ──────────────────────────────────────────────────────────────────── */

interface Snapshot {
  rects: Map<string, DOMRect>;
  headerRects: DOMRect[];
}

function captureSnapshot(root: HTMLElement | null): Snapshot {
  const rects = new Map<string, DOMRect>();
  root
    ?.querySelectorAll<HTMLElement>("[data-cal-event]")
    .forEach((el) =>
      rects.set(el.dataset.calEvent!, el.getBoundingClientRect()),
    );
  const headerRects: DOMRect[] = [];
  root
    ?.querySelectorAll<HTMLElement>("[data-cal-day-header]")
    .forEach((el) => headerRects.push(el.getBoundingClientRect()));
  return { rects, headerRects };
}

function playViewMorph(root: HTMLElement | null, before: Snapshot) {
  if (!root || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
  root.querySelectorAll<HTMLElement>("[data-cal-event]").forEach((el) => {
    const old = before.rects.get(el.dataset.calEvent!);
    const now = el.getBoundingClientRect();
    if (!old) {
      // entered with this view
      el.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 200,
        easing: "ease-out",
      });
      return;
    }
    const dx = old.left - now.left;
    const dy = old.top - now.top;
    const sw = now.width > 0 ? old.width / now.width : 1;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sw - 1) < 0.01) return;
    // width morphs via scaleX on a wrapper-free block: acceptable for the
    // 200ms glide (text unsquishes as it lands)
    el.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scaleX(${sw})`, transformOrigin: "left top" },
        { transform: "none", transformOrigin: "left top" },
      ],
      { duration: 220, easing: EASE },
    );
  });
}

/**
 * Range step — the surface enters from the side you came from.
 *
 * Deliberately NOT the view morph: a step swaps the whole event set, so
 * gliding individual blocks would draw a correspondence between events that
 * have nothing to do with each other. A short travel + fade says "the range
 * moved" and gets out of the way; 12px is under the threshold where the eye
 * starts tracking content rather than reading the transition.
 */
function playRangeSlide(surface: HTMLElement | null, dir: StepDirection) {
  if (!surface || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  surface.animate(
    [
      { transform: `translateX(${dir * 12}px)`, opacity: 0.4 },
      { transform: "none", opacity: 1 },
    ],
    { duration: 220, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
  );
}

/** Stable empty projection for the pre-hydration render — see `isClient`. */
const EMPTY_PROJECTION: Projection = { all: [], timed: [], allDay: [] };

/** Midday on a day — a stable instant for reading a zone's offset off it. */
function atNoon(day: Date | undefined): Date {
  const d = day ? new Date(day) : new Date();
  d.setHours(12, 0, 0, 0);
  return d;
}

export function CalendarApp({
  weekStartsOn = 1,
  components,
  designMode = true,
  workingHours = { start: 9, end: 17 },
  globalShortcuts = false,
  hourHeight,
  dayStartHour,
  dayEndHour,
  snapMinutes: snapMin,
  snapFineMinutes,
  minEventMinutes,
  locale,
  hour12,
  displayTimeZone,
  timeZones,
  ...storeProps
}: KloqProps = {}) {
  const slots = useMemo(
    () => ({ ...DEFAULT_COMPONENTS, ...components }),
    [components],
  );
  /* The resolved config: built here, once, and read everywhere else —
     including inside the drag engine's rAF loop, which is why the memo is
     keyed on the individual primitives rather than on an object identity a
     host would have to remember to stabilise. */
  /* `timeZones` is the one config prop that is an ARRAY, so it would defeat
     the primitive-keyed memo every time a host inlined it. Keying on its
     content instead keeps `<Kloq timeZones={["Asia/Tokyo"]} />` — the way
     everyone will write it — from rebuilding the settings each render. */
  const zonesKey = timeZones
    ? timeZones
        .map((z) => (typeof z === "string" ? z : `${z.timeZone}|${z.label ?? ""}`))
        .join(",")
    : "";
  const settings = useMemo(
    () =>
      createSettings({
        hourHeight,
        dayStartHour,
        dayEndHour,
        snapMinutes: snapMin,
        snapFineMinutes,
        minEventMinutes,
        locale,
        hour12,
        displayTimeZone,
        timeZones,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      hourHeight,
      dayStartHour,
      dayEndHour,
      snapMin,
      snapFineMinutes,
      minEventMinutes,
      locale,
      hour12,
      displayTimeZone,
      zonesKey,
    ],
  );
  return (
    <SettingsProvider value={settings}>
      <SlotsProvider value={slots}>
        <CalendarAppInner
          weekStartsOn={weekStartsOn}
          designMode={designMode}
          workingHours={workingHours}
          globalShortcuts={globalShortcuts}
          {...storeProps}
        />
      </SlotsProvider>
    </SettingsProvider>
  );
}

/* The composable app bar. Attached to the component so the whole chrome API
   is reachable from the one import a host already has — and exported
   individually from the package root for anyone who prefers named imports. */
CalendarApp.Toolbar = KloqToolbar;
CalendarApp.Nav = KloqNav;
CalendarApp.Reset = KloqReset;

interface InnerProps
  extends Pick<
    KloqProps,
    | "events"
    | "onEventsChange"
    | "defaultEvents"
    | "persistence"
    | "onCommit"
    | "onUndo"
    | "onRedo"
    | "view"
    | "defaultView"
    | "onViewChange"
    | "date"
    | "defaultDate"
    | "onDateChange"
    | "onRangeChange"
    | "children"
    | "className"
  > {
  weekStartsOn: number;
  designMode: boolean | { hint?: boolean };
  workingHours: WorkingHours | false;
  globalShortcuts: boolean;
  currentUserEmail?: string;
}

function CalendarAppInner({
  weekStartsOn,
  view: viewProp,
  defaultView,
  onViewChange,
  date: dateProp,
  defaultDate,
  onDateChange,
  onRangeChange,
  events: eventsProp,
  onEventsChange,
  defaultEvents,
  persistence,
  onCommit,
  designMode,
  workingHours,
  globalShortcuts,
  currentUserEmail,
  onUndo,
  onRedo,
  children,
  className,
}: InnerProps) {
  const C = useSlots();
  const g = useKloqSettings();
  /* What a NEWLY CREATED event records as the zone it was authored in — see
     `CalEvent.timeZone`. Only stamped when the host actually asked for a
     display zone: with none, the authoring zone is the viewer's own, and
     writing it into the payload would turn "no opinion" into a claim, and
     would make the same drag produce different data on different machines. */
  const authoredZone = g.hasDisplayZone
    ? ({ timeZone: g.timeZone } as const)
    : undefined;
  const dmEnabled = designMode !== false;
  const dmHint =
    dmEnabled && (designMode === true || designMode.hint !== false);
  const controlled = eventsProp !== undefined;

  /* ── store: controlled facade or per-instance internal store ──────── */
  // seam object is stable; its fields track the latest props/registry
  const seam = useRef<{
    onCommit?: OnCommit;
    onReverted?: (ids: string[]) => void;
  }>({}).current;
  seam.onCommit = onCommit;

  const internalRef = useRef<InternalStore | null>(null);
  if (!controlled && internalRef.current === null) {
    internalRef.current = new InternalStore(
      defaultEvents ?? SEED_EVENTS,
      persistence === false ? false : (persistence ?? localStorageAdapter()),
      seam,
    );
  }
  const calendarStore = controlled
    ? controlledStore(eventsProp, onEventsChange ?? (() => {}), seam)
    : internalRef.current!;
  const events = useStoreEvents(calendarStore);
  /* selection lives in the controller — see `selection` below */
  /** id of the event created by the most recent drag-create — the panel
      autofocuses its title only for this one */
  const [newId, setNewId] = useState<string | null>(null);

  /* ── view + anchor date: controlled when the prop is present ────────
     The same pattern the store uses. A provided `view`/`date` is
     AUTHORITATIVE — the switcher, ⌘K, the chevrons and the arrow keys all
     route through `applyView`/`applyDate`, which report out and only touch
     local state in the uncontrolled case. Before this, `viewSetting` and
     `dateSetting` shadowed the props after mount and nothing was reported
     out at all, so a consumer could neither observe nor veto a change. */
  const viewControlled = viewProp !== undefined;
  const [viewState, setViewState] = useState<KloqView>(defaultView ?? "week");
  const viewSetting = viewControlled ? viewProp : viewState;

  const dateControlled = dateProp !== undefined;
  /* The uncontrolled anchor starts on the display zone's today, not the
     browser's — on a Tokyo grid opened at 9pm in London, "today" is already
     tomorrow, and starting on the browser's day would open the calendar on a
     day the grid does not consider current. */
  const [dateState, setDateState] = useState<Date>(
    () => defaultDate ?? g.displayNow(),
  );
  const anchorDate = dateControlled ? dateProp : dateState;

  const applyView = useCallback(
    (next: KloqView) => {
      if (!viewControlled) setViewState(next);
      onViewChange?.(next);
    },
    [viewControlled, onViewChange],
  );
  const applyDate = useCallback(
    (next: Date) => {
      if (!dateControlled) setDateState(next);
      onDateChange?.(next);
    },
    [dateControlled, onDateChange],
  );

  const dateKey = anchorDate.toDateString();
  const view = useMemo(
    () =>
      resolveView(viewSetting, weekStartsOn, anchorDate, {
        locale: g.locale,
        // decides which column is "today"; the columns themselves are
        // calendar days and mean the same date in every zone
        timeZone: g.displayZone,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [viewSetting, weekStartsOn, dateKey, g.locale, g.displayZone],
  );
  const isTimeGrid = isTimeGridView(view.kind);

  /* ── the gutter's day, and how wide the gutter is ───────────────────
     One axis serves every visible column, so a second time zone has to pick
     ONE day's offsets — today's when today is on screen, else the first.
     Before this the multi-zone gutter used *today* unconditionally, which is
     an hour wrong for any week you navigate to across a changeover.

     The width is published as a custom property because the day headers and
     the all-day lane indent by exactly the gutter's width and neither of them
     renders the gutter. */
  const gutterDate = gutterDateFor(view.days, view.todayIndex);
  const gutterWidth = useMemo(
    () =>
      g.timeZones.length === 0
        ? GUTTER_WIDTH
        : multiZoneGutterWidth(
            g.timeZones,
            g.fromDisplay(atNoon(gutterDate)),
            g.timeZone,
          ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [g, gutterDate?.getTime()],
  );

  /* ── instant → column projection ────────────────────────────────────
     The one boundary between store space (real instants) and view space
     (columns + minutes from midnight). The body lives in `lib/projection`
     so it can be unit-tested without rendering; this `useMemo` is its ONLY
     caller, and the engine must never reach for it — `alignCandidates` and
     `moveTargets` run inside the rAF loop and read precomputed numbers.

     The split into { all, timed, allDay } is not cosmetic: the engine's
     alignment guides call `getTimedEvents()` inside that loop, so the array
     has to be a stable reference rather than a fresh filter each frame. */
  /**
   * The event layer waits one render before appearing.
   *
   * Everything about placement is derived from *today*: the seeds are built
   * from `new Date()` at module load, `resolveView` reads it for `todayIndex`
   * and the default anchor, and a persistence adapter reads `localStorage`.
   * The server can agree with the browser on none of that — a server in UTC
   * at 23:40 and a browser in UTC+2 are on different days and place events in
   * different columns. React treats that mismatch by throwing away the server
   * tree and re-rendering, which reads as the calendar flashing and going
   * blank.
   *
   * So the server renders the chrome, gutter and hour rules — none of which
   * depend on today — and the events arrive on the first client render.
   * `hydrate()` runs in a layout effect, i.e. before paint, so the empty state
   * is never actually visible; the entrance stagger covers the rest.
   */
  const isClient = useIsClient();
  /* Registered calendars decide what is on screen and what colour it is.
     `filterVisibleEvents` returns the SAME array when nothing is hidden, so
     with no sources registered this costs one pass over an empty list and
     re-projects nothing. Colour resolves here rather than inside
     `projectEvents` so the projection stays free of registry reads. */
  const { sources } = useCalendarSources();
  const visibleEvents = useMemo(
    () => filterVisibleEvents(events, sources),
    [events, sources],
  );
  /* Calendar colour wins over the event's own — `CalEvent.color` is required
     and can never be "unset", so an event-first rule would mean a source
     colour never applied. Resolved here, not inside `projectEvents`, so the
     projection stays pure of registry reads. */
  const coloured = useMemo(
    () =>
      sources.length === 0
        ? visibleEvents
        : visibleEvents.map((e) => {
            const color = resolveEventColor(e, sources);
            return color === e.color ? e : { ...e, color };
          }),
    [visibleEvents, sources],
  );
  const projected = useMemo(
    () =>
      isClient
        ? // the clipped day range is a PROJECTION concern: an event outside
          // 7am–8pm isn't placed at all, rather than drawn off-canvas
          //
          projectEvents(coloured, view, {
            dayStartMin: g.dayStartMin,
            dayEndMin: g.dayEndMin,
            // undefined when the display zone IS the browser's, which is the
            // path that constructs no proxy Date at all
            timeZone: g.displayZone,
          })
        : EMPTY_PROJECTION,
    [coloured, view, isClient, g.dayStartMin, g.dayEndMin, g.displayZone],
  );

  const rootRef = useRef<HTMLDivElement>(null);
  /** everything below the app bar — the element a range step slides */
  const surfaceRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const draftRef = useRef<HTMLDivElement>(null);
  const laneRef = useRef<HTMLDivElement>(null);
  const laneDraftRef = useRef<HTMLDivElement>(null);
  const registry = useRef(new Map<string, HTMLElement>()).current;

  /* Multi-selection. `lead` is the panel target — the old `selectedId` — so
     every existing single-selection call site keeps working unchanged. */
  const selection = useSelectionController({
    store: calendarStore,
    view,
    projected: projected.all,
    registry,
  });
  const selectedId = selection.lead;
  const pendingMorph = useRef<Snapshot | null>(null);

  // optimistic revert: called pre-revert, so we can FLIP — the block
  // springs back from where the failed commit put it (the same physics
  // that placed it un-places it), then shakes off the failure.
  seam.onReverted = (ids) => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const pre = new Map<string, DOMRect>();
    for (const id of ids) {
      const node = nodeFor(registry, id);
      if (node) pre.set(id, node.getBoundingClientRect());
    }
    // double rAF: the revert has re-rendered by the second frame
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        for (const id of ids) {
          const node = nodeFor(registry, id);
          const old = pre.get(id);
          if (!node) continue;
          const shake = () =>
            node.animate(
              [
                { transform: "translateX(0)" },
                { transform: "translateX(-5px)" },
                { transform: "translateX(4px)" },
                { transform: "translateX(-2px)" },
                { transform: "translateX(0)" },
              ],
              { duration: 260, easing: "ease-out" },
            );
          if (!old) {
            shake();
            continue;
          }
          const now = node.getBoundingClientRect();
          const dx = old.left - now.left;
          const dy = old.top - now.top;
          const sy = now.height > 0 ? old.height / now.height : 1;
          if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sy - 1) < 0.01) {
            shake();
            continue;
          }
          const anim = node.animate(
            [
              {
                transform: `translate(${dx}px, ${dy}px) scaleY(${sy})`,
                transformOrigin: "left top",
              },
              { transform: "none", transformOrigin: "left top" },
            ],
            { duration: 320, easing: springLinear() },
          );
          anim.onfinish = shake;
        }
      }),
    );
  };

  const switchView = useCallback(
    (next: KloqView) => {
      if (next === viewSetting) return;
      pendingMorph.current = captureSnapshot(rootRef.current);
      selection.clear();
      setNewId(null);
      applyView(next);
    },
    [viewSetting, applyView],
  );

  /** ⌘K "Jump to day" / a month or agenda date — day view on that date. */
  const jumpToDay = useCallback(
    (d: Date) => {
      pendingMorph.current = captureSnapshot(rootRef.current);
      selection.clear();
      setNewId(null);
      applyDate(d);
      applyView("day");
    },
    [applyDate, applyView],
  );

  /* ── stepping the range ───────────────────────────────────────────
     A view switch FLIPs shared events between layouts; a *range* step is a
     different set of events entirely, so it gets a directional slide of the
     whole surface instead. Direction lives in a ref: it's an animation input,
     not a render input, and putting it in state would re-render to say
     nothing. */
  // State, not a ref: a step re-renders anyway (the anchor moved), and the
  // nav reads this during render to decide which way its title slides.
  const [lastStep, setLastStep] = useState<StepDirection | null>(null);
  const pendingSlide = useRef<StepDirection | null>(null);

  const step = useCallback(
    (dir: StepDirection) => {
      setLastStep(dir);
      pendingSlide.current = dir;
      selection.clear();
      setNewId(null);
      applyDate(stepAnchor(viewSetting, anchorDate, dir));
    },
    [viewSetting, anchorDate, applyDate],
  );

  const goToday = useCallback(() => {
    const next = todayAnchor(viewSetting);
    const dir: StepDirection =
      next.getTime() < startOfLocalDay(anchorDate).getTime() ? -1 : 1;
    setLastStep(dir);
    pendingSlide.current = dir;
    applyDate(next);
  }, [viewSetting, anchorDate, applyDate]);

  useLayoutEffect(() => {
    if (pendingMorph.current) {
      const snap = pendingMorph.current;
      pendingMorph.current = null;
      pendingSlide.current = null;
      playViewMorph(rootRef.current, snap);
      return;
    }
    const dir = pendingSlide.current;
    pendingSlide.current = null;
    if (dir) playRangeSlide(surfaceRef.current, dir);
  }, [view]);

  /* ── onRangeChange ────────────────────────────────────────────────
     Keyed on the range's own numeric bounds, not on the descriptor's
     identity: `resolveView` builds fresh `Date`s every time and a consumer
     refetching on every render would be a worse bug than not firing at all.
     Fires on mount too — the first range is the one you have to fetch. */
  const range = useMemo(() => rangeOfView(view), [view]);
  const rangeCb = useRef(onRangeChange);
  // kept fresh in an effect declared BEFORE the one that reads it, so the
  // mount fire already sees the real callback
  useEffect(() => {
    rangeCb.current = onRangeChange;
  });
  const rangeKey = `${range.start.getTime()}:${range.end.getTime()}`;
  useEffect(() => {
    rangeCb.current?.(range.start, range.end);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rangeKey]);

  const registerNode = useCallback(
    (id: string, node: HTMLElement | null) => {
      if (node) registry.set(id, node);
      else registry.delete(id);
    },
    [registry],
  );

  // engine reads events per-frame through a ref — no engine re-wiring on render
  const projectedRef = useRef(projected);
  projectedRef.current = projected;

  const { onCanvasPointerDown, onEventPointerDown, onLanePointerDown } =
    useDragEngine({
      view,
      settings: g,
      scrollRef,
      canvasRef,
      draftRef,
      laneRef,
      laneDraftRef,
      openEditor: (id) => {
        // selecting a different event ends the "just created" affordance
        setNewId((cur) => (cur === id ? cur : null));
        selection.setLead(id);
      },
      onCanvasClick: () => {
        setNewId(null);
        selection.clear();
      },
      commitCreate: (draft) => {
        const id = newEventId();
        calendarStore.add(
          draft.allDay
            ? {
                id,
                title: "",
                color: "blue",
                allDay: true,
                start: dateOnlyAt(view, draft.dayIndex),
                // inclusive last column → exclusive end
                end: dateOnlyAfter(view, draft.endDayIndex ?? draft.dayIndex),
              }
            : {
                id,
                title: "",
                color: "blue",
                ...authoredZone,
                start: instantAt(view, draft.dayIndex, draft.startMin, g.displayZone),
                end: instantAt(view, draft.dayIndex, draft.endMin, g.displayZone),
              },
        );
        setNewId(id);
        return id;
      },
      commitMove: (id, patch) => {
        const ev = calendarStore.get(masterIdOf(id));
        if (!ev || ev.allDay) return;
        // Duration in WALL-CLOCK minutes off the store copy, re-materialised
        // at the target — never `end - start` in ms. A 1h meeting dragged
        // across a spring-forward boundary is still 1h; elapsed ms would
        // make it 0h or 2h. `instantPlus` steps from the materialised START,
        // so the gap is skipped once rather than swallowed twice, and a
        // cross-midnight event keeps its real length.
        const duration = wallMinutesBetween(ev.start, ev.end, g.displayZone);
        const start = instantAt(view, patch.dayIndex, patch.startMin, g.displayZone);
        calendarStore.update(masterIdOf(id), {
          start,
          end: instantPlus(start, duration, g.displayZone),
        });
      },
      commitResize: (id, patch) => {
        // resize never changes the day: reuse the placement's column
        const placed = projectedRef.current.timed.find((e) => e.id === id);
        if (!placed) return;
        calendarStore.update(masterIdOf(id), {
          start: instantAt(view, placed.dayIndex, patch.startMin, g.displayZone),
          end: instantAt(view, placed.dayIndex, patch.endMin, g.displayZone),
        });
      },
      commitSpan: (id, patch) => {
        calendarStore.update(masterIdOf(id), {
          start: dateOnlyAt(view, patch.dayIndex),
          end: dateOnlyAfter(view, patch.endDayIndex),
        });
      },
      commitDuplicate: (sourceId, patch) => {
        const src = calendarStore.get(masterIdOf(sourceId));
        const id = newEventId();
        // ⌥-duplicate only fires on a grid block; an all-day chip has no
        // move-drag path into here
        if (!src || src.allDay) return id;
        // same wall-clock duration rule as commitMove
        const duration = wallMinutesBetween(src.start, src.end, g.displayZone);
        const start = instantAt(view, patch.dayIndex, patch.startMin, g.displayZone);
        // `...src` carries the ORIGINAL's authored `timeZone`: a duplicate is
        // the same meeting, and moving it does not move whoever booked it
        calendarStore.add({
          ...src,
          id,
          start,
          end: instantPlus(start, duration, g.displayZone),
        });
        return id;
      },
      // stable per render — the engine reads this every rAF
      getTimedEvents: () => projectedRef.current.timed,
    });

  /* ── history + keyboard layer ─────────────────────────────────────── */

  const history = useHistory(calendarStore, registry);
  const undo = controlled ? (onUndo ?? (() => {})) : history.undo;
  const redo = controlled ? (onRedo ?? (() => {})) : history.redo;

  const [commandOpen, setCommandOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  /** Create a snap-sized event, pop it in, select it, reveal it. */
  const quickCreate = useCallback(
    (col?: number, startMin?: number) => {
      const day = col ?? (view.todayIndex >= 0 ? view.todayIndex : 0);
      // the next whole hour, kept inside the configured day range at both
      // ends — a 7am–8pm calendar has no 6am and no 11pm slot to create in
      const start =
        startMin ??
        Math.max(
          g.dayStartMin,
          Math.min(
            // the DISPLAY zone's next whole hour: on a Tokyo grid, "now" is
            // Tokyo's now
            (g.displayNow().getHours() + 1) * 60,
            g.dayEndMin - DEFAULT_QUICK_ADD_MIN,
          ),
        );
      const id = newEventId();
      calendarStore.add({
        id,
        title: "",
        color: "blue",
        ...authoredZone,
        start: instantAt(view, day, start, g.displayZone),
        end: instantAt(view, day, start + DEFAULT_QUICK_ADD_MIN, g.displayZone),
      });
      setNewId(id);
      selection.setLead(id);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const node = nodeFor(registry, id);
          if (!node) return;
          node.scrollIntoView({ block: "center", behavior: "smooth" });
          if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
            node.animate(
              [
                { opacity: 0, transform: "scale(0.92)" },
                { opacity: 1, transform: "none" },
              ],
              { duration: KEYBOARD_SPRING_MS, easing: KEYBOARD_SPRING },
            );
        }),
      );
    },
    [view, calendarStore, registry, g],
  );

  /** Double-click on empty grid — quick-create at the snapped slot. */
  const onCanvasDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const canvas = canvasRef.current;
      if (!canvas || (e.target as HTMLElement).closest("[data-cal-event]"))
        return;
      const rect = canvas.getBoundingClientRect();
      const col = Math.max(
        0,
        Math.min(
          view.dayCount - 1,
          Math.floor(((e.clientX - rect.left) / rect.width) * view.dayCount),
        ),
      );
      const min = Math.min(
        g.dayEndMin - DEFAULT_QUICK_ADD_MIN,
        Math.max(
          g.dayStartMin,
          snapMinutes(g.pxToMinutes(e.clientY - rect.top), g.snapMinutes),
        ),
      );
      quickCreate(col, min);
    },
    [view, quickCreate, g],
  );

  useCalendarKeys({
    rootRef,
    globalShortcuts,
    projected: projected.all,
    view,
    selectedId,
    registry,
    select: (id) => {
      setNewId(null);
      selection.setLead(id);
    },
    updateEvent: (id, patch) => {
      // The keyboard patch is PARTIAL column space — `{ endMin }` alone has
      // to keep the existing start day, and `{ color }` alone must not touch
      // the time at all. So it's reconstituted against the selected event's
      // full placement before instants are built from it.
      const placed = projected.all.find((e) => e.id === id);
      if (!placed) return;
      const next: CalEventPatch = {};
      if (patch.color !== undefined) next.color = patch.color;
      const movesInTime =
        patch.dayIndex !== undefined ||
        patch.endDayIndex !== undefined ||
        patch.startMin !== undefined ||
        patch.endMin !== undefined;
      if (movesInTime) {
        const col = patch.dayIndex ?? placed.dayIndex;
        if (placed.allDay) {
          const endCol = patch.endDayIndex ?? placed.endDayIndex;
          next.start = dateOnlyAt(view, col);
          next.end = dateOnlyAfter(view, endCol);
        } else {
          next.start = instantAt(view, col, patch.startMin ?? placed.startMin, g.displayZone);
          next.end = instantAt(view, col, patch.endMin ?? placed.endMin, g.displayZone);
        }
      }
      // `id` is a PLACEMENT — for a recurring instance that's
      // `master#occurrenceStart`, which the store knows nothing about.
      calendarStore.update(placed.source.id, next);
    },
    quickCreate: () => quickCreate(),
    undo,
    redo,
    openCommand: () => setCommandOpen((v) => !v),
    openShortcuts: () => setShortcutsOpen(true),
    stepRange: step,
    goToday,
    switchView,
    selection,
  });

  // "Match system appearance" is only honoured while the OS is being watched.
  useEffect(() => watchSystemScheme(), []);

  /** Where the grid opens: 7:30am, or the top of a day range that starts
      later. `minutesToPx` is window-relative, so this is 480px at the 0-24
      default and 0 on a 7am-8pm calendar. */
  const initialScrollTop = () => Math.max(0, g.minutesToPx(7.5 * 60));

  // First paint must be flawless: swap in persisted events and set the scroll
  // position BEFORE the browser paints, then stagger the blocks in (once).
  useLayoutEffect(() => {
    calendarStore.hydrate();
    const scroll = scrollRef.current;
    if (scroll) scroll.scrollTop = initialScrollTop();

    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // month and agenda have no lane or canvas; fall back to the whole root so
    // the stagger lands whichever surface mounted first
    const blocks = canvasRef.current
      ? [
          ...(laneRef.current?.querySelectorAll<HTMLElement>(
            "[data-cal-event]",
          ) ?? []),
          ...canvasRef.current.querySelectorAll<HTMLElement>("[data-cal-event]"),
        ]
      : [
          ...(rootRef.current?.querySelectorAll<HTMLElement>(
            "[data-cal-event]",
          ) ?? []),
        ];
    blocks.forEach((el, i) => {
      el.animate(
        [
          { opacity: 0, transform: "translateY(6px)" },
          { opacity: 1, transform: "none" },
        ],
        {
          duration: 260,
          delay: i * 20,
          easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
          fill: "backwards",
        },
      );
    });
  }, []);

  // Coming back to a time grid from month/agenda remounts the scroller at 0,
  // which lands you at midnight. Put it back where the first paint puts it.
  useLayoutEffect(() => {
    const scroll = scrollRef.current;
    if (scroll && scroll.scrollTop === 0) scroll.scrollTop = initialScrollTop();
  }, [isTimeGrid]);

  const selectedEvent = selectedId
    ? (projected.all.find((e) => e.id === selectedId) ?? null)
    : null;

  const select = (id: string | null, opts?: { isNew?: boolean }) => {
    setNewId(opts?.isNew ? id : null);
    selection.setLead(id);
  };

  /* What the chrome parts (and a host's `useKloq()`) see. Rebuilt whenever
     any of it changes — it's render-time state for a handful of buttons, not
     something the drag loop reads. */
  const chrome: KloqChrome = {
    view,
    viewSetting,
    date: anchorDate,
    atToday: view.todayIndex >= 0,
    lastStep,
    step,
    goToday,
    switchView,
    jumpToDay,
    goToDate: applyDate,
    reset: () => {
      selection.clear();
      calendarStore.reset();
    },
    openCommand: () => setCommandOpen((v) => !v),
    openShortcuts: () => setShortcutsOpen(true),
  };

  return (
    <DesignModeProvider scopeRef={rootRef} globalToggle={globalShortcuts}>
    <StoreProvider value={calendarStore}>
    <SelectionProvider value={selection}>
    <ChromeProvider value={chrome}>
      {/* `h-full`, never `h-dvh`: the component fills whatever box the host
          gives it. The hour-line period rides along as a custom property so
          the painted gradient tracks `hourHeight`. */}
      <div
        ref={rootRef}
        className={cn("flex h-full flex-col overflow-hidden", className)}
        style={
          {
            "--kloq-hour-height": `${g.hourHeight}px`,
            "--kloq-gutter-width": `${gutterWidth}px`,
          } as React.CSSProperties
        }
      >
        {/* chrome slot — empty by default; `<Kloq.Toolbar>` goes here */}
        {children}

        <div ref={surfaceRef} className="flex min-h-0 flex-1 flex-col">
          {view.kind === "month" ? (
            <MonthView
              view={view}
              events={projected.all}
              selectedId={selectedId}
              registerNode={registerNode}
              onSelect={select}
              onOpenDay={jumpToDay}
              viewSetting={viewSetting}
              onSwitchView={switchView}
            />
          ) : view.kind === "agenda" ? (
            <AgendaView
              view={view}
              events={projected.all}
              selectedId={selectedId}
              registerNode={registerNode}
              onSelect={select}
              onOpenDay={jumpToDay}
              viewSetting={viewSetting}
              onSwitchView={switchView}
            />
          ) : (
            <GutterDateProvider value={gutterDate}>
              {/* day headers */}
              <div
                className="grid shrink-0 border-b pl-[var(--kloq-gutter-width)]"
                style={{ gridTemplateColumns: `repeat(${view.dayCount}, 1fr)` }}
              >
                {view.days.map((d, i) => (
                  <C.DayHeader
                    key={d.toDateString()}
                    date={d}
                    index={i}
                    isToday={i === view.todayIndex}
                    nameShort={view.namesShort[i]}
                  />
                ))}
              </div>

              <AllDayLane
                events={projected.allDay}
                dayCount={view.dayCount}
                dayNamesShort={view.namesShort}
                laneRef={laneRef}
                laneDraftRef={laneDraftRef}
                selectedId={selectedId}
                registerNode={registerNode}
                onLanePointerDown={onLanePointerDown}
                onEventPointerDown={onEventPointerDown}
                days={view.days}
                onSelect={select}
              />

              <div className="relative flex min-h-0 flex-1 flex-col">
                <div
                  ref={scrollRef}
                  data-craft="edge-scroll"
                  className="min-h-0 flex-1 overflow-y-auto overscroll-none"
                >
                  <WeekGrid
                    events={projected.timed}
                    dayCount={view.dayCount}
                    dayNamesShort={view.namesShort}
                    todayIndex={view.todayIndex}
                    canvasRef={canvasRef}
                    scrollRef={scrollRef}
                    draftRef={draftRef}
                    registerNode={registerNode}
                    onCanvasPointerDown={onCanvasPointerDown}
                    onCanvasDoubleClick={onCanvasDoubleClick}
                    onEventPointerDown={onEventPointerDown}
                    selectedId={selectedId}
                    workingHours={workingHours}
                    days={view.days}
                    viewSetting={viewSetting}
                    onSwitchView={switchView}
                    onSelect={select}
                  />
                </div>
                <JumpToNow scrollRef={scrollRef} todayIndex={view.todayIndex} />
              </div>
            </GutterDateProvider>
          )}
        </div>

        {selectedEvent ? (
          <C.EventPanel
            event={selectedEvent}
            currentUserEmail={currentUserEmail}
            dayNamesLong={view.namesLong}
            dayNamesShort={view.namesShort}
            isNew={selectedEvent.id === newId}
            getAnchor={(id) => nodeFor(registry, id) ?? null}
            onClose={() => {
              setNewId(null);
              selection.clear();
            }}
            onCancel={() => {
              // Escape on a just-created event throws the draft away; on an
              // existing one it's just a close. Routed through the store so
              // persistence and the onCommit seam see the removal like any
              // other change.
              if (selectedEvent.id === newId) calendarStore.remove(newId);
              setNewId(null);
              selection.clear();
            }}
          />
        ) : null}

        <KloqCommandMenu
          open={commandOpen}
          onOpenChange={setCommandOpen}
          selectedEvent={selectedEvent?.source ?? null}
          days={view.days}
          namesLong={view.namesLong}
          viewSetting={viewSetting}
          onSwitchView={switchView}
          onJumpToDay={jumpToDay}
          onToday={goToday}
          onQuickCreate={() => quickCreate()}
          onReset={() => {
            selection.clear();
            calendarStore.reset();
          }}
          onShortcuts={() => setShortcutsOpen(true)}
          /* search reads the WHOLE store, not the visible projection — that
             is the point of events carrying real dates now */
          events={events}
          onStepRange={step}
          defaultDurationMin={DEFAULT_QUICK_ADD_MIN}
          onSelectEvent={(e) => {
            pendingMorph.current = captureSnapshot(rootRef.current);
            setNewId(null);
            // move the anchor to the result's day, keeping the current view
            applyDate(new Date(parseInstant(e.start)));
            selection.setLead(e.id);
            requestAnimationFrame(() =>
              requestAnimationFrame(() =>
                registry
                  .get(e.id)
                  ?.scrollIntoView({ block: "center", behavior: "smooth" }),
              ),
            );
          }}
        />
        <ShortcutsOverlay open={shortcutsOpen} onOpenChange={setShortcutsOpen} />

        {dmEnabled ? <DesignModeOverlay /> : null}
        {dmHint ? <DesignModeHint /> : null}
      </div>
    </ChromeProvider>
    </SelectionProvider>
    </StoreProvider>
    </DesignModeProvider>
  );
}
