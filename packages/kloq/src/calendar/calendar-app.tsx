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
  addDays,
  dateOnlyAfter,
  dateOnlyAt,
  displayDate,
  instantAt,
  instantPlus,
  minutesOfDate,
  parseInstant,
  isTimeGridView,
  resolveView,
  snapMinutes,
  startOfLocalDay,
  wallMinutesBetween,
  type CalEvent,
  type CalEventPatch,
  type KloqView,
  type PlacedEvent,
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
  formatViewTitle,
  isoWeek,
  rangeOfView,
  stepAnchor,
  todayAnchor,
  type NavigationKeys,
  type StepDirection,
} from "../lib/navigation";
import type { Keymap } from "../lib/keymap";
import { densityByDay, type DayLoad } from "../lib/year-grid";
import { attendeeStatus, findAttendee } from "../lib/attendees";
import { projectEvents, type Projection } from "../lib/projection";
import {
  applyPlan,
  deleteOccurrence,
  editOccurrence,
  entriesFor,
  masterIdOf,
  withoutSegment,
  nodeFor,
  type Occurrence,
  type RecurrenceFields,
  type RecurrencePlan,
  type RecurrenceScope,
} from "../lib/recurrence";
import { flushSync } from "react-dom";
import {
  SelectionProvider,
  useSelectionController,
  type KloqSelectionHandle,
} from "./use-selection";
import { useResponsiveView } from "./use-responsive";
import type { ResponsiveSetting } from "../lib/responsive";
import {
  filterVisibleEvents,
  resolveDefaultCalendar,
  resolveEventColor,
  useCalendarSources,
} from "../lib/calendar-sources";
import { useIsClient } from "../lib/use-is-client";
import { AgendaView } from "./agenda-view";
import { MonthView } from "./month-view";
import { YearView } from "./year-view";
import { AllDayLane } from "./all-day-lane";
import { KloqCommandMenu, DEFAULT_QUICK_ADD_MIN } from "./kloq-command";
import { ShortcutsOverlay } from "./shortcuts-overlay";
import { useCalendarKeys } from "./use-calendar-keys";
import {
  RecurrenceScopeProvider,
  useRecurrenceScope,
} from "./use-recurrence-scope";
import { useHistory } from "./use-history";
import {
  KEYBOARD_SPRING,
  KEYBOARD_SPRING_MS,
  type CommitResult,
} from "./use-drag-engine";
import {
  DEFAULT_COMPONENTS,
  SlotsProvider,
  useSlots,
  type KloqComponents,
} from "./slots";
import { JumpToNow } from "./jump-to-now";
import { GutterDateProvider, gutterDateFor } from "./time-gutter";
import { GutterZoneLabels } from "./gutter-zone-labels";
import { GUTTER_WIDTH, multiZoneGutterWidth } from "./multi-tz-gutter";
import type { WorkingHours } from "./time-shade";
import { springLinear, useDragEngine } from "./use-drag-engine";
import { WeekGrid } from "./week-grid";
import { cn } from "../lib/utils";
import { AnnounceProvider, LiveRegions, useAnnouncer } from "./live-region";
import {
  announceAllDay,
  announceColor,
  announceCreated,
  announceDeleted,
  announceDuplicated,
  announceMoved,
  announceRedo,
  announceResized,
  announceReverted,
  announceSelection,
  announceSpanned,
  announceUndo,
  announceView,
  describeRange,
  type WhenRef,
} from "../lib/announce";
import { focusAfterRemoval, rovingTarget, shouldFollowFocus } from "../lib/roving";
import { eventKeyOf, selectionOrder } from "../lib/selection";
import { INTERACTIVE_WIDGET_SELECTOR } from "../lib/keyboard-scope";
import type React from "react";

/** How a view names itself out loud. */
function viewLabel(view: KloqView): string {
  if (typeof view === "number") return `${view} day view`;
  return `${view[0].toUpperCase()}${view.slice(1)} view`;
}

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
   * The current view — `"day"`, `"week"`, `"month"`, `"agenda"`, `"year"`, or
   * an n-day span (2–14).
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
   * Days to widen the range `onRangeChange` reports, so a fetch keyed on it
   * already covers the neighbouring page. A number pads both ends; an object
   * pads each. Default 0 — the visible range exactly.
   */
  rangePadding?: number | { before: number; after: number };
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
  /**
   * Collapse to a single-day view when the calendar's own box is too narrow
   * for a multi-column grid. On by default; `false` opts out.
   *
   * The consumer's `view` is the INTENT and is never rewritten — the collapse
   * is derived, reported through `onViewChange`, and undone on widening.
   */
  responsive?: ResponsiveSetting;
  /**
   * An event was clicked. Fires with the event and the placement id — for a
   * recurring instance those differ, and the placement is what was clicked.
   * Does not fire for a drag; a drag is not a click.
   */
  onEventClick?: (event: CalEvent, placementId: string) => void;
  /** Double-click on an event. Fires after `onEventClick`, as the DOM does. */
  onEventDoubleClick?: (event: CalEvent, placementId: string) => void;
  /**
   * An empty slot was clicked, already snapped exactly like drag-create.
   * `end` is the slot's default length, not a selection.
   */
  onSlotClick?: (slot: { start: Date; end: Date; allDay: boolean }) => void;
  /** The selection changed. Fires with every selected event, in reading order. */
  onSelectionChange?: (events: CalEvent[]) => void;
  globalShortcuts?: boolean;
  /**
   * Who "you" are, as an email address. Enables the RSVP control in the event
   * panel (shown only when that address is actually on the invite), makes
   * conflict detection answer "does this clash for *me*" rather than "do
   * these two overlap", and is what {@link showDeclinedEvents} filters against.
   */
  currentUserEmail?: string;
  /**
   * ISO 8601 week numbers in the time grid's gutter corner. Off by default.
   *
   * ISO, not "the nth week since 1 January" — see `isoWeek` in
   * `lib/navigation.ts` for why the two disagree, and why every European
   * calendar means the former.
   *
   * Only the time-grid views draw it today. Month and year have their own
   * natural homes for it (a leading column per week row, a leading column per
   * mini-month) and neither is wired yet.
   */
  showWeekNumbers?: boolean;
  /**
   * Draw events you have declined. **On by default** — hiding data is never
   * the safe default, and a host that has not told us who "you" are cannot
   * have declined anything.
   *
   * With `false` AND a {@link currentUserEmail} that appears on an event's
   * attendee list with `status: "declined"`, that event is filtered out
   * everywhere: the grid, the lane, the month cells, the year heat map. It is
   * still in the store and still reachable through ⌘K search, because it has
   * not been deleted — it is just not on your calendar.
   */
  showDeclinedEvents?: boolean;
  /**
   * What `←`/`→` move by: the whole visible range (default) or one day.
   * `PageUp`/`PageDown` always step the range. See `NavigationKeys`.
   */
  navigationKeys?: NavigationKeys;
  /**
   * The zone labels in the gutter corner were pressed. Provide it and the
   * labels render as a real button — including a lone local-zone label when
   * no zones are configured yet, so the feature is discoverable. The
   * component owns no zone-picking UI; the host opens whatever surface edits
   * `displayTimeZone` / `timeZones` and passes the result back as props.
   */
  onTimeZonesClick?: () => void;
  /**
   * Overrides for the remappable keyboard mnemonics. The table of actions,
   * their defaults, and what is deliberately NOT remappable live in
   * `lib/keymap.ts`; the "?" sheet renders from the same table, so it always
   * shows the real bindings. Unknown ids and unusable keys are ignored, so a
   * stored keymap from a newer build degrades instead of breaking keys.
   */
  keymap?: Keymap;
  /**
   * "Customize shortcuts…" was pressed in the "?" sheet. Omit and the button
   * isn't rendered — the package owns no keybind editor; the host routes
   * this to wherever its keymap is edited.
   */
  onCustomizeKeybinds?: () => void;
  /**
   * Render the EVENT LAYER on the server too.
   *
   * Off by default because the first render is only hydration-safe when
   * every input is knowable off the browser, and the component cannot verify
   * that for you. Turn it on when ALL of these hold:
   *
   *  - `events` is CONTROLLED and serialized from the server — the
   *    uncontrolled store's seeds and persistence are browser facts;
   *  - `date`/`defaultDate` is supplied, so the anchor doesn't fall back to
   *    the runtime's own clock (a UTC server and an evening viewer disagree
   *    about which week "now" is in);
   *  - `displayTimeZone` is supplied (a saved preference, or the viewer's
   *    zone from a cookie), so every zone reading is pure math both sides
   *    agree on. Naming the viewer's own zone is fine — the drawing is
   *    identical to the local path.
   *
   * With those met, the grid ships from the server with its meetings, zone
   * labels and extra gutter columns already in place — no first-paint
   * flicker. The live overlays (now-line, past wash) still mount client-side;
   * they track the real clock and have no server truth to ship. The one
   * residual race is a render that straddles midnight, where React discards
   * the server tree and redraws — rare, visible, and correct.
   */
  ssr?: boolean;
}

/**
 * Has `email` declined this event?
 *
 * Only a real RSVP counts: an event with no attendees, an attendee list you
 * are not on, or a `pending`/`tentative` status are all "not declined". An
 * absent `currentUserEmail` can never match, which is why the filter is inert
 * until a host says who is looking.
 */
function hasDeclined(e: CalEvent, email: string): boolean {
  const me = findAttendee(e.attendees, email);
  return me !== undefined && attendeeStatus(me) === "declined";
}

/* ────────────────────────────────────────────────────────────────────
   View-switch FLIP — capture geometry before the switch, morph after.
   Events shared across views glide to their new column; leavers fade
   out is unnecessary (React removes them), enterers fade in.
   ──────────────────────────────────────────────────────────────────── */

interface Snapshot {
  rects: Map<string, DOMRect>;
  headerRects: DOMRect[];
  /** a commit morph: the blocks around a landed drop make room on a spring */
  commit?: boolean;
  /** master id of the event that landed — it animates itself; only its
      neighbours morph. The engine's spring, the keyboard FLIP (which measures
      AFTER the flush and would read a mid-morph rect as "didn't move"), and
      the month clone all own their own block. */
  except?: string;
  at: number;
}

/** A commit snapshot older than this is a deferred commit that never landed
    in time (a scope dialog left open) — playing it would glide from stale rects. */
const SNAPSHOT_TTL_MS = 1500;
const COMMIT_SPRING = springLinear(380, 30);
const COMMIT_SPRING_MS = 260;

function captureSnapshot(
  root: HTMLElement | null,
  commit = false,
  except?: string,
): Snapshot {
  const rects = new Map<string, DOMRect>();
  root
    ?.querySelectorAll<HTMLElement>("[data-cal-event]:not([data-cal-lifted])")
    .forEach((el) =>
      rects.set(el.dataset.calEvent!, el.getBoundingClientRect()),
    );
  const headerRects: DOMRect[] = [];
  root
    ?.querySelectorAll<HTMLElement>("[data-cal-day-header]")
    .forEach((el) => headerRects.push(el.getBoundingClientRect()));
  return { rects, headerRects, commit, except, at: performance.now() };
}

function playViewMorph(root: HTMLElement | null, before: Snapshot) {
  if (!root || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (before.commit && performance.now() - before.at > SNAPSHOT_TTL_MS) return;
  const EASE = before.commit ? COMMIT_SPRING : "cubic-bezier(0.2, 0.8, 0.2, 1)";
  const MS = before.commit ? COMMIT_SPRING_MS : 220;
  root.querySelectorAll<HTMLElement>("[data-cal-event]").forEach((el) => {
    /* After a commit the landed block is still the engine's (or mid-spring
       from a keyboard nudge) — it has already been animated into place. */
    if (
      before.commit &&
      (masterIdOf(el.dataset.calEvent!) === before.except ||
        el.hasAttribute("data-dragging") ||
        el.hasAttribute("data-resizing") ||
        el.getAnimations().some((a) => a.playState === "running"))
    )
      return;
    const old = before.rects.get(el.dataset.calEvent!);
    const now = el.getBoundingClientRect();
    if (!old) {
      // a landed drop reveals its own block (month view glides a clone onto it)
      if (before.commit) return;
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
      { duration: MS, easing: EASE },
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

/** Where a demoted all-day event lands, clamped into the drawn day window. */
const DEMOTED_START_MIN = 9 * 60;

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
  onEventClick,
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
        {/* Above the calendar, not inside it: `CalendarAppInner` itself has to
            be able to ASK the scope question (a drag has to know which
            occurrence you meant before it commits), so the provider has to sit
            above the component that calls `useRecurrenceScope()`. */}
        <RecurrenceScopeProvider>
          <CalendarAppInner
            weekStartsOn={weekStartsOn}
            designMode={designMode}
            workingHours={workingHours}
            globalShortcuts={globalShortcuts}
            {...storeProps}
          />
        </RecurrenceScopeProvider>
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
    | "rangePadding"
    | "children"
    | "className"
  > {
  weekStartsOn: number;
  designMode: boolean | { hint?: boolean };
  workingHours: WorkingHours | false;
  onEventClick?: KloqProps["onEventClick"];
  onEventDoubleClick?: KloqProps["onEventDoubleClick"];
  onSlotClick?: KloqProps["onSlotClick"];
  onSelectionChange?: KloqProps["onSelectionChange"];
  globalShortcuts: boolean;
  responsive?: ResponsiveSetting;
  currentUserEmail?: string;
  showWeekNumbers?: boolean;
  showDeclinedEvents?: boolean;
  navigationKeys?: NavigationKeys;
  onTimeZonesClick?: () => void;
  ssr?: boolean;
  keymap?: Keymap;
  onCustomizeKeybinds?: () => void;
}

/** Stable empty density for every view that is not a year. */
const EMPTY_DENSITY: ReadonlyMap<string, DayLoad> = new Map();

function CalendarAppInner({
  weekStartsOn,
  view: viewProp,
  defaultView,
  onViewChange,
  date: dateProp,
  defaultDate,
  onDateChange,
  onRangeChange,
  rangePadding = 0,
  events: eventsProp,
  onEventsChange,
  defaultEvents,
  persistence,
  onCommit,
  designMode,
  workingHours,
  onEventClick,
  onEventDoubleClick,
  onSlotClick,
  onSelectionChange,
  globalShortcuts,
  responsive,
  currentUserEmail,
  showWeekNumbers = false,
  showDeclinedEvents = true,
  navigationKeys = "range",
  onTimeZonesClick,
  ssr = false,
  keymap,
  onCustomizeKeybinds,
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

  const internalRef = useRef<InternalStore | null>(null);
  if (!controlled && internalRef.current === null) {
    internalRef.current = new InternalStore(
      defaultEvents ?? SEED_EVENTS,
      persistence === false ? false : (persistence ?? localStorageAdapter()),
      seam,
    );
  }
  /* Memoised: a per-render facade would resubscribe `useSyncExternalStore`
     and invalidate every callback keyed on the store, on every host render. */
  const calendarStore = useMemo(
    () =>
      controlled
        ? controlledStore(eventsProp!, onEventsChange ?? (() => {}), seam)
        : internalRef.current!,
    [controlled, eventsProp, onEventsChange, seam],
  );
  const events = useStoreEvents(calendarStore);
  /* selection lives in the controller — see `selection` below */
  /** id of the event created by the most recent drag-create — the panel
      autofocuses its title only for this one */
  const [newId, setNewId] = useState<string | null>(null);
  /* The panel is NOT the selection. `panelId` names the event the panel is
     open for; it shows only while that is also the selection lead. A click
     or Enter opens it, arrows move the selection and — if the panel is open —
     carry it along, Escape closes it before it clears the selection. */
  const [panelId, setPanelId] = useState<string | null>(null);

  /* ── view + anchor date: controlled when the prop is present ────────
     A provided `view`/`date` is AUTHORITATIVE — the switcher, ⌘K, the
     chevrons and the arrow keys all route through `applyView`/`applyDate`,
     which report out and only touch local state in the uncontrolled case. */
  const viewControlled = viewProp !== undefined;
  const [viewState, setViewState] = useState<KloqView>(defaultView ?? "week");
  const viewSetting = viewControlled ? viewProp : viewState;

  /* Responsive collapse. `viewSetting` is the intent; `effectiveView` is what
     renders. Declared here because `resolveView` below must resolve the
     EFFECTIVE view — everything downstream reads `view.kind`, so swapping
     this one input carries the whole surface. `switchView` doesn't exist yet,
     so the report goes through a ref rather than reordering the file. */
  const rootRef = useRef<HTMLDivElement>(null);
  const switchViewRef = useRef<(v: KloqView) => void>(() => {});
  const responsiveView = useResponsiveView({
    hostRef: rootRef,
    view: viewSetting,
    responsive,
    onRequestView: (v) => switchViewRef.current(v),
  });
  const effectiveView = responsiveView.effective;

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
      resolveView(effectiveView, weekStartsOn, anchorDate, {
        locale: g.locale,
        // decides which column is "today"; the columns themselves are
        // calendar days and mean the same date in every zone
        timeZone: g.displayZone,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [effectiveView, weekStartsOn, dateKey, g.locale, g.displayZone],
  );
  const isTimeGrid = isTimeGridView(view.kind);

  /* ── the gutter's day, and how wide the gutter is ───────────────────
     One axis serves every visible column, so a second time zone picks ONE
     day's offsets — today's when today is on screen, else the first; using
     today unconditionally is an hour wrong across a DST changeover.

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
  /* The event layer waits one render: placement derives from *today* and
     `localStorage`, which the server cannot know — rendering events on the
     server guarantees a hydration mismatch. The server draws chrome, gutter
     and hour rules; events arrive on the first client render, before paint. */
  const isClient = useIsClient();
  /* Registered calendars decide what is on screen and what colour it is.
     `filterVisibleEvents` returns the SAME array when nothing is hidden, so
     with no sources registered this costs one pass over an empty list and
     re-projects nothing. Colour resolves here rather than inside
     `projectEvents` so the projection stays free of registry reads. */
  const { accounts, sources } = useCalendarSources();
  /* Two filters, one pass each, in this order: a hidden CALENDAR is a
     statement about the whole source and a declined INVITE is a statement
     about one event, and the cheap set-membership test goes first.
     `filterVisibleEvents` returns its input array untouched when nothing is
     hidden, and the declined pass does the same, so the common case (no
     sources, no `currentUserEmail`) still allocates nothing and nothing
     downstream re-projects. */
  const visibleEvents = useMemo(() => {
    const onVisibleCalendars = filterVisibleEvents(events, sources);
    if (showDeclinedEvents || !currentUserEmail) return onVisibleCalendars;
    const kept = onVisibleCalendars.filter(
      (e) => !hasDeclined(e, currentUserEmail),
    );
    return kept.length === onVisibleCalendars.length
      ? onVisibleCalendars
      : kept;
  }, [events, sources, showDeclinedEvents, currentUserEmail]);
  /** Where a newly created event lands — the default ACCOUNT's calendar. */
  const newEventCalendar = useMemo(
    () => resolveDefaultCalendar(accounts, sources)?.id,
    [accounts, sources],
  );
  /* Spread into every create path. `undefined` would write the key with an
     undefined value, which persistence then serialises as an explicit null. */
  const onDefaultCalendar = useMemo(
    () =>
      newEventCalendar ? ({ calendarId: newEventCalendar } as const) : undefined,
    [newEventCalendar],
  );
  /* An event's own colour wins; its calendar's fills in for the events that
     have none (`CalEvent.color` is optional precisely so "none" exists). The
     resolved colour is folded onto the event HERE rather than inside
     `projectEvents`, so the projection stays pure of registry reads — and
     because it lands on a derived copy, an event that inherits never acquires
     a stored colour it did not choose. */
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
  /* A year view is NOT projected. 365 columns of placement, a year-wide
     recurrence expansion and a `PlacedEvent` per instance — all to produce one
     integer per day, and all of it then handed to `selectionOrder`, the roving
     index, the keyboard walk and the FLIP snapshot, none of which are written
     for that scale. The year aggregates off the store instead; see
     `lib/year-grid.ts` and the `resolveView` header. */
  const isYear = view.kind === "year";
  /* `ssr` is the host vouching that events, anchor and zone are all
     server-knowable — see the prop's contract. It widens this gate only;
     everything that tracks the live clock stays client-mounted. */
  const projected = useMemo(
    () =>
      (ssr || isClient) && !isYear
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
    [coloured, view, ssr, isClient, isYear, g.dayStartMin, g.dayEndMin, g.displayZone],
  );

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

  /* ── the live regions ─────────────────────────────────────────────
     One polite node, one assertive node, one `announce()`. Every commit path
     below funnels into it: drags, keyboard nudges, create, delete, undo/redo,
     colour, selection size, view and range changes — and, assertively, an
     optimistic commit that came back rejected.

     Announcements happen ON COMMIT, never per frame. The drag engine publishes
     a craft-bus frame every rAF, and a polite region asked to speak sixty
     times a second says nothing at all. */
  const { announce, politeRef, assertiveRef } = useAnnouncer();

  /** How an event's time reads out loud, from a placement or a patch. */
  const whenOf = useCallback(
    (p: {
      dayIndex: number;
      endDayIndex?: number;
      startMin?: number;
      endMin?: number;
      allDay?: boolean;
    }): WhenRef =>
      p.allDay
        ? {
            day:
              p.endDayIndex !== undefined && p.endDayIndex !== p.dayIndex
                ? `${view.namesLong[p.dayIndex] ?? ""} to ${view.namesLong[p.endDayIndex] ?? ""}`
                : view.namesLong[p.dayIndex],
            allDay: true,
          }
        : {
            day: view.namesLong[p.dayIndex],
            time:
              p.startMin !== undefined && p.endMin !== undefined
                ? g.formatRange(p.startMin, p.endMin)
                : undefined,
          },
    [view, g],
  );

  /** The store event behind a placement id, for its title. */
  const eventOf = useCallback(
    (id: string) => calendarStore.get(masterIdOf(id)) ?? { title: undefined },
    [calendarStore],
  );

  /* ── roving tabindex ──────────────────────────────────────────────
     ONE event in the whole calendar carries `tabIndex={0}`, and it is the
     selection lead — so Tab into the calendar lands on whatever you were
     holding, and Tab out is one press rather than forty. The order is the
     same reading order the arrow keys walk. See `lib/roving.ts`. */
  const order = useMemo(() => selectionOrder(projected.all), [projected.all]);
  const rovingId = rovingTarget(order, selectedId);

  /**
   * Move focus to an event, or to the surface when there isn't one.
   *
   * Guarded rather than unconditional: the selection also changes for reasons
   * that are not a keypress (a marquee, a ⌘K result, a context-menu action),
   * and stealing focus from the host page — or from the panel's title field
   * right after a create — would be worse than not following at all.
   */
  const focusEvent = useCallback(
    (id: string | null) => {
      const active = document.activeElement;
      const root = rootRef.current;
      const ownsFocus =
        active === null || active === document.body || !!root?.contains(active);
      const widgetHasFocus =
        active instanceof Element &&
        active.closest(INTERACTIVE_WIDGET_SELECTOR) !== null;
      const dragging =
        document.body.hasAttribute("data-cal-grabbing") ||
        document.body.hasAttribute("data-cal-resizing");
      if (!shouldFollowFocus({ ownsFocus, widgetHasFocus, dragging })) return;
      const node = id ? nodeFor(registry, id) : null;
      /* `preventScroll`: the keyboard layer already reveals the target with
         `scrollIntoView({ block: "nearest", behavior: "smooth" })`, and the
         browser's own focus scroll is instant — the two together produce a
         jump followed by a glide to the same place. */
      (node ?? surfaceRef.current)?.focus({ preventScroll: true });
    },
    [registry],
  );

  /* Focus follows the roving index. Two frames, not one: a keyboard nudge
     runs through `flushSync` + a FLIP, and the node the registry hands back
     before that settles can be the outgoing one. */
  const lastRoving = useRef<string | null>(null);
  useEffect(() => {
    if (rovingId === lastRoving.current) return;
    lastRoving.current = rovingId;
    if (!rovingId || selectedId !== rovingId) return;
    focusEvent(rovingId);
  }, [rovingId, selectedId, focusEvent]);

  /* Selection SIZE, announced when it changes. Not the identity: walking the
     arrow keys through eight events would say "1 event selected" eight times,
     and the block's own accessible name already says which one it is. */
  const lastCount = useRef(selection.count);
  useEffect(() => {
    if (selection.count === lastCount.current) return;
    const previous = lastCount.current;
    lastCount.current = selection.count;
    // a single selection is the ordinary case and speaks for itself through
    // the focused block; only a set (or the loss of one) is worth saying
    if (selection.count > 1 || (previous > 1 && selection.count === 0))
      announce(announceSelection(selection.count));
  }, [selection.count, announce]);

  // optimistic revert: called pre-revert, so we can FLIP — the block
  // springs back from where the failed commit put it (the same physics
  // that placed it un-places it), then shakes off the failure.
  const handleReverted = (ids: string[]) => {
    /* The ONE assertive announcement in the component, and it is assertive
       because it is the only signal at all: the visual tell is a shake, and
       the reduced-motion branch two lines down removes the shake entirely. */
    announce(
      announceReverted(ids.map((id) => eventOf(id))),
      "assertive",
    );
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    /* Keyed by PLACEMENT id — one store event can be several nodes (every
       occurrence of a series, every day of a cross-midnight span) and each of
       them has to spring from its OWN rect. `preLead` is the fallback for a
       node whose placement id changed across the revert: reverting a drag that
       pushed an event over midnight takes its `@k` suffix away. */
    const pre = new Map<string, DOMRect>();
    const preLead = new Map<string, DOMRect>();
    for (const id of ids) {
      for (const [key, node] of entriesFor(registry, id)) {
        const rect = node.getBoundingClientRect();
        pre.set(key, rect);
        if (!preLead.has(id)) preLead.set(id, rect);
      }
    }
    // double rAF: the revert has re-rendered by the second frame
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        for (const id of ids)
        for (const [key, node] of entriesFor(registry, id)) {
          const old = pre.get(key) ?? preLead.get(id);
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
  /* Mirrored into the seam post-render, never during it — an abandoned
     concurrent render must not leave the store holding its callbacks. */
  useEffect(() => {
    seam.onCommit = onCommit;
    seam.onReverted = handleReverted;
  });

  const switchView = useCallback(
    (next: KloqView) => {
      if (next === viewSetting) return;
      pendingMorph.current = captureSnapshot(rootRef.current);
      selection.clear();
      setNewId(null);
      applyView(next);
      /* The selection is gone, so the roving index has nothing to follow and
         focus would be left on `<body>` — the end of keyboard navigation. The
         surface takes it instead, which is where a Tab would have landed. */
      requestAnimationFrame(() => focusEvent(null));
    },
    [viewSetting, applyView, focusEvent],
  );
  // the responsive hook reports its collapse through the SAME function the
  // switcher calls, so it surfaces on `onViewChange` like any other change
  switchViewRef.current = switchView;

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

  /** A year view's month heading — the other half of drilling in. */
  const openMonth = useCallback(
    (month: Date) => {
      pendingMorph.current = captureSnapshot(rootRef.current);
      selection.clear();
      setNewId(null);
      // normalised to the 1st, exactly as a month step is: `resolveView` only
      // reads the anchor's month, so a day-of-month here is dead state
      applyDate(new Date(month.getFullYear(), month.getMonth(), 1));
      applyView("month");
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
      applyDate(stepAnchor(effectiveView, anchorDate, dir));
    },
    [effectiveView, anchorDate, applyDate],
  );

  /**
   * One day, whatever the view — `navigationKeys: "day"`.
   *
   * Its own function rather than `stepAnchor(…, "day")` so the range slide and
   * the selection clear stay identical to a range step: the two settings differ
   * in how far the arrows go, and in nothing else.
   */
  const stepDay = useCallback(
    (dir: StepDirection) => {
      setLastStep(dir);
      pendingSlide.current = dir;
      selection.clear();
      setNewId(null);
      applyDate(addDays(startOfLocalDay(anchorDate), dir));
    },
    [anchorDate, applyDate],
  );

  const goToday = useCallback(() => {
    const next = todayAnchor(effectiveView);
    const dir: StepDirection =
      next.getTime() < startOfLocalDay(anchorDate).getTime() ? -1 : 1;
    setLastStep(dir);
    pendingSlide.current = dir;
    applyDate(next);
  }, [effectiveView, anchorDate, applyDate]);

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
    // `projected` so a commit morph plays on the render that lands it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, projected]);

  /* ── onRangeChange ────────────────────────────────────────────────
     Keyed on the range's own numeric bounds, not on the descriptor's
     identity: `resolveView` builds fresh `Date`s every time and a consumer
     refetching on every render would be a worse bug than not firing at all.
     Fires on mount too — the first range is the one you have to fetch. */
  const range = useMemo(() => rangeOfView(view), [view]);

  /* The year view's whole data need: one `DayLoad` per calendar day, counted
     off the same filtered + coloured store list every other surface renders,
     over exactly the visible range. Gated on `isYear` so a week view never
     pays for it, and on `isClient` for the same reason the projection is —
     "today" and a persisted store are both things the server cannot know. */
  const density = useMemo(
    () =>
      (ssr || isClient) && isYear
        ? densityByDay(coloured, {
            start: range.start,
            end: range.end,
            timeZone: g.displayZone,
          })
        : EMPTY_DENSITY,
    [ssr, isClient, isYear, coloured, range, g.displayZone],
  );

  /* "Where am I" — the surface's accessible name and the live-region sentence,
     built once so the two can never drift. A year says its year: reading
     "January 1 to December 31" out loud is 365 days of nothing. */
  const rangeLabel = useMemo(
    () =>
      view.kind === "year"
        ? formatViewTitle(view, g.locale)
        : describeRange(view.days, (d) =>
            d.toLocaleDateString(g.locale, { month: "long", day: "numeric" }),
          ),
    [view, g.locale],
  );
  const rangeCb = useRef(onRangeChange);
  // kept fresh in an effect declared BEFORE the one that reads it, so the
  // mount fire already sees the real callback
  useEffect(() => {
    rangeCb.current = onRangeChange;
  });
  const rangeKey = `${range.start.getTime()}:${range.end.getTime()}`;
  const padBefore =
    typeof rangePadding === "number" ? rangePadding : rangePadding.before;
  const padAfter =
    typeof rangePadding === "number" ? rangePadding : rangePadding.after;
  useEffect(() => {
    rangeCb.current?.(
      addDays(range.start, -padBefore),
      addDays(range.end, padAfter),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rangeKey, padBefore, padAfter]);

  /* ── "where am I now" ─────────────────────────────────────────────
     Every view switch, chevron, `t`, ⌘K jump and controlled prop change ends
     up here — one announcement instead of six call sites, and it can't miss a
     route because it watches the RESULT rather than the intent. Silent on
     mount: a live region that speaks the moment it appears is a page that
     talks over its own load. */
  const lastWhere = useRef<string | null>(null);
  useEffect(() => {
    const key = `${effectiveView}:${rangeKey}`;
    if (lastWhere.current === null) {
      lastWhere.current = key;
      return;
    }
    if (lastWhere.current === key) return;
    lastWhere.current = key;
    announce(announceView(viewLabel(effectiveView), rangeLabel));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveView, rangeKey]);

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

  /* ── committing a PLACEMENT ───────────────────────────────────────
     Every gesture that moves, resizes or re-spans an event lands here, and it
     exists because of a data-loss bug worth spelling out.

     A placement id for a recurring instance is `master#occurrenceStart`.
     `masterIdOf(id)` correctly finds the event in the store — but the VALUE a
     gesture produces is the dragged instance's absolute position, and writing
     that onto the master moves the SERIES START there. Dragging Wednesday's
     standup back to Monday rewrote the series to start on Monday, and every
     occurrence before that simply stopped existing. Moving an event earlier
     deleted history, silently, with no way back but ⌘Z.

     So an absolute write to a master is never correct for an instance. What is
     correct is a DELTA: dragging one occurrence a day later shifts the whole
     series a day later, which is coherent, lossless and undoable.
     `editOccurrence(…, "all")` is exactly that transform (`shiftAll` in
     `lib/recurrence.ts`) and it already existed — it had only ever been wired
     to the panel.

     A non-recurring event takes the same path it always took, byte for byte:
     no expansion, no plan, one `store.update`.

     And it ASKS. A drag on one occurrence is ambiguous — did you mean this
     Wednesday or every Wednesday? — so the commit returns a promise, the
     engine keeps the block welded where you dropped it (a dialog about a drop
     has to describe something still on screen), and the plan is applied once
     you answer. Dismissing declines the drop and the block springs home on
     the same physics Escape uses. */
  /* `null` when no dialog is mounted — see the fallback inside. */
  const askScope = useRecurrenceScope();

  const commitPlacement = useCallback(
    (
      placementId: string,
      patch: CalEventPatch,
      /**
       * What to say once the change actually LANDS. Passed in rather than
       * announced by the caller, because a deferred commit may never land:
       * announcing "moved to Tuesday" at drop time and then letting the user
       * dismiss the dialog tells a screen-reader user the opposite of what
       * happened, and it is the only account of it they get.
       */
      say?: string,
    ): CommitResult => {
      const masterId = masterIdOf(placementId);
      const master = calendarStore.get(masterId);
      const occurrence: Occurrence | undefined = projectedRef.current.all.find(
        (e) => e.id === placementId,
      )?.occurrence;
      /* A patch that moves nothing in time is not ambiguous — the 1–5 colour
         keys reach this function too, and a modal asking which Wednesdays you
         meant to recolour is worse than the thing the modal exists to
         prevent. Colour belongs to the event; it goes straight through. */
      const movesInTime = patch.start !== undefined || patch.end !== undefined;

      /* Taken immediately before each mutation, never once up front: a
         deferred commit mutates after a dialog, and the blocks it has to
         morph from are wherever they are THEN. */
      const snap = () => {
        if (movesInTime)
          pendingMorph.current = captureSnapshot(rootRef.current, true, masterId);
      };

      if (!master || !occurrence || !movesInTime) {
        snap();
        calendarStore.update(masterId, patch);
        if (say) announce(say);
        return;
      }

      const apply = (scope: RecurrenceScope) => {
        const plan = editOccurrence(
          master,
          occurrence,
          patch as CalEventPatch & RecurrenceFields,
          scope,
          { makeId: newEventId },
        );
        applyPlan(calendarStore, plan);
        return plan;
      };

      // No asker mounted (a host rendering the grid without the dialog):
      // fall back to the lossless whole-series shift rather than guessing
      // something destructive.
      if (!askScope) {
        snap();
        apply("all");
        if (say) announce(say);
        return;
      }

      return askScope({ action: "edit", event: master, occurrence }).then(
        (scope) => {
          if (!scope) return false; // dismissed — decline the drop
          // flush before resolving: the engine clears its transform on `true`,
          // so React must already own the block's new position
          let plan: RecurrencePlan | undefined;
          snap();
          flushSync(() => {
            plan = apply(scope);
          });
          /* "This event" and "this and following" both mint a NEW event — a
             detached occurrence, or the second half of a split series. It is
             the one that was just dragged, so it is the one that should be
             selected; without this the panel and the roving index are both
             pointing at a placement id that no longer exists. */
          if (plan?.selectId) {
            selection.setLead(plan.selectId);
            const to = plan.selectId;
            setPanelId((cur) => (cur === placementId ? to : cur));
          }
          if (say) announce(say);
          return true;
        },
      );
    },
    [calendarStore, askScope, announce, selection],
  );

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
        setPanelId(id);
        // the engine only reaches here on a TRUE click — a drag that crossed
        // the threshold never does, which is exactly the semantics a consumer
        // means by "clicked"
        const ev = calendarStore.get(masterIdOf(id));
        if (ev) onEventClick?.(ev, id);
      },
      onCanvasClick: (e) => {
        setNewId(null);
        selection.clear();
        if (onSlotClick && e) {
          const slot = slotAtPointer(e);
          if (slot) onSlotClick(slot);
        }
      },
      commitCreate: (draft) => {
        const id = newEventId();
        calendarStore.add(
          draft.allDay
            ? {
                id,
                title: "",
                ...onDefaultCalendar,
                allDay: true,
                start: dateOnlyAt(view, draft.dayIndex),
                // inclusive last column → exclusive end
                end: dateOnlyAfter(view, draft.endDayIndex ?? draft.dayIndex),
              }
            : {
                id,
                title: "",
                ...onDefaultCalendar,
                ...authoredZone,
                start: instantAt(view, draft.dayIndex, draft.startMin, g.displayZone),
                end: instantAt(view, draft.dayIndex, draft.endMin, g.displayZone),
              },
        );
        setNewId(id);
        announce(
          announceCreated(
            { title: "" },
            whenOf({
              dayIndex: draft.dayIndex,
              endDayIndex: draft.endDayIndex,
              startMin: draft.startMin,
              endMin: draft.endMin,
              allDay: draft.allDay,
            }),
          ),
        );
        return id;
      },
      commitMove: (id, patch) => {
        const ev = calendarStore.get(masterIdOf(id));
        if (!ev || ev.allDay) return;
        const placed = projectedRef.current.timed.find((e) => e.id === id);
        // Duration in WALL-CLOCK minutes off the store copy, re-materialised
        // at the target — never `end - start` in ms. A 1h meeting dragged
        // across a spring-forward boundary is still 1h; elapsed ms would
        // make it 0h or 2h. `instantPlus` steps from the materialised START,
        // so the gap is skipped once rather than swallowed twice, and a
        // cross-midnight event keeps its real length.
        const duration = wallMinutesBetween(ev.start, ev.end, g.displayZone);
        /* ── dragging a SEGMENT moves the whole event ──────────────────
           A cross-midnight event is drawn as one block per day, and the
           engine reports where the block you grabbed landed. Writing that
           absolutely would redefine the event as the segment: drop the 1am
           half of an 11pm–1am meeting anywhere and the meeting would become
           "1am, two hours", losing the evening entirely.

           So a split placement commits a DELTA — the wall-clock distance the
           block travelled, applied to the PLACEMENT's own start (the
           occurrence's, for a series instance, which is what `editOccurrence`
           expects). A single-segment event takes the absolute path it always
           took, byte for byte. */
        const split = placed !== undefined && placed.segment.n > 1;
        const start = split
          ? instantPlus(
              placed.start,
              (patch.dayIndex - placed.dayIndex) * 1440 +
                (patch.startMin - placed.startMin),
              g.displayZone,
            )
          : instantAt(view, patch.dayIndex, patch.startMin, g.displayZone);
        /* RETURNED, not called and dropped — a promise tells the engine
           "keep the block welded, I have to ask first". */
        return commitPlacement(
          id,
          { start, end: instantPlus(start, duration, g.displayZone) },
          announceMoved(
            ev,
            /* Where the EVENT landed, not where the block did: dropping the
               1am half of a split event two hours later moves the meeting to
               1am the *evening before*, and saying "1am Thursday" would be
               the one account of it a screen-reader user gets. */
            whenOf(
              split
                ? (() => {
                    // the event's own start, moved by the same delta
                    const was = minutesOfDate(
                      displayDate(parseInstant(placed!.start), g.displayZone),
                    );
                    const now =
                      was + (patch.startMin - placed!.startMin);
                    return {
                      dayIndex:
                        patch.dayIndex - placed!.segment.i,
                      startMin: now,
                      endMin: now + duration,
                    };
                  })()
                : {
                    dayIndex: patch.dayIndex,
                    startMin: patch.startMin,
                    endMin: patch.startMin + duration,
                  },
            ),
          ),
        );
      },
      commitResize: (id, patch) => {
        // resize never changes the day: reuse the placement's column
        const placed = projectedRef.current.timed.find((e) => e.id === id);
        if (!placed) return;
        /* On a SEGMENT, only the edge that is really the event's edge may be
           written. Midnight is a cut, not a boundary: `event-block` doesn't
           render a handle there, and if one ever did, taking the segment's
           clipped 00:00/24:00 literally would truncate the event to that one
           day. The far edge keeps the placement's own instant. */
        const first = placed.segment.i === 0;
        const last = placed.segment.i === placed.segment.n - 1;
        // For a series instance this becomes "keep the master's start, take
        // this length" — a resize changes how long the meeting is, not when
        // the series began
        return commitPlacement(
          id,
          {
            start: first
              ? instantAt(view, placed.dayIndex, patch.startMin, g.displayZone)
              : placed.start,
            end: last
              ? instantAt(view, placed.dayIndex, patch.endMin, g.displayZone)
              : placed.end,
          },
          // a resize never changes the day, so the day is not what changed and
          // is left out of the sentence
          announceResized(eventOf(id), {
            time: g.formatRange(patch.startMin, patch.endMin),
          }),
        );
      },
      commitSpan: (id, patch) => {
        return commitPlacement(
          id,
          {
            start: dateOnlyAt(view, patch.dayIndex),
            end: dateOnlyAfter(view, patch.endDayIndex),
          },
          announceSpanned(
            eventOf(id),
            whenOf({
              dayIndex: patch.dayIndex,
              endDayIndex: patch.endDayIndex,
              allDay: true,
            }),
          ),
        );
      },
      commitDuplicate: (sourceId, patch) => {
        const src = calendarStore.get(masterIdOf(sourceId));
        const id = newEventId();
        // ⌥-duplicate only fires on a grid block; an all-day chip has no
        // move-drag path into here
        if (!src || src.allDay) return id;
        // same wall-clock duration rule as commitMove
        const duration = wallMinutesBetween(src.start, src.end, g.displayZone);
        /* And the same SEGMENT rule: ⌥-dragging one day of a cross-midnight
           event duplicates the event, so the copy starts where the event
           would have — the block's travel applied to the occurrence's own
           start — not at the grabbed slice's drop point. */
        const placed = projectedRef.current.timed.find((e) => e.id === sourceId);
        const split = placed !== undefined && placed.segment.n > 1;
        const start = split
          ? instantPlus(
              placed.start,
              (patch.dayIndex - placed.dayIndex) * 1440 +
                (patch.startMin - placed.startMin),
              g.displayZone,
            )
          : instantAt(view, patch.dayIndex, patch.startMin, g.displayZone);
        /* ⌥-dragging one occurrence of a series copies THAT occurrence, not
           the series. Without the detach, `...src` carries the master's
           `rrule` and the "duplicate" silently clones every instance —
           anchored, worse, at wherever the pointer let go. The context menu's
           Duplicate has always done this; the drag path never did. */
        const detach = src.rrule
          ? ({ rrule: undefined, exdates: undefined, recurrenceId: undefined } as const)
          : null;
        // `...src` carries the ORIGINAL's authored `timeZone`: a duplicate is
        // the same meeting, and moving it does not move whoever booked it
        calendarStore.add({
          ...src,
          ...detach,
          id,
          start,
          end: instantPlus(start, duration, g.displayZone),
        });
        announce(
          announceDuplicated(
            src,
            // where the COPY starts, not where the grabbed block landed —
            // the same correction commitMove's announcement makes
            whenOf(
              split
                ? (() => {
                    const was = minutesOfDate(
                      displayDate(parseInstant(placed!.start), g.displayZone),
                    );
                    const now = was + (patch.startMin - placed!.startMin);
                    return {
                      dayIndex: patch.dayIndex - placed!.segment.i,
                      startMin: now,
                      endMin: now + duration,
                    };
                  })()
                : {
                    dayIndex: patch.dayIndex,
                    startMin: patch.startMin,
                    endMin: patch.startMin + duration,
                  },
            ),
          ),
        );
        return id;
      },
      // stable per render — the engine reads this every rAF
      getTimedEvents: () => projectedRef.current.timed,
    });

  /* ── history + keyboard layer ─────────────────────────────────────── */

  const history = useHistory(calendarStore, registry);
  /* Announced, and focused. Undo used to leave focus on `<body>` — you pressed
     ⌘Z, an event came back, and the keyboard had nowhere to go. The lead is
     re-focused if it survived; otherwise the surface takes it. */
  const withHistory = (run: () => void, say: string) => () => {
    run();
    announce(say);
    requestAnimationFrame(() => focusEvent(selectedId));
  };
  const undo = withHistory(
    controlled ? (onUndo ?? (() => {})) : history.undo,
    announceUndo(),
  );
  const redo = withHistory(
    controlled ? (onRedo ?? (() => {})) : history.redo,
    announceRedo(),
  );

  /* ── the announcing selection ─────────────────────────────────────
     Delete, duplicate and recolour reach the store through the selection
     handle from four different places — ⌫, ⌘D, 1–5, the context menu — so the
     announcement (and the focus move after a delete) is wrapped around the
     handle ONCE rather than added at each call site and forgotten at a fifth.
     Everything else passes straight through. */
  const speakingSelection = useMemo<KloqSelectionHandle>(
    () => ({
      ...selection,
      remove: (ids) => {
        const requested = ids ? [...ids] : [...selection.ids];

        /* ── a single recurring instance asks which occurrences ────────
           ⌫ on one occurrence of a series went through `selection.remove`,
           which resolves its ids with `store.get(id)` — and a placement id for
           an instance is `master#occurrenceStart`, which the store has never
           heard of. So it resolved to nothing and the keypress silently did
           nothing at all. Handled here, the same way the context menu's
           Delete is, rather than by teaching `resolve` to use `masterIdOf` —
           that alone would turn a silent no-op into a silent whole-series
           delete. (The same defect still mutes ⌘C/⌘X/⌘D on an instance; see
           the report.) */
        if (requested.length === 1) {
          const placed = projectedRef.current.all.find(
            (e) => e.id === requested[0],
          );
          const occurrence = placed?.occurrence;
          const master = placed?.source;
          if (occurrence && master && !master.readOnly && askScope) {
            // computed before the delete, while the reading order still
            // contains the event we are about to remove
            const next = focusAfterRemoval(order, [requested[0]]);
            void askScope({
              action: "delete",
              event: master,
              occurrence,
            }).then((scope) => {
              if (!scope) return;
              applyPlan(
                calendarStore,
                deleteOccurrence(master, occurrence, scope),
              );
              selection.clear();
              announce(announceDeleted([master]));
              requestAnimationFrame(() => focusEvent(next));
            });
            return;
          }
        }

        /* `withoutSegment`, because a cross-midnight event's lead placement is
           `${id}@0` and the store has never heard of it — ⌫ on an 11pm–1am
           event was the same silent no-op the recurring case above documents.
           NOT `masterIdOf`: that would turn ⌫ on one occurrence into a silent
           whole-series delete. */
        const targets = requested
          .map((id) => calendarStore.get(id) ?? calendarStore.get(withoutSegment(id)))
          .filter((e): e is CalEvent => e !== undefined && !e.readOnly);
        if (targets.length === 0) return;
        /* Where focus goes NEXT, computed before the delete: afterwards the
           reading order no longer contains the events we are asking about.
           Deleting used to drop focus on `<body>`. Asked in PLACEMENT ids,
           which is what the reading order is made of. */
        const removedIds = new Set(targets.map((e) => e.id));
        const next = focusAfterRemoval(
          order,
          requested.filter((id) => removedIds.has(withoutSegment(id))),
        );
        selection.remove(ids);
        announce(announceDeleted(targets));
        requestAnimationFrame(() => focusEvent(next));
      },
      recolor: (color) => {
        selection.recolor(color);
        announce(announceColor(selection.selectedEvents(), color));
      },
      duplicate: () => {
        const events = selection.selectedEvents();
        selection.duplicate();
        if (events.length === 1) announce(announceDuplicated(events[0], {}));
        else if (events.length > 1)
          announce(`${events.length} events duplicated`);
      },
    }),
    [selection, order, calendarStore, announce, focusEvent, askScope],
  );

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
        ...onDefaultCalendar,
        ...authoredZone,
        start: instantAt(view, day, start, g.displayZone),
        end: instantAt(view, day, start + DEFAULT_QUICK_ADD_MIN, g.displayZone),
      });
      setNewId(id);
      selection.setLead(id);
      setPanelId(id);
      announce(
        announceCreated(
          { title: "" },
          whenOf({
            dayIndex: day,
            startMin: start,
            endMin: start + DEFAULT_QUICK_ADD_MIN,
          }),
        ),
      );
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
    [view, calendarStore, registry, g, announce, whenOf, onDefaultCalendar],
  );

  /**
   * Promote to / demote from the all-day lane — the keyboard's only route in.
   * A promoted event becomes its start column's whole day; a demoted one
   * lands at the top of the working day (`dayStartMin` clamped to 9am, so a
   * calendar never gets an hour it does not draw).
   */
  const toggleAllDay = useCallback(
    (placed: PlacedEvent, allDay: boolean) => {
      // the PLACEMENT id, not `source.id`: `commitPlacement` needs it to know
      // which occurrence of a series this is
      const id = placed.id;
      if (placed.source.readOnly) return;
      if (allDay) {
        void commitPlacement(
          id,
          {
            allDay: true,
            start: dateOnlyAt(view, placed.dayIndex),
            end: dateOnlyAfter(view, placed.endDayIndex),
          } as CalEventPatch,
          announceAllDay(placed.source, true, {
            day: view.namesLong[placed.dayIndex],
          }),
        );
        return;
      }
      const startMin = g.clampMinutes(DEMOTED_START_MIN);
      const endMin = Math.min(
        g.dayEndMin,
        startMin + Math.max(g.minEventMinutes, DEFAULT_QUICK_ADD_MIN),
      );
      void commitPlacement(
        id,
        {
          allDay: false,
          start: instantAt(view, placed.dayIndex, startMin, g.displayZone),
          end: instantAt(view, placed.dayIndex, endMin, g.displayZone),
        } as CalEventPatch,
        announceAllDay(placed.source, false, {
          day: view.namesLong[placed.dayIndex],
          time: g.formatRange(startMin, endMin),
        }),
      );
    },
    [commitPlacement, view, g, announce],
  );

  /** Double-click on empty grid — quick-create at the snapped slot. */
  /** Snap a pointer position on the canvas to a slot, exactly as drag-create does. */
  const slotAtPointer = useCallback(
    (e: { clientX: number; clientY: number }) => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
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
          // `pxToMinutes` already restores the day-window offset — adding
          // `dayStartMin` again shifted every slot on clipped-day calendars
          snapMinutes(g.pxToMinutes(e.clientY - rect.top), g.snapMinutes),
        ),
      );
      const start = instantAt(view, col, min, g.displayZone);
      return {
        start: new Date(parseInstant(start)),
        end: new Date(parseInstant(instantPlus(start, DEFAULT_QUICK_ADD_MIN, g.displayZone))),
        allDay: false,
      };
    },
    [view, g],
  );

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
    keymap,
    projected: projected.all,
    view,
    selectedId,
    registry,
    select: (id) => {
      setNewId(null);
      selection.setLead(id);
      // an open panel follows the walk; a closed one stays closed
      setPanelId((cur) => (cur !== null ? id : null));
    },
    panelOpen: panelId !== null && panelId === selectedId,
    openPanel: (id) => setPanelId(id),
    clearSelection: () => {
      setNewId(null);
      setPanelId(null);
      selection.clear();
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
        } else if (placed.segment.n > 1) {
          /* The selected block is one DAY of a cross-midnight event, and its
             `startMin`/`endMin` are the clipped day slice — writing them back
             absolutely redefined the event as the slice, silently discarding
             the other side of midnight. Same rules as the drag commits:
             a move applies the DELTA the block travelled to the event's own
             instants, and an edge write only lands on the segment that really
             owns that edge (midnight is a cut, not a boundary). */
          const first = placed.segment.i === 0;
          const last = placed.segment.i === placed.segment.n - 1;
          const startEdgeOnly =
            patch.startMin !== undefined &&
            patch.endMin === undefined &&
            patch.dayIndex === undefined;
          const endEdgeOnly =
            patch.endMin !== undefined &&
            patch.startMin === undefined &&
            patch.dayIndex === undefined;
          if (startEdgeOnly || endEdgeOnly) {
            // an edge nudge on the segment that doesn't own it has nothing
            // real to write
            if (startEdgeOnly && !first) return;
            if (endEdgeOnly && !last) return;
            next.start = startEdgeOnly
              ? instantAt(view, placed.dayIndex, patch.startMin!, g.displayZone)
              : placed.start;
            next.end = endEdgeOnly
              ? instantAt(view, placed.dayIndex, patch.endMin!, g.displayZone)
              : placed.end;
          } else {
            const delta =
              (col - placed.dayIndex) * 1440 +
              ((patch.startMin ?? placed.startMin) - placed.startMin);
            if (delta === 0) return;
            const duration = wallMinutesBetween(
              placed.start,
              placed.end,
              g.displayZone,
            );
            next.start = instantPlus(placed.start, delta, g.displayZone);
            next.end = instantPlus(next.start, duration, g.displayZone);
          }
        } else {
          next.start = instantAt(view, col, patch.startMin ?? placed.startMin, g.displayZone);
          next.end = instantAt(view, col, patch.endMin ?? placed.endMin, g.displayZone);
        }
      }
      /* What the keystroke did, worked out BEFORE the commit and handed to it
         — a nudge on a recurring instance asks the scope question, and a
         sentence announced at keypress time would be describing a change the
         user may still dismiss. `movesInTime` already separates the cases: a
         nudge changes the start, a resize only the end. */
      const col = patch.dayIndex ?? placed.dayIndex;
      const resizeOnly =
        patch.startMin === undefined &&
        patch.endMin !== undefined &&
        patch.dayIndex === undefined;
      const say =
        patch.color !== undefined
          ? announceColor([placed.source], patch.color)
          : !movesInTime
            ? undefined
            : placed.allDay
              ? announceMoved(
                  placed.source,
                  whenOf({
                    dayIndex: col,
                    endDayIndex: patch.endDayIndex ?? placed.endDayIndex,
                    allDay: true,
                  }),
                )
              : resizeOnly
                ? announceResized(placed.source, {
                    time: g.formatRange(placed.startMin, patch.endMin!),
                  })
                : announceMoved(
                    placed.source,
                    /* On a split event, where the EVENT landed rather than
                       where the selected block did — the same correction
                       `commitMove` makes. */
                    whenOf(
                      placed.segment.n > 1
                        ? (() => {
                            const was = minutesOfDate(
                              displayDate(
                                parseInstant(placed.start),
                                g.displayZone,
                              ),
                            );
                            const now =
                              was +
                              ((patch.startMin ?? placed.startMin) -
                                placed.startMin);
                            const duration = wallMinutesBetween(
                              placed.start,
                              placed.end,
                              g.displayZone,
                            );
                            return {
                              dayIndex: col - placed.segment.i,
                              startMin: now,
                              endMin: now + duration,
                            };
                          })()
                        : {
                            dayIndex: col,
                            startMin: patch.startMin ?? placed.startMin,
                            endMin: patch.endMin ?? placed.endMin,
                          },
                    ),
                  );

      /* `id` is a PLACEMENT — for a recurring instance that's
         `master#occurrenceStart`. Routed through `commitPlacement` for the
         same reason the drag path is: an ⌥-arrow nudge on one occurrence that
         wrote its absolute position onto the master destroyed every earlier
         occurrence exactly as a drag did. A colour-only patch never asks. */
      void commitPlacement(id, next, say);
    },
    quickCreate: () => quickCreate(),
    undo,
    redo,
    openCommand: () => setCommandOpen((v) => !v),
    openShortcuts: () => setShortcutsOpen(true),
    stepRange: step,
    stepDay,
    navigationKeys,
    goToday,
    switchView,
    selection: speakingSelection,
  });

  // "Match system appearance" is only honoured while the OS is being watched.
  useEffect(() => watchSystemScheme(), []);

  /** Where the grid opens: 7:30am, or the top of a day range that starts
      later. `minutesToPx` is window-relative, so this is 480px at the 0-24
      default and 0 on a 7am-8pm calendar. */
  const initialScrollTop = () => Math.max(0, g.minutesToPx(7.5 * 60));

  // Swap in persisted events and set the scroll position BEFORE the browser
  // paints, then stagger the blocks in (once).
  useLayoutEffect(() => {
    calendarStore.hydrate();
    const scroll = scrollRef.current;
    // `=== 0` and not unconditional: with `ssr` the pre-paint script has
    // already scrolled here, and the user may have moved since — hydration
    // must not snap them back.
    if (scroll && scroll.scrollTop === 0) scroll.scrollTop = initialScrollTop();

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

  const panelOpen = panelId !== null && panelId === selectedId;

  /** Pointer and Enter selection: opens the panel unless told not to. */
  const select = (
    id: string | null,
    opts?: { isNew?: boolean; open?: boolean },
  ) => {
    setNewId(opts?.isNew ? id : null);
    selection.setLead(id);
    setPanelId(opts?.open === false ? null : id);
  };

  /* What the chrome parts (and a host's `useKloq()`) see. Memoised so
     unrelated state (an open command palette, a fresh drag-create id) does
     not re-render every `useKloq()` consumer. */
  const chrome: KloqChrome = useMemo(
    () => ({
      view,
      viewSetting: effectiveView,
      intentView: viewSetting,
      collapsed: responsiveView.collapsed,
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
      keymap,
    }),
    [
      view,
      effectiveView,
      viewSetting,
      responsiveView.collapsed,
      anchorDate,
      lastStep,
      step,
      goToday,
      switchView,
      jumpToDay,
      applyDate,
      selection,
      calendarStore,
      keymap,
    ],
  );

  return (
    <DesignModeProvider scopeRef={rootRef} globalToggle={globalShortcuts}>
    <AnnounceProvider value={announce}>
    <StoreProvider value={calendarStore}>
    <SelectionProvider value={speakingSelection}>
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

        {/* The two live regions. Mounted once, for the life of the calendar:
            a region created at the same moment its text arrives is a region
            most screen readers never announce. */}
        <LiveRegions politeRef={politeRef} assertiveRef={assertiveRef} />

        {/* The surface is a named landmark AND the programmatic focus target
            of last resort — after a view switch, or a delete that emptied the
            column, focus lands here instead of on `<body>`. `tabIndex={-1}`,
            not 0: it is somewhere focus can be PUT, not an extra tab stop in
            front of the roving event. */}
        <div
          ref={surfaceRef}
          role="region"
          tabIndex={-1}
          suppressHydrationWarning
          aria-label={`${viewLabel(viewSetting)}, ${rangeLabel}`}
          /* No focus ring, deliberately: this is a `tabIndex={-1}` landing pad
             — focus is PUT here after navigation clears the selection, it is
             never tabbed to. A visible ring meant every ←/→ press outlined
             the entire calendar. */
          className="flex min-h-0 flex-1 flex-col outline-none">
          {view.kind === "year" ? (
            <YearView
              view={view}
              weekStartsOn={weekStartsOn}
              density={density}
              onOpenDay={jumpToDay}
              onOpenMonth={openMonth}
            />
          ) : view.kind === "month" ? (
            <MonthView
              view={view}
              events={projected.all}
              selectedId={selectedId}
              registerNode={registerNode}
              onSelect={select}
              onOpenDay={jumpToDay}
              viewSetting={effectiveView}
              onSwitchView={switchView}
              rovingId={rovingId}
              onMoveByDays={(id, days) => {
                const placed = projectedRef.current.all.find(
                  (e) => e.id === id,
                );
                if (!placed || placed.source.readOnly || days === 0) return;
                if (placed.allDay) {
                  // clamp so the whole span stays on the 42-cell grid — the
                  // same rule the lane's span commit lives by
                  const lo = Math.max(
                    -placed.dayIndex,
                    Math.min(view.dayCount - 1 - placed.endDayIndex, days),
                  );
                  if (lo === 0) return;
                  return commitPlacement(
                    id,
                    {
                      start: dateOnlyAt(view, placed.dayIndex + lo),
                      end: dateOnlyAfter(view, placed.endDayIndex + lo),
                    },
                    announceMoved(
                      placed.source,
                      whenOf({
                        dayIndex: placed.dayIndex + lo,
                        endDayIndex: placed.endDayIndex + lo,
                        allDay: true,
                      }),
                    ),
                  );
                }
                /* Timed: shift the event's own instants by whole days —
                   wall-clock, so time-of-day survives a DST boundary, and
                   anchored off the placement so grabbing the tail of a
                   cross-midnight event moves the event, not the tail. */
                const duration = wallMinutesBetween(
                  placed.start,
                  placed.end,
                  g.displayZone,
                );
                const start = instantPlus(
                  placed.start,
                  days * 1440,
                  g.displayZone,
                );
                const ownStartMin = minutesOfDate(
                  displayDate(parseInstant(placed.start), g.displayZone),
                );
                return commitPlacement(
                  id,
                  {
                    start,
                    end: instantPlus(start, duration, g.displayZone),
                  },
                  announceMoved(
                    placed.source,
                    whenOf({
                      dayIndex: placed.dayIndex - placed.segment.i + days,
                      startMin: ownStartMin,
                      endMin: ownStartMin + duration,
                    }),
                  ),
                );
              }}
            />
          ) : view.kind === "agenda" ? (
            <AgendaView
              view={view}
              events={projected.all}
              selectedId={selectedId}
              registerNode={registerNode}
              onSelect={select}
              onOpenDay={jumpToDay}
              viewSetting={effectiveView}
              onSwitchView={switchView}
              rovingId={rovingId}
            />
          ) : (
            <GutterDateProvider value={gutterDate}>
              {/* day headers */}
              <div
                className="relative grid shrink-0 border-b pl-[var(--kloq-gutter-width)]"
                style={{ gridTemplateColumns: `repeat(${view.dayCount}, 1fr)` }}
              >
                {/* The week number lives in the gutter CORNER — the one piece
                    of chrome that is about the range rather than a column, and
                    the only spot on the header row that isn't already a day.
                    The ISO week of the FIRST visible day: an n-day view can
                    straddle two, and the one you are reading from is the one
                    that answers "which week is this". */}
                {/* One corner, two tenants, stacked: the week number (about
                    the range) and the zone labels (about the axis below).
                    The labels are STICKY on purpose — they used to render
                    inside the scrollable gutter, where any real scroll
                    position left the zone columns unlabeled. */}
                <div className="absolute inset-y-0 left-0 flex w-[var(--kloq-gutter-width)] flex-col items-stretch justify-center gap-0.5">
                  {showWeekNumbers && view.days.length > 0 ? (
                    <abbr
                      suppressHydrationWarning
                      title={`ISO week ${isoWeek(view.days[0])}`}
                      className="self-center text-[10px] font-medium uppercase tracking-wide text-muted-foreground/70 no-underline"
                    >
                      W{isoWeek(view.days[0])}
                    </abbr>
                  ) : null}
                  <GutterZoneLabels
                    day={gutterDate}
                    onPress={onTimeZonesClick}
                  />
                </div>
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
                rovingId={rovingId}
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
                    registry={registry}
                    onCanvasPointerDown={onCanvasPointerDown}
                    onCanvasDoubleClick={onCanvasDoubleClick}
                    onEventPointerDown={onEventPointerDown}
                    selectedId={selectedId}
                    workingHours={workingHours}
                    days={view.days}
                    viewSetting={effectiveView}
                    onSwitchView={switchView}
                    onSelect={select}
                    rovingId={rovingId}
                  />
                </div>
                {ssr ? (
                  /* Pre-paint scroll. The layout effect that opens the grid
                     at 7:30am runs at HYDRATION — long after server HTML is
                     on screen — so an SSR'd grid painted at midnight and
                     then snapped to morning, which reads as broken loading.
                     Same idiom as a theme-restore script: parse-blocking,
                     right after the scroller, so the browser never paints
                     the unscrolled state. `currentScript` is null on a
                     dynamic client-side mount, which makes it inert exactly
                     where the layout effect already handles the scroll; the
                     `scrollTop` guard keeps a bfcache restore untouched. */
                  <script
                    dangerouslySetInnerHTML={{
                      __html: `(function(){var s=document.currentScript;if(!s)return;var el=s.previousElementSibling;if(el&&!el.scrollTop)el.scrollTop=${initialScrollTop()};})()`,
                    }}
                  />
                ) : null}
                <JumpToNow scrollRef={scrollRef} todayIndex={view.todayIndex} />
              </div>
            </GutterDateProvider>
          )}
        </div>

        {selectedEvent && panelOpen ? (
          <C.EventPanel
            event={selectedEvent}
            currentUserEmail={currentUserEmail}
            dayNamesLong={view.namesLong}
            dayNamesShort={view.namesShort}
            /* `eventKeyOf`, not the raw placement id: a brand-new event can
               already be SPLIT (an overnight quick-add), and its lead
               placement is `${id}@0` while `newId` is the store id. */
            isNew={newId !== null && eventKeyOf(selectedEvent) === newId}
            getAnchor={(id) => nodeFor(registry, id) ?? null}
            onToggleAllDay={(allDay) => toggleAllDay(selectedEvent, allDay)}
            onEditTime={(startMin, endMin) => {
              /* Minutes are in the event's OWN day (endMin past 1440 = the
                 next day). Anchored off the placement's real start rather
                 than a view column, so it works when only the tail is on
                 screen — and `commitPlacement` still asks the scope
                 question for a series instance. */
              const was = minutesOfDate(
                displayDate(parseInstant(selectedEvent.start), g.displayZone),
              );
              const start = instantPlus(
                selectedEvent.start,
                startMin - was,
                g.displayZone,
              );
              void commitPlacement(
                selectedEvent.id,
                {
                  start,
                  end: instantPlus(start, endMin - startMin, g.displayZone),
                },
                announceResized(selectedEvent.source, {
                  time: g.formatRange(startMin, endMin),
                }),
              );
            }}
            // closing keeps the selection — the block stays held, panel-less
            onClose={() => {
              setNewId(null);
              setPanelId(null);
            }}
            onCancel={() => {
              // Escape on a just-created event throws the draft away; on an
              // existing one it's just a close. Routed through the store so
              // persistence and the onCommit seam see the removal like any
              // other change.
              if (newId !== null && eventKeyOf(selectedEvent) === newId) {
                calendarStore.remove(newId);
                selection.clear();
              }
              setNewId(null);
              setPanelId(null);
            }}
          />
        ) : null}

        <KloqCommandMenu
          keymap={keymap}
          open={commandOpen}
          onOpenChange={setCommandOpen}
          selectedEvent={selectedEvent?.source ?? null}
          selectedOccurrence={selectedEvent?.occurrence ?? null}
          days={view.days}
          namesLong={view.namesLong}
          viewSetting={effectiveView}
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
            setPanelId(e.id);
            requestAnimationFrame(() =>
              requestAnimationFrame(() =>
                registry
                  .get(e.id)
                  ?.scrollIntoView({ block: "center", behavior: "smooth" }),
              ),
            );
          }}
        />
        <ShortcutsOverlay
          open={shortcutsOpen}
          onOpenChange={setShortcutsOpen}
          keymap={keymap}
          onCustomize={onCustomizeKeybinds}
        />

        {dmEnabled ? <DesignModeOverlay /> : null}
        {dmHint ? <DesignModeHint /> : null}
      </div>
    </ChromeProvider>
    </SelectionProvider>
    </StoreProvider>
    </AnnounceProvider>
    </DesignModeProvider>
  );
}
