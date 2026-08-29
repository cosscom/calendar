"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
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
  type Instant,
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
import { validateEventIds } from "../lib/ids";
import { configureStorage, type StorageSetting } from "../lib/storage";
import { PortalContainerProvider } from "../ui/portal-container";

const UNSET = Symbol("unset");
const NO_EVENTS: CalEvent[] = [];
import {
  getDensityState,
  getServerDensityState,
  subscribeDensity,
} from "../lib/density";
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
import type { CommitResult } from "./use-drag-engine";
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
import { useDragEngine } from "./use-drag-engine";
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
import { KEYBOARD_SPRING, KEYBOARD_SPRING_MS, SPRING, SPRING_MS, ms, prefersReducedMotion } from "../lib/springs";
import { MINUTES_PER_DAY } from "../lib/date-math";

/** How a view names itself out loud. */
function viewLabel(view: KloqView): string {
  if (typeof view === "number") return `${view} day view`;
  return `${view[0].toUpperCase()}${view.slice(1)} view`;
}

export interface KloqProps extends KloqConfig {
  /** Your own chrome, rendered above the surface inside the root; it can read view state via `useKloq()`. */
  children?: ReactNode;
  /** Merged onto the root element's classes. The root is `h-full`. */
  className?: string;
  /**
   * The current view — `"day"`, `"week"`, `"month"`, `"agenda"`, `"year"`, or an n-day span (2–14).
   * Controlled when provided: the switcher and ⌘K only request a change through `onViewChange`.
   */
  view?: KloqView;
  /** Uncontrolled starting view; default `"week"`. Ignored when `view` is set. */
  defaultView?: KloqView;
  /** Fired whenever something asks to change the view, controlled or not. */
  onViewChange?: (view: KloqView) => void;
  /** Slot overrides — swap any visual piece while the engine keeps the physics. See slots.ts. */
  components?: Partial<KloqComponents>;
  /** 0 = Sunday … 6 = Saturday; default Monday */
  weekStartsOn?: number;
  /** Anchor date for the view. Controlled when provided, like `view`: navigation only reports via `onDateChange`. */
  date?: Date;
  /** Uncontrolled starting anchor; defaults to today. Ignored when `date` is set. */
  defaultDate?: Date;
  /** Fired whenever something asks to move the anchor date. */
  onDateChange?: (date: Date) => void;
  /** The visible range changed — `[start, end)`. Fires once on mount, then on every view or date change. */
  onRangeChange?: (start: Date, end: Date) => void;
  /** Days to widen the range `onRangeChange` reports; a number pads both ends. Default 0. */
  rangePadding?: number | { before: number; after: number };
  /** Controlled events. Providing this switches the internal store off — pair with `onEventsChange`. */
  events?: CalEvent[];
  /** Fired with the full next event list on every committed change (controlled mode). */
  onEventsChange?: (events: CalEvent[]) => void;
  /** Uncontrolled starting events; default: none. */
  defaultEvents?: CalEvent[];
  /** Uncontrolled persistence: `false` = ephemeral, omit = localStorage, or your own adapter. */
  persistence?: false | PersistenceAdapter;
  /**
   * Everything kloq keeps in localStorage — events, theme, scheme, density,
   * zoom. `false` keeps it all in memory; a string namespaces the keys (per
   * user, per embed); an object sets both. Default: `"kloq"`.
   */
  storage?: StorageSetting;
  /** Optimistic seam — called on every committed change; a rejected promise reverts it. */
  onCommit?: OnCommit;
  /** Figma-style design mode (⌥D). Default on; `{ hint: false }` hides the pill. */
  designMode?: boolean | { hint?: boolean };
  /** Working-hours tint boundaries (default 9–17); `false` disables the tint. */
  workingHours?: WorkingHours | false;
  /** Controlled-mode undo — ⌘Z calls it. Ignored in uncontrolled mode, where history is built in. */
  onUndo?: () => void;
  /** Controlled-mode redo — ⇧⌘Z calls it. Ignored in uncontrolled mode. */
  onRedo?: () => void;
  /**
   * Collapse to a single-day view when the box is too narrow for a multi-column grid. Default on.
   * `view` is never rewritten — the collapse is derived, reported via `onViewChange`, undone on widening.
   */
  responsive?: ResponsiveSetting;
  /** An event was clicked (not dragged). The placement id differs from the event id for a recurring instance. */
  onEventClick?: (event: CalEvent, placementId: string) => void;
  /** Double-click on an event. Fires after `onEventClick`, as the DOM does. */
  onEventDoubleClick?: (event: CalEvent, placementId: string) => void;
  /** An empty slot was clicked, snapped like drag-create; `end` is the default length, not a selection. */
  onSlotClick?: (slot: { start: Date; end: Date; allDay: boolean }) => void;
  /** The selection changed. Fires with every selected event, in reading order. */
  onSelectionChange?: (events: CalEvent[]) => void;
  /** Let ⌘K / ⌘Z / ⌥D fire when focus is outside the calendar. Off by default; other keys are always scoped. */
  globalShortcuts?: boolean;
  /** Who "you" are, as an email. Enables RSVP, per-person conflict detection and `showDeclinedEvents`. */
  currentUserEmail?: string;
  /** ISO 8601 week numbers in the time grid's gutter corner. Off by default; time-grid views only. */
  showWeekNumbers?: boolean;
  /**
   * Draw events you have declined. On by default. With `false` and a `currentUserEmail` marked
   * declined on an event, that event is hidden from every view but stays in the store and ⌘K search.
   */
  showDeclinedEvents?: boolean;
  /** What `←`/`→` move by: the visible range (default) or one day. `PageUp`/`PageDown` always step the range. */
  navigationKeys?: NavigationKeys;
  /** The gutter-corner zone labels were pressed; providing it renders them as a button. The host owns the picker. */
  onTimeZonesClick?: () => void;
  /** Overrides for the remappable keyboard mnemonics (see `lib/keymap.ts`). Unknown ids and unusable keys are ignored. */
  keymap?: Keymap;
  /** "Customize shortcuts…" was pressed in the "?" sheet. Omit and the button isn't rendered. */
  onCustomizeKeybinds?: () => void;
  /**
   * Render the event layer on the server too. Off by default; only hydration-safe when `events` is
   * controlled, `date`/`defaultDate` is supplied and `displayTimeZone` is supplied.
   */
  ssr?: boolean;
}

/** Has `email` declined this event? Only a real `declined` RSVP counts. */
function hasDeclined(e: CalEvent, email: string): boolean {
  const me = findAttendee(e.attendees, email);
  return me !== undefined && attendeeStatus(me) === "declined";
}

// View-switch FLIP: capture geometry before the switch, morph after.

interface Snapshot {
  rects: Map<string, DOMRect>;
  headerRects: DOMRect[];
  /** a commit morph: the blocks around a landed drop make room on a spring */
  commit?: boolean;
  /** master id of the event that landed — it animates itself; only its neighbours morph */
  except?: string;
  at: number;
}

const warned = new Set<string>();
function warnOnce(message: string) {
  if (warned.has(message)) return;
  warned.add(message);
  console.warn(message);
}

// a commit snapshot older than this (scope dialog left open) would glide from stale rects
const SNAPSHOT_TTL_MS = 1500;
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
  if (!root || prefersReducedMotion()) return;
  if (before.commit && performance.now() - before.at > SNAPSHOT_TTL_MS) return;
  const EASE = before.commit ? SPRING : "cubic-bezier(0.2, 0.8, 0.2, 1)";
  const MS = ms(before.commit ? COMMIT_SPRING_MS : 220);
  root.querySelectorAll<HTMLElement>("[data-cal-event]").forEach((el) => {
    // after a commit the landed block has already been animated into place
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
      if (before.commit) return;
      el.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: ms(200),
        easing: "ease-out",
      });
      return;
    }
    const dx = old.left - now.left;
    const dy = old.top - now.top;
    const sw = now.width > 0 ? old.width / now.width : 1;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sw - 1) < 0.01) return;
    el.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scaleX(${sw})`, transformOrigin: "left top" },
        { transform: "none", transformOrigin: "left top" },
      ],
      { duration: MS, easing: EASE },
    );
  });
}

// Range step: a slide, not the view morph — a step swaps the whole event set, so blocks don't correspond.
function playRangeSlide(surface: HTMLElement | null, dir: StepDirection) {
  if (!surface || prefersReducedMotion()) return;
  surface.animate(
    [
      { transform: `translateX(${dir * 12}px)`, opacity: 0.4 },
      { transform: "none", opacity: 1 },
    ],
    { duration: ms(220), easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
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

function nearestOfSeries<T extends { id: string; start: Instant }>(
  all: readonly T[],
  id: string,
  near: number | null,
): T | null {
  const master = masterIdOf(id);
  let best: T | null = null;
  let bestGap = Infinity;
  for (const e of all) {
    if (masterIdOf(e.id) !== master) continue;
    const gap = near === null ? 0 : Math.abs(parseInstant(e.start) - near);
    if (gap < bestGap) {
      best = e;
      bestGap = gap;
    }
  }
  return best;
}

export function CalendarApp({
  weekStartsOn = 1,
  components,
  storage,
  persistence,
  designMode = true,
  workingHours = { start: 9, end: 17 },
  onEventClick,
  globalShortcuts = false,
  hourHeight,
  density,
  zoom,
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
  // a body-level home for portals that still carries the calendar's tokens
  const [portalEl, setPortalEl] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const el = document.createElement("div");
    el.setAttribute("data-kloq-root", "");
    el.setAttribute("data-kloq-portal", "");
    document.body.appendChild(el);
    setPortalEl(el);
    return () => {
      el.remove();
    };
  }, []);
  // during render, not an effect: children hydrate theme/density in their own layout effects, which run first
  const storageSeen = useRef<StorageSetting | symbol>(UNSET);
  if (storageSeen.current !== storage) {
    storageSeen.current = storage;
    configureStorage(storage);
  }
  // memo keyed on primitives (and timeZones by content) so an inlined array doesn't rebuild settings
  const zonesKey = timeZones
    ? timeZones
        .map((z) => (typeof z === "string" ? z : `${z.timeZone}|${z.label ?? ""}`))
        .join(",")
    : "";
  // the live density/zoom store (toolbar controls) fills in whatever the props leave open
  const live = useSyncExternalStore(
    subscribeDensity,
    getDensityState,
    getServerDensityState,
  );
  const settings = useMemo(
    () =>
      createSettings({
        hourHeight,
        density: density ?? live.density,
        zoom: zoom ?? live.zoom,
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
      density ?? live.density,
      zoom ?? live.zoom,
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
    <PortalContainerProvider value={portalEl}>
    <SettingsProvider value={settings}>
      <SlotsProvider value={slots}>
        {/* above CalendarAppInner because it calls `useRecurrenceScope()` itself */}
        <RecurrenceScopeProvider>
          <CalendarAppInner
            weekStartsOn={weekStartsOn}
            designMode={designMode}
            workingHours={workingHours}
            globalShortcuts={globalShortcuts}
            persistence={storage === false && persistence === undefined ? false : persistence}
            {...storeProps}
          />
        </RecurrenceScopeProvider>
      </SlotsProvider>
    </SettingsProvider>
    </PortalContainerProvider>
  );
}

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
  // only stamp an authoring zone when the host asked for a display zone; else it's a machine-dependent claim
  const authoredZone = g.hasDisplayZone
    ? ({ timeZone: g.timeZone } as const)
    : undefined;
  const dmEnabled = designMode !== false;
  const dmHint =
    dmEnabled && (designMode === true || designMode.hint !== false);
  const controlled = eventsProp !== undefined;

  // seam object is stable; its fields track the latest props
  const seam = useRef<{
    onCommit?: OnCommit;
    onReverted?: (ids: string[]) => void;
  }>({}).current;

  const internalRef = useRef<InternalStore | null>(null);
  if (!controlled && internalRef.current === null) {
    internalRef.current = new InternalStore(
      defaultEvents ?? NO_EVENTS,
      persistence === false ? false : (persistence ?? localStorageAdapter()),
      seam,
    );
  }
  // memoised: a per-render facade would resubscribe `useSyncExternalStore` every host render
  const calendarStore = useMemo(
    () =>
      controlled
        ? controlledStore(eventsProp!, onEventsChange ?? (() => {}), seam)
        : internalRef.current!,
    [controlled, eventsProp, onEventsChange, seam],
  );
  const events = useStoreEvents(calendarStore);
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    for (const m of validateEventIds(events)) warnOnce(m);
  }, [events]);
  // the most recent drag-created event — the panel autofocuses its title only for this one
  const [newId, setNewId] = useState<string | null>(null);
  // the panel is not the selection: it shows only while `panelId` is also the selection lead
  const [panelId, setPanelId] = useState<string | null>(null);
  const lastSelectedStart = useRef<number | null>(null);

  // view + anchor date: controlled when the prop is present
  const viewControlled = viewProp !== undefined;
  const [viewState, setViewState] = useState<KloqView>(defaultView ?? "week");
  const viewSetting = viewControlled ? viewProp : viewState;

  // responsive collapse: `viewSetting` is the intent, `effectiveView` is what renders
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
  // the uncontrolled anchor starts on the display zone's today, not the browser's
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
        // decides which column is "today"
        timeZone: g.displayZone,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [effectiveView, weekStartsOn, dateKey, g.locale, g.displayZone],
  );
  const isTimeGrid = isTimeGridView(view.kind);

  // a second zone reads ONE day's offsets — today's if visible, else the first (DST can differ by day)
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

  // the event layer waits one render: placement depends on today + localStorage, unknowable on the server
  const isClient = useIsClient();
  const { accounts, sources } = useCalendarSources();
  // both filters return their input untouched when nothing is hidden, so nothing downstream re-projects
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
  // spread into create paths; an explicit `undefined` key would persist as null
  const onDefaultCalendar = useMemo(
    () =>
      newEventCalendar ? ({ calendarId: newEventCalendar } as const) : undefined,
    [newEventCalendar],
  );
  // calendar colour is folded onto a derived copy so an inheriting event never stores a colour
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
  // a year view is not projected (365 columns for one integer per day); it aggregates off the store
  const isYear = view.kind === "year";
  const projected = useMemo(
    () =>
      (ssr || isClient) && !isYear
        ?
          projectEvents(coloured, view, {
            dayStartMin: g.dayStartMin,
            dayEndMin: g.dayEndMin,
            timeZone: g.displayZone,
          })
        : EMPTY_PROJECTION,
    [coloured, view, ssr, isClient, isYear, g.dayStartMin, g.dayEndMin, g.displayZone],
  );

  // everything below the app bar — the element a range step slides
  const surfaceRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const draftRef = useRef<HTMLDivElement>(null);
  const laneRef = useRef<HTMLDivElement>(null);
  const laneDraftRef = useRef<HTMLDivElement>(null);
  const registry = useRef(new Map<string, HTMLElement>()).current;

  const selection = useSelectionController({
    store: calendarStore,
    view,
    projected: projected.all,
    registry,
  });
  const selectionSeen = useRef<readonly string[] | null>(null);
  useEffect(() => {
    if (selectionSeen.current === selection.ids) return;
    const first = selectionSeen.current === null;
    selectionSeen.current = selection.ids;
    if (first && selection.ids.length === 0) return;
    const seen = new Set<string>();
    const events: CalEvent[] = [];
    for (const id of selection.ids) {
      const ev = calendarStore.get(masterIdOf(id));
      if (ev && !seen.has(ev.id)) {
        seen.add(ev.id);
        events.push(ev);
      }
    }
    onSelectionChange?.(events);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection.ids]);
  const selectedId = selection.lead;
  const pendingMorph = useRef<Snapshot | null>(null);

  // announcements happen on commit, never per frame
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

  // roving tabindex: one event carries `tabIndex={0}`, the selection lead — see `lib/roving.ts`
  const order = useMemo(() => selectionOrder(projected.all), [projected.all]);
  const rovingId = rovingTarget(order, selectedId);

  // move focus to an event, or the surface; guarded so it never steals focus from the host or the panel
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
      // `preventScroll`: the keyboard layer already scrolls smoothly; focus scroll would jump first
      (node ?? surfaceRef.current)?.focus({ preventScroll: true });
    },
    [registry],
  );

  // focus follows the roving index
  const lastRoving = useRef<string | null>(null);
  useEffect(() => {
    if (rovingId === lastRoving.current) return;
    lastRoving.current = rovingId;
    if (!rovingId || selectedId !== rovingId) return;
    focusEvent(rovingId);
  }, [rovingId, selectedId, focusEvent]);

  // selection size is announced, not identity — the focused block's name already says which
  const lastCount = useRef(selection.count);
  useEffect(() => {
    if (selection.count === lastCount.current) return;
    const previous = lastCount.current;
    lastCount.current = selection.count;
    if (selection.count > 1 || (previous > 1 && selection.count === 0))
      announce(announceSelection(selection.count));
  }, [selection.count, announce]);

  // optimistic revert, called pre-revert so the block can FLIP back and then shake
  const handleReverted = (ids: string[]) => {
    // assertive: with reduced motion the shake is gone and this is the only signal
    announce(
      announceReverted(ids.map((id) => eventOf(id))),
      "assertive",
    );
    if (prefersReducedMotion()) return;
    // keyed by placement id (one event, many nodes); `preLead` covers ids changed by the revert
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
              { duration: ms(260), easing: "ease-out" },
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
            { duration: SPRING_MS, easing: SPRING },
          );
          anim.onfinish = shake;
        }
      }),
    );
  };
  // mirrored into the seam post-render, never during it (abandoned concurrent renders)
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
      // selection is gone, so focus would land on <body>; the surface takes it instead
      requestAnimationFrame(() => focusEvent(null));
    },
    [viewSetting, applyView, focusEvent],
  );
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
      applyDate(new Date(month.getFullYear(), month.getMonth(), 1));
      applyView("month");
    },
    [applyDate, applyView],
  );

  // `lastStep` is state because the nav reads it during render to pick its title's slide direction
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

  // one day, whatever the view — `navigationKeys: "day"`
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

  const range = useMemo(() => rangeOfView(view), [view]);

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

  // the surface's accessible name and the live-region sentence, built once so they can't drift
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
  // declared BEFORE the effect that reads it, so the mount fire sees the real callback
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

  // one "where am I" announcement watching the result, not the six call sites; silent on mount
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

  // Every move/resize/span commit lands in `commitPlacement`. An absolute write onto a recurring
  // master moves the SERIES START and silently deletes earlier occurrences — so instances go
  // through `editOccurrence` (a delta), and a promise keeps the block welded until the scope is answered.
  const askScope = useRecurrenceScope();

  const commitPlacement = useCallback(
    (
      placementId: string,
      patch: CalEventPatch,
      // announced only once the change lands — a deferred commit may be dismissed
      say?: string,
    ): CommitResult => {
      const masterId = masterIdOf(placementId);
      const master = calendarStore.get(masterId);
      const occurrence: Occurrence | undefined = projectedRef.current.all.find(
        (e) => e.id === placementId,
      )?.occurrence;
      // a colour-only patch is not ambiguous and never asks
      const movesInTime = patch.start !== undefined || patch.end !== undefined;

      // snapshot immediately before each mutation: a deferred commit morphs from wherever blocks are THEN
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
          { makeId: g.makeId },
        );
        applyPlan(calendarStore, plan);
        return plan;
      };

      // no asker mounted: fall back to the lossless whole-series shift
      if (!askScope) {
        snap();
        apply("all");
        if (say) announce(say);
        return;
      }

      return askScope({ action: "edit", event: master, occurrence }).then(
        (scope) => {
          if (!scope) return false;
          // flush before resolving: the engine clears its transform on `true`
          let plan: RecurrencePlan | undefined;
          snap();
          flushSync(() => {
            plan = apply(scope);
          });
          // "this" / "this and following" mint a new event; select it or the panel points at a dead id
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

  const { onCanvasPointerDown, onEventPointerDown, onLanePointerDown, flashEdges } =
    useDragEngine({
      view,
      settings: g,
      scrollRef,
      canvasRef,
      draftRef,
      laneRef,
      laneDraftRef,
      openEditor: (id) => {
        setNewId((cur) => (cur === id ? cur : null));
        selection.setLead(id);
        setPanelId(id);
        // the engine only reaches here on a true click, never a drag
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
        const id = g.makeId();
        calendarStore.add(
          draft.allDay
            ? {
                id,
                title: "",
                ...onDefaultCalendar,
                allDay: true,
                start: dateOnlyAt(view, draft.dayIndex),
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
        // wall-clock duration, never `end - start` ms: a 1h meeting across a DST change stays 1h
        const duration = wallMinutesBetween(ev.start, ev.end, g.displayZone);
        // a cross-midnight segment commits a DELTA from its own start, or the event becomes the segment
        const split = placed !== undefined && placed.segment.n > 1;
        const start = split
          ? instantPlus(
              placed.start,
              (patch.dayIndex - placed.dayIndex) * MINUTES_PER_DAY +
                (patch.startMin - placed.startMin),
              g.displayZone,
            )
          : instantAt(view, patch.dayIndex, patch.startMin, g.displayZone);
        // returned: a promise tells the engine to keep the block welded until the scope is answered
        return commitPlacement(
          id,
          { start, end: instantPlus(start, duration, g.displayZone) },
          announceMoved(
            ev,
            // where the EVENT landed, not where the grabbed segment did
            whenOf(
              split
                ? (() => {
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
        const placed = projectedRef.current.timed.find((e) => e.id === id);
        if (!placed) return;
        // on a segment only the edge that is really the event's edge may be written; midnight is a cut
        const first = placed.segment.i === 0;
        const last = placed.segment.i === placed.segment.n - 1;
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
        const id = g.makeId();
        if (!src || src.allDay) return id;
        const duration = wallMinutesBetween(src.start, src.end, g.displayZone);
        // same segment rule as commitMove: the copy starts where the event would have
        const placed = projectedRef.current.timed.find((e) => e.id === sourceId);
        const split = placed !== undefined && placed.segment.n > 1;
        const start = split
          ? instantPlus(
              placed.start,
              (patch.dayIndex - placed.dayIndex) * MINUTES_PER_DAY +
                (patch.startMin - placed.startMin),
              g.displayZone,
            )
          : instantAt(view, patch.dayIndex, patch.startMin, g.displayZone);
        // copy THAT occurrence, not the series: `...src` would carry the master's `rrule`
        const detach = src.rrule
          ? ({ rrule: undefined, exdates: undefined, recurrenceId: undefined } as const)
          : null;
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
            // where the COPY starts, not where the grabbed block landed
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
      getTimedEvents: () => projectedRef.current.timed,
    });

  const history = useHistory(calendarStore, registry);
  // announce, then re-focus the lead if it survived, else the surface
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

  // announcement + post-delete focus wrapped around the selection handle once, not at each call site
  const speakingSelection = useMemo<KloqSelectionHandle>(
    () => ({
      ...selection,
      remove: (ids) => {
        const requested = ids ? [...ids] : [...selection.ids];

        // a single recurring instance asks which occurrences; `masterIdOf` here would delete the whole series
        if (requested.length === 1) {
          const placed = projectedRef.current.all.find(
            (e) => e.id === requested[0],
          );
          const occurrence = placed?.occurrence;
          const master = placed?.source;
          if (occurrence && master && !master.readOnly && askScope) {
            // computed before the delete, while the reading order still contains it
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

        // `withoutSegment` (a split lead is `${id}@0`), NOT `masterIdOf` — that would delete a whole series
        const targets = requested
          .map((id) => calendarStore.get(id) ?? calendarStore.get(withoutSegment(id)))
          .filter((e): e is CalEvent => e !== undefined && !e.readOnly);
        if (targets.length === 0) return;
        // next focus target, computed before the delete in placement ids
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
      // the display zone's next whole hour, clamped into the configured day range
      const start =
        startMin ??
        Math.max(
          g.dayStartMin,
          Math.min(
            (g.displayNow().getHours() + 1) * 60,
            g.dayEndMin - DEFAULT_QUICK_ADD_MIN,
          ),
        );
      const id = g.makeId();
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
          if (!prefersReducedMotion())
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

  // promote to / demote from the all-day lane — the keyboard's only route in
  const toggleAllDay = useCallback(
    (placed: PlacedEvent, allDay: boolean) => {
      // the placement id, not `source.id`: `commitPlacement` needs the occurrence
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

  // snap a pointer position on the canvas to a slot, exactly as drag-create does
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
          // `pxToMinutes` already restores the day-window offset; don't add `dayStartMin` again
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
    flashEdges,
    projected: projected.all,
    view,
    selectedId,
    registry,
    select: (id) => {
      setNewId(null);
      selection.setLead(id);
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
      // the keyboard patch is partial column space; reconstitute it against the full placement
      const placed = projected.all.find((e) => e.id === id);
      if (!placed || placed.readOnly) return;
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
          // one day of a cross-midnight event: same delta/edge rules as the drag commits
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
              (col - placed.dayIndex) * MINUTES_PER_DAY +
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
      // the announcement is handed to the commit, which may be deferred behind the scope dialog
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
                    // on a split event, where the EVENT landed, not the selected block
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

  useEffect(() => watchSystemScheme(), []);

  // where the grid opens: 7:30am, or the top of a day range that starts later
  const initialScrollTop = () => Math.max(0, g.minutesToPx(7.5 * 60));

  useLayoutEffect(() => {
    calendarStore.hydrate();
    const scroll = scrollRef.current;
    // `=== 0`: with `ssr` the pre-paint script already scrolled, and hydration must not snap the user back
    if (scroll && scroll.scrollTop === 0) scroll.scrollTop = initialScrollTop();

    if (prefersReducedMotion()) return;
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
          duration: ms(260),
          delay: i * 20,
          easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
          fill: "backwards",
        },
      );
    });
  }, []);

  // returning to a time grid remounts the scroller at 0 (midnight)
  useLayoutEffect(() => {
    const scroll = scrollRef.current;
    if (scroll && scroll.scrollTop === 0) scroll.scrollTop = initialScrollTop();
  }, [isTimeGrid]);

  // A rule edit can rename the occurrence under the panel (`id` → `id#instant`
  // when an event starts repeating) or drop it entirely (weekly → monthly).
  // Stay on the same series instead of losing the panel mid-edit.
  const exactSelected = selectedId
    ? (projected.all.find((e) => e.id === selectedId) ?? null)
    : null;
  const selectedEvent =
    exactSelected ??
    (selectedId
      ? nearestOfSeries(projected.all, selectedId, lastSelectedStart.current)
      : null);
  if (selectedEvent) lastSelectedStart.current = parseInstant(selectedEvent.start);

  const followedId = selectedEvent && selectedEvent.id !== selectedId ? selectedEvent.id : null;
  useEffect(() => {
    if (!followedId) return;
    selection.setLead(followedId);
    setPanelId((id) => (id === selectedId ? followedId : id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [followedId]);

  const panelOpen = panelId !== null && panelId === selectedId;

  // pointer and Enter selection: opens the panel unless told not to
  const select = (
    id: string | null,
    opts?: { isNew?: boolean; open?: boolean },
  ) => {
    setNewId(opts?.isNew ? id : null);
    selection.setLead(id);
    setPanelId(opts?.open === false ? null : id);
  };

  // what the chrome parts and `useKloq()` see; memoised so unrelated state doesn't re-render consumers
  const chrome: KloqChrome = useMemo(
    () => ({
      view,
      viewSetting: effectiveView,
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
      {/* `h-full`, never `h-dvh`: the component fills whatever box the host gives it */}
      <div
        ref={rootRef}
        data-kloq-root
        onDoubleClick={(e) => {
          if (!onEventDoubleClick) return;
          const el = (e.target as Element).closest<HTMLElement>("[data-cal-event]");
          const id = el?.dataset.calEvent;
          if (!id) return;
          const ev = calendarStore.get(masterIdOf(id));
          if (ev) onEventDoubleClick(ev, id);
        }}
        className={cn("flex h-full flex-col overflow-hidden", className)}
        style={
          {
            "--kloq-hour-height": `${g.hourHeight}px`,
            "--kloq-gutter-width": `${gutterWidth}px`,
          } as React.CSSProperties
        }
      >
        {children}

        <LiveRegions politeRef={politeRef} assertiveRef={assertiveRef} />

        {/* the focus target of last resort; `tabIndex={-1}` so it is not an extra tab stop */}
        <div
          ref={surfaceRef}
          role="region"
          tabIndex={-1}
          suppressHydrationWarning
          aria-label={`${viewLabel(viewSetting)}, ${rangeLabel}`}
          /* no focus ring: a landing pad, never tabbed to */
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
                  // clamp so the whole span stays on the 42-cell grid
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
                // timed: shift the event's own instants by whole wall-clock days, anchored off the placement
                const duration = wallMinutesBetween(
                  placed.start,
                  placed.end,
                  g.displayZone,
                );
                const start = instantPlus(
                  placed.start,
                  days * MINUTES_PER_DAY,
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
              <div
                className="relative grid shrink-0 border-b pl-[var(--kloq-gutter-width)]"
                style={{ gridTemplateColumns: `repeat(${view.dayCount}, 1fr)` }}
              >
                {/* gutter corner: the ISO week of the first visible day, and the sticky zone labels */}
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
                  data-cal-scroll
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
                  /* pre-paint scroll: the layout effect runs at hydration, after SSR HTML painted at midnight */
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
            onSelectOccurrence={(id, date) => {
              const day = startOfLocalDay(date).getTime();
              if (!view.days.some((d) => startOfLocalDay(d).getTime() === day))
                applyDate(date);
              selection.setLead(id);
              setPanelId(id);
            }}
            currentUserEmail={currentUserEmail}
            dayNamesLong={view.namesLong}
            dayNamesShort={view.namesShort}
            /* `eventKeyOf`: a new event can already be split, with lead placement `${id}@0` */
            isNew={newId !== null && eventKeyOf(selectedEvent) === newId}
            getAnchor={(id) => nodeFor(registry, id) ?? null}
            onToggleAllDay={(allDay) => toggleAllDay(selectedEvent, allDay)}
            onEditTime={(startMin, endMin) => {
              // minutes are in the event's OWN day (endMin past 1440 = next day), anchored off its real start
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
            onClose={() => {
              setNewId(null);
              setPanelId(null);
            }}
            onCancel={() => {
              // Escape on a just-created event throws the draft away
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
          /* search reads the whole store, not the visible projection */
          events={events}
          onStepRange={step}
          defaultDurationMin={DEFAULT_QUICK_ADD_MIN}
          onSelectEvent={(e) => {
            pendingMorph.current = captureSnapshot(rootRef.current);
            setNewId(null);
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
