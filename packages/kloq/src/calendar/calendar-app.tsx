"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { EASE_OUT, prefersReducedMotion } from "../lib/springs";
import { flushSync } from "react-dom";
import {
  type OnCommit,
  type PersistenceAdapter,
} from "../lib/calendar-store";
import { getScheme, themeTransition, watchSystemScheme } from "../lib/themes";
import { useLatest } from "../lib/use-latest";
import { StoreProvider } from "./store-context";
import {
  displayDate,
  instantPlus,
  minutesOfDate,
  parseInstant,
  startOfLocalDay,
  type CalEvent,
  type KloqView,
} from "../lib/calendar-types";
import { viewKind } from "../lib/view";
import { capabilitiesOf } from "./view-registry";
import { createSettings, type KloqConfig } from "../lib/calendar-config";
import type { KloqMessages } from "../lib/i18n";
import { configureStorage, type StorageSetting } from "../lib/storage";
import { PortalContainerProvider, usePortalContainer } from "../lib/portal-container";

const UNSET = Symbol("unset");
import {
  getDensityState,
  getServerDensityState,
  subscribeDensity,
} from "../lib/density";
import { SettingsProvider, useKloqSettings } from "./settings-context";
import { ChromeProvider, type KloqChrome } from "./chrome-context";
import { AppProvider, type KloqApp } from "./app-context";
import {
  PLUGIN,
  resolvePlugins,
  type KloqPlugin,
  type KloqViewContext,
  type PluginViewKind,
} from "./plugin";
import { type NavigationKeys } from "../lib/navigation";
import type { Keymap } from "../lib/keymap";
import { densityByDay, type DayLoad } from "../lib/year-grid";
import { attendeeStatus, findAttendee } from "../lib/attendees";
import { projectEvents, type Projection } from "../lib/projection";
import {
  applyPlan,
  deleteOccurrence,
  masterIdOf,
  withoutSegment,
  nodeFor,
} from "../lib/recurrence";
import {
  SelectionProvider,
  useSelectionController,
  type KloqSelectionHandle,
} from "./use-selection";
import { captureSnapshot } from "./view-morph";
import { useViewNavigation, useViewTransitions, viewLabel } from "./use-view-navigation";
import { usePlacementCommits } from "./use-placement-commits";
import { useEventStore } from "./use-event-store";
import { useRevertAnimation } from "./use-revert-animation";
import { useQuickCreate } from "./use-quick-create";
import { useFocusFollow } from "./use-focus-follow";
import { useGridMount } from "./use-grid-mount";
import { effectiveView as resolveEffectiveView, type ResponsiveSetting } from "../lib/responsive";
import {
  filterVisibleEvents,
  resolveDefaultCalendar,
  resolveEventColor,
  useCalendarSources,
} from "../lib/calendar-sources";
import { useIsClient } from "../lib/use-is-client";
import { AllDayLane, AllDayLaneFrame } from "./all-day-lane";
import { useCalendarKeys } from "./use-calendar-keys";
import { useRecurrenceScope } from "./recurrence-scope-context";
import { useHistory } from "./use-history";
import {
  CORE_COMPONENTS,
  SlotsProvider,
  useSlots,
  type KloqComponents,
  type KloqSlots,
} from "./slots";
import { GutterDateProvider, gutterDateFor } from "./time-gutter";
import { createConstraints, type KloqConstraints } from "../lib/constraints";
import { ConstraintsProvider } from "./constraints-context";
import { DayShadeProvider, type ShadeDay } from "./day-shade-context";
import { GUTTER_WIDTH, multiZoneGutterWidth } from "./multi-tz-gutter";
import { DEFAULT_WORKING_HOURS, type WorkingHours } from "./time-shade";
import { useDragEngine } from "./use-drag-engine";
import { WeekGrid, WeekGridFrame } from "./week-grid";
import { DayHeaderRow, PageCopy, PagePlaceholder } from "./page-copy";
import { TimeGridPager } from "./time-grid-pager";
import { byResourceId, type Lane, type LaneAdapter } from "../lib/lane";
import { resolveWindow, type TimelineWindowConfig } from "../lib/timeline-window";
import { projectTimeline } from "../lib/timeline-projection";
import { panelPlacement } from "../lib/panel-placement";
import { cn } from "../lib/utils";
import { AnnounceProvider, LiveRegions, useAnnouncer } from "./live-region";
import {
  announceColor,
  announceDeleted,
  announceDuplicated,
  announceDuplicatedMany,
  announceRedo,
  announceResized,
  announceUndo,
  type WhenRef,
} from "../lib/announce";
import { fullDate } from "../lib/event-text";
import { firstOpenSlot, stepOpenSlot, type GridSlot, type SlotStepKey } from "./grid-slot";
import { focusAfterRemoval, rovingTarget } from "../lib/roving";
import { eventKeyOf, selectionOrder } from "../lib/selection";
import type React from "react";

/** How a view names itself out loud. */
export interface KloqProps extends KloqConfig {
  /** Your own chrome, rendered above the surface inside the root; it can read view state via `useKloq()`. */
  children?: ReactNode;
  /** Merged onto the root element's classes. The root is `h-full`. */
  className?: string;
  /**
   * Scope a theme to this calendar: stamps `data-kloq-theme` on the root and its
   * portal container, nothing else. Omit to follow the page (`setTheme` / `<html>`).
   */
  theme?: string;
  /** Pin this calendar's colour scheme regardless of the page's `.dark`. Omit to follow the page. */
  scheme?: "light" | "dark";
  /**
   * The current view — `"day"`, `"week"`, `"workweek"`, `"month"`, `"agenda"`, `"year"`, or an n-day span (2–14).
   * Controlled when provided: the switcher and ⌘K only request a change through `onViewChange`.
   */
  view?: KloqView;
  /** Uncontrolled starting view; default `"week"`. Ignored when `view` is set. */
  defaultView?: KloqView;
  /** Fired whenever something asks to change the view, controlled or not. */
  onViewChange?: (view: KloqView) => void;
  /** Slot overrides — swap any visual piece while the engine keeps the physics. See slots.ts. */
  components?: Partial<KloqComponents>;
  /**
   * The optional pieces to mount: extra views, the event panel, ⌘K, right-click menus, design mode.
   * The core alone is the time grid. Pass a stable array — a module-level constant, or memoised.
   */
  plugins?: readonly KloqPlugin[];
  /** 0 = Sunday … 6 = Saturday; default Monday */
  weekStartsOn?: number;
  /** Anchor date for the view. Controlled when provided, like `view`: navigation only reports via `onDateChange`. */
  date?: Date;
  /** Uncontrolled starting anchor; defaults to today. Ignored when `date` is set. */
  defaultDate?: Date;
  /** Fired whenever something asks to move the anchor date. */
  onDateChange?: (date: Date) => void;
  /**
   * The range to fetch changed — `[start, end)`, the visible days widened by `rangePadding`. Day and week
   * views widen by at least one page either side, which a swipe shows. `visible` is the days on screen
   * alone. Fires once on mount, then on every view or date change.
   */
  onRangeChange?: (start: Date, end: Date, visible: { start: Date; end: Date }) => void;
  /** Days to widen the range `onRangeChange` reports; a number pads both ends. Default 0, and never less than a page in day and week views. */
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
  /** Figma-style design mode (⌥D), when its plugin is mounted. Default on; `{ hint: false }` hides the pill. */
  designMode?: boolean | { hint?: boolean };
  /**
   * ⌘K. `false` removes the binding and the menu — the key is left untouched for the host's
   * own palette. `{ commands }` narrows the built-ins to the listed ids: spread
   * `BUILT_IN_COMMANDS` and filter. Registered commands always render, and registering a
   * built-in's id replaces that built-in. Default on, all built-ins.
   */
  commandPalette?: boolean | { commands?: readonly string[] };
  /** Working-hours tint boundaries (default 9–17); `false` disables the tint. */
  workingHours?: WorkingHours | false;
  /** Return `true` to tint a day's whole column. Paint only: gestures inside it still work. */
  shadeDay?: ShadeDay;
  /**
   * What the grid refuses: date bounds (`minDate`/`maxDate`), a per-slot refusal
   * (`isSlotDisabled`) and a per-event drop veto (`canDrop`). Refused time is hatched,
   * and every gesture honours it — drag, resize, keyboard, quick create, ⌥-duplicate.
   * Only gestures are constrained: events already in refused time render and stay put.
   */
  constraints?: KloqConstraints;
  /** Controlled-mode undo — ⌘Z calls it. Ignored in uncontrolled mode, where history is built in. */
  onUndo?: () => void;
  /** Controlled-mode redo — ⇧⌘Z calls it. Ignored in uncontrolled mode. */
  onRedo?: () => void;
  /**
   * Collapse to a single-day view when the box is too narrow for a multi-column grid. Default on.
   * `view` is never rewritten — the collapse is derived, reported via `onViewChange`, undone on widening.
   */
  responsive?: ResponsiveSetting;
  /** An event was clicked or opened from the keyboard (not dragged). The placement id differs from the event id for a recurring instance. */
  onEventClick?: (event: CalEvent, placementId: string) => void;
  /** Double-click on an event. Fires after `onEventClick`, as the DOM does. */
  onEventDoubleClick?: (event: CalEvent, placementId: string) => void;
  /**
   * An empty slot was clicked: the snap cell under the pointer, `defaultEventMinutes` long. `end` is
   * that default length, not a selection. Not called for a slot `constraints` refuse.
   */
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
   * The all-day lane above the time grid. `false` leaves it out of the day, week and n-day views:
   * all-day events are not drawn there, and nothing can be made or dropped all-day. Default on.
   */
  allDayLane?: boolean;
  /**
   * Draw events you have declined. On by default. With `false` and a `currentUserEmail` marked
   * declined on an event, that event is hidden from every view but stays in the store and ⌘K search.
   */
  showDeclinedEvents?: boolean;
  /** What `←`/`→` move by: the visible range (default) or one day. `PageUp`/`PageDown` always step the range. */
  navigationKeys?: NavigationKeys;
  /** Swipe or scroll sideways into the neighbouring range on time grids. On by default. */
  paging?: boolean;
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
  /** Rows for `view="timeline"`, which needs the timeline plugin. Ignored by every other view. Empty by default — nothing renders without lanes. */
  lanes?: readonly Lane[];
  /** How an event maps onto a lane. Defaults to `byResourceId()`, reading `event.resourceId`. */
  laneAdapter?: LaneAdapter;
  /**
   * The timeline's visible span and slot size. Pass both `start` and `end` to
   * control the window exactly; omit them (the default) and the window is
   * derived from the current anchor date instead, so `stepAnchor`/next-prev
   * move it like every other view's range. See `TimelineWindowConfig`.
   */
  timelineWindow?: TimelineWindowConfig;
}

/** Has `email` declined this event? Only a real `declined` RSVP counts. */
function hasDeclined(e: CalEvent, email: string): boolean {
  const me = findAttendee(e.attendees, email);
  return me !== undefined && attendeeStatus(me) === "declined";
}

// View-switch FLIP: capture geometry before the switch, morph after.

/** Stable empty projection for the pre-hydration render — see `isClient`. */
const EMPTY_PROJECTION: Projection = { all: [], timed: [], allDay: [] };

/** Midday on a day — a stable instant for reading a zone's offset off it. */
function atNoon(day: Date | undefined): Date {
  const d = day ? new Date(day) : new Date();
  d.setHours(12, 0, 0, 0);
  return d;
}

const NO_PLUGINS: readonly KloqPlugin[] = [];

/** The time-grid kinds the core draws itself; every other kind needs a plugin. */
const isCoreKind = (kind: string) => kind === "day" || kind === "days" || kind === "week";

/** Nests every plugin's `Provider` around the calendar, first plugin outermost. */
function PluginProviders({
  plugins,
  rootRef,
  globalShortcuts,
  children,
}: {
  plugins: readonly KloqPlugin[];
  rootRef: React.RefObject<HTMLDivElement | null>;
  globalShortcuts: boolean;
  children: ReactNode;
}) {
  return plugins.reduceRight<ReactNode>(
    (inner, { Provider }) =>
      Provider ? (
        <Provider rootRef={rootRef} globalShortcuts={globalShortcuts}>
          {inner}
        </Provider>
      ) : (
        inner
      ),
    children,
  );
}

/**
 * The same object for as long as its contents are the same, so a host that
 * writes `messages={{ ... }}` inline does not rebuild the settings every render.
 */
function useStableMessages(messages: KloqMessages | undefined): KloqMessages | undefined {
  const [held, setHeld] = useState(messages);
  if (held === messages) return held;
  if (held && messages) {
    const keys = Object.keys(messages) as (keyof KloqMessages)[];
    if (
      keys.length === Object.keys(held).length &&
      keys.every((key) => held[key] === messages[key])
    )
      return held;
  }
  setHeld(messages);
  return messages;
}

export function CalendarApp({
  weekStartsOn = 1,
  components,
  plugins: pluginsProp = NO_PLUGINS,
  theme: themeProp,
  scheme: schemeProp,
  storage,
  persistence,
  designMode = true,
  commandPalette = true,
  workingHours = DEFAULT_WORKING_HOURS,
  shadeDay,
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
  defaultEventMinutes,
  creatable,
  locale,
  hour12,
  messages: messagesProp,
  t,
  displayTimeZone,
  timeZones,
  ...storeProps
}: KloqProps = {}) {
  const messages = useStableMessages(messagesProp);
  const plugins = useMemo(() => resolvePlugins(pluginsProp), [pluginsProp]);
  const slots = useMemo<KloqSlots>(() => {
    const merged: KloqSlots = { ...CORE_COMPONENTS };
    for (const plugin of plugins) Object.assign(merged, plugin.slots);
    return { ...merged, ...components };
  }, [plugins, components]);
  // owned here, not by the inner component, so a plugin's provider can scope itself to the root
  const rootRef = useRef<HTMLDivElement>(null);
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
  // a scoped theme/scheme prop lands through one transition, like a page-level `setTheme()`
  const [look, setLook] = useState({ theme: themeProp, scheme: schemeProp });
  useLayoutEffect(() => {
    if (look.theme === themeProp && look.scheme === schemeProp) return;
    const next = { theme: themeProp, scheme: schemeProp };
    let sync = true;
    themeTransition(() => {
      if (sync) setLook(next);
      else flushSync(() => setLook(next));
    });
    sync = false;
  }, [themeProp, schemeProp, look]);
  const { theme, scheme } = look;
  // the portals live under <body>, outside the root
  useLayoutEffect(() => {
    if (!portalEl) return;
    if (theme && theme !== "coss") portalEl.setAttribute("data-kloq-theme", theme);
    else portalEl.removeAttribute("data-kloq-theme");
  }, [portalEl, theme]);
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
  const resolvedDensity = density ?? live.density;
  const resolvedZoom = zoom ?? live.zoom;
  const settings = useMemo(
    () =>
      createSettings({
        hourHeight,
        density: resolvedDensity,
        zoom: resolvedZoom,
        dayStartHour,
        dayEndHour,
        snapMinutes: snapMin,
        snapFineMinutes,
        minEventMinutes,
        defaultEventMinutes,
        creatable,
        locale,
        hour12,
        messages,
        t,
        displayTimeZone,
        timeZones,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      hourHeight,
      resolvedDensity,
      resolvedZoom,
      dayStartHour,
      dayEndHour,
      snapMin,
      snapFineMinutes,
      minEventMinutes,
      defaultEventMinutes,
      creatable,
      locale,
      hour12,
      messages,
      t,
      displayTimeZone,
      zonesKey,
    ],
  );
  // the portals live under <body>, outside the root: they carry the language themselves
  useLayoutEffect(() => {
    if (!portalEl) return;
    if (locale) portalEl.setAttribute("lang", locale);
    else portalEl.removeAttribute("lang");
  }, [portalEl, locale]);
  return (
    <PortalContainerProvider value={portalEl}>
    <SettingsProvider value={settings}>
      <SlotsProvider value={slots}>
        {/* above CalendarAppInner because it reads their contexts itself (`useRecurrenceScope()`) */}
        <PluginProviders plugins={plugins} rootRef={rootRef} globalShortcuts={globalShortcuts}>
          <DayShadeProvider value={shadeDay}>
            <CalendarAppInner
              rootRef={rootRef}
              plugins={plugins}
              weekStartsOn={weekStartsOn}
              theme={theme}
              scheme={scheme}
              designMode={designMode}
              commandPalette={commandPalette}
              workingHours={workingHours}
              globalShortcuts={globalShortcuts}
              onEventClick={onEventClick}
              persistence={storage === false && persistence === undefined ? false : persistence}
              {...storeProps}
            />
          </DayShadeProvider>
        </PluginProviders>
      </SlotsProvider>
    </SettingsProvider>
    </PortalContainerProvider>
  );
}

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
    | "constraints"
    | "children"
    | "className"
    | "lanes"
    | "laneAdapter"
    | "timelineWindow"
    | "theme"
    | "scheme"
    | "paging"
  > {
  rootRef: React.RefObject<HTMLDivElement | null>;
  plugins: readonly KloqPlugin[];
  weekStartsOn: number;
  designMode: boolean | { hint?: boolean };
  commandPalette: boolean | { commands?: readonly string[] };
  workingHours: WorkingHours | false;
  onEventClick?: KloqProps["onEventClick"];
  onEventDoubleClick?: KloqProps["onEventDoubleClick"];
  onSlotClick?: KloqProps["onSlotClick"];
  onSelectionChange?: KloqProps["onSelectionChange"];
  globalShortcuts: boolean;
  responsive?: ResponsiveSetting;
  currentUserEmail?: string;
  showWeekNumbers?: boolean;
  allDayLane?: boolean;
  showDeclinedEvents?: boolean;
  navigationKeys?: NavigationKeys;
  onTimeZonesClick?: () => void;
  ssr?: boolean;
  keymap?: Keymap;
  onCustomizeKeybinds?: () => void;
}

/** A callback with a fixed identity that always runs the latest closure. */
function useStable<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const latest = useLatest(fn);
  return useCallback((...args: A) => latest.current(...args), [latest]);
}

const durationMs = (value: string, fallback: number) => {
  const n = parseFloat(value);
  if (!Number.isFinite(n)) return fallback;
  return value.trim().endsWith("ms") ? n : n * 1000;
};

/**
 * Lets the event panel leave: when its child unmounts, a static copy fades out over the shared
 * overlay exit tokens. The copy is inert, and skipped entirely under reduced motion.
 */
function ExitPresence({ children }: { children: ReactNode }) {
  const id = useId();
  const present = children !== null && children !== undefined && children !== false;
  const [was, setWas] = useState(present);
  const [ghost, setGhost] = useState<HTMLElement | null>(null);
  if (was !== present) {
    setWas(present);
    // render phase, on purpose: the panel is still in the document here and gone by the next effect
    const live =
      present || prefersReducedMotion() ? null : document.getElementById(id)?.firstElementChild;
    if (live) {
      const copy = live.cloneNode(true) as HTMLElement;
      const fields = live.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea");
      copy
        .querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")
        .forEach((field, i) => {
          field.value = fields[i]?.value ?? "";
        });
      setGhost(copy);
    } else setGhost(null);
  }

  useLayoutEffect(() => {
    if (!ghost) return;
    const host = document.getElementById(id);
    if (!host) return;
    ghost.setAttribute("inert", "");
    ghost.setAttribute("aria-hidden", "true");
    ghost.removeAttribute("role");
    ghost.removeAttribute("aria-label");
    ghost.setAttribute("data-exiting", "");
    host.appendChild(ghost);
    const tokens = getComputedStyle(host);
    const card = ghost.querySelector<HTMLElement>('[data-slot="card"]') ?? ghost;
    const exit = card.animate(
      [
        { opacity: 1, transform: "none" },
        {
          opacity: 0,
          transform: ghost.hasAttribute("data-sheet") ? "translateY(1rem)" : "scale(0.98)",
        },
      ],
      {
        duration: durationMs(tokens.getPropertyValue("--overlay-exit"), 100),
        easing: tokens.getPropertyValue("--overlay-ease").trim() || EASE_OUT,
        fill: "forwards",
      },
    );
    let live = true;
    void exit.finished.then(
      () => live && setGhost(null),
      () => {},
    );
    return () => {
      live = false;
      exit.cancel();
      ghost.remove();
    };
  }, [ghost, id]);

  return (
    <div id={id} className="contents">
      {children}
    </div>
  );
}

const CRAMPED_COLUMN = 64;

/** Stable empty density for every view that is not a year. */
const EMPTY_DENSITY: ReadonlyMap<string, DayLoad> = new Map();

/** Stable identity so a host that never passes `lanes` doesn't rebuild the timeline projection every render. */
const EMPTY_LANES: readonly Lane[] = [];
const DEFAULT_LANE_ADAPTER: LaneAdapter = byResourceId();

function CalendarAppInner({
  rootRef,
  plugins,
  weekStartsOn,
  theme,
  scheme,
  view: viewProp,
  defaultView,
  onViewChange,
  date: dateProp,
  defaultDate,
  onDateChange,
  onRangeChange,
  rangePadding = 0,
  constraints,
  events: eventsProp,
  onEventsChange,
  defaultEvents,
  persistence,
  onCommit,
  designMode,
  commandPalette,
  workingHours,
  onEventClick,
  onEventDoubleClick,
  onSlotClick,
  onSelectionChange,
  globalShortcuts,
  responsive,
  currentUserEmail,
  showWeekNumbers = false,
  allDayLane = true,
  showDeclinedEvents = true,
  navigationKeys = "range",
  paging: pagingAllowed = true,
  onTimeZonesClick,
  ssr = false,
  keymap,
  onCustomizeKeybinds,
  onUndo,
  onRedo,
  children,
  className,
  lanes,
  laneAdapter,
  timelineWindow,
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
  // the most recent drag-created event — the panel autofocuses its title only for this one
  const { store: calendarStore, events, controlled } = useEventStore({
    events: eventsProp,
    onEventsChange,
    defaultEvents,
    persistence,
    onCommit,
    onReverted: (ids) => handleReverted(ids),
  });
  const [newId, setNewId] = useState<string | null>(null);
  // the panel is not the selection: it shows only while `panelId` is also the selection lead
  const [panelId, setPanelId] = useState<string | null>(null);

  const pluginViews = useMemo(() => {
    const views = new Map<PluginViewKind, (context: KloqViewContext) => ReactNode>();
    for (const { view } of plugins) if (view) views.set(view.kind, view.render);
    return views;
  }, [plugins]);
  const hasView = useCallback(
    (v: KloqView) => {
      const kind = viewKind(v);
      return isCoreKind(kind) || pluginViews.has(kind as PluginViewKind);
    },
    [pluginViews],
  );
  // a view whose piece is not mounted cannot be drawn: fall back to the week rather than an empty surface
  const drawable = (v: KloqView | undefined) => (v === undefined || hasView(v) ? v : "week");

  // The host can resolve the pinned scheme only in the browser, so keep it out of the SSR className.
  const portalEl = usePortalContainer();
  const rootClassName = cn("flex h-full flex-col overflow-hidden", className);
  useLayoutEffect(() => {
    const root = rootRef.current;
    const rootClasses = rootClassName.split(/\s+/);
    root?.classList.toggle("light", scheme === "light" || rootClasses.includes("light"));
    portalEl?.classList.toggle("light", scheme === "light");
    if (scheme) {
      root?.classList.toggle("dark", scheme === "dark" || rootClasses.includes("dark"));
      portalEl?.classList.toggle("dark", scheme === "dark");
      return;
    }

    // hosts with no scheme convention at all (no `dark`/`light` on <html>) follow the OS, scoped to the calendar
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const html = document.documentElement;
    const apply = () => {
      const bare = !html.classList.contains("dark") && !html.classList.contains("light");
      const on = bare && getScheme() === "system" && mq.matches;
      root?.classList.toggle("dark", on);
      portalEl?.classList.toggle("dark", on);
    };
    apply();
    mq.addEventListener("change", apply);
    const mo = new MutationObserver(apply);
    mo.observe(html, { attributes: true, attributeFilter: ["class"] });
    return () => {
      mq.removeEventListener("change", apply);
      mo.disconnect();
    };
  }, [rootRef, rootClassName, portalEl, scheme]);
  const nav = useViewNavigation({
    viewProp: drawable(viewProp),
    defaultView: drawable(defaultView),
    onViewChange,
    dateProp,
    defaultDate,
    onDateChange,
    responsive,
    weekStartsOn,
    rangePadding,
    onRangeChange,
    rootRef,
    // invoked at event time, after everything below is initialised
    onNavigate: () => {
      selection.clear();
      setNewId(null);
    },
    onViewSwitched: () => requestAnimationFrame(() => focusEvent(null)),
    announce: (m) => announce(m),
  });
  const {
    viewSetting,
    effectiveView,
    responsiveView,
    anchorDate,
    view,
    lastStep,
    switchView: switchAnyView,
    jumpToDay,
    openMonth,
    step,
    shiftDays,
    stepDay,
    goToday,
    applyDate,
    range,
    rangeLabel,
    pending,
    ready,
    neighbours,
  } = nav;
  const switchView = useCallback(
    (next: KloqView) => {
      if (hasView(next)) switchAnyView(next);
    },
    [hasView, switchAnyView],
  );
  const pendingMorph = pending.morph;
  const caps = capabilitiesOf(view.kind);
  // columns too narrow for a bar, a time and a title: blocks drop to the title alone
  const cramped =
    responsiveView.width > 0 && (responsiveView.width - GUTTER_WIDTH) / view.dayCount < CRAMPED_COLUMN;
  const isTimeGrid = caps.timeGrid;
  const resolvedTimelineWindow = useMemo(
    () => resolveWindow(timelineWindow, anchorDate),
    [timelineWindow, anchorDate],
  );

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
  const isYear = caps.projects === "range";
  const everyPlacement = useMemo(
    () =>
      (ssr || isClient) && ready && !isYear
        ?
          projectEvents(coloured, view, {
            dayStartMin: g.dayStartMin,
            dayEndMin: g.dayEndMin,
            timeZone: g.displayZone,
          })
        : EMPTY_PROJECTION,
    [coloured, view, ssr, isClient, ready, isYear, g.dayStartMin, g.dayEndMin, g.displayZone],
  );
  // without the lane a time grid has nowhere to draw an all-day event, so nothing may select one either
  const laneless = !allDayLane && isCoreKind(view.kind);
  const projected = useMemo(
    () =>
      laneless
        ? { all: everyPlacement.timed, timed: everyPlacement.timed, allDay: EMPTY_PROJECTION.allDay }
        : everyPlacement,
    [laneless, everyPlacement],
  );
  // a timeline's bars are lane placements over its own window, not day columns
  const timelineStart = resolvedTimelineWindow.start.getTime();
  const timelineEnd = resolvedTimelineWindow.end.getTime();
  const timelinePlaced = useMemo(
    () =>
      view.kind !== "timeline"
        ? null
        : (ssr || isClient) && ready
          ? projectTimeline(
              coloured,
              lanes ?? EMPTY_LANES,
              resolvedTimelineWindow,
              laneAdapter ?? DEFAULT_LANE_ADAPTER,
            ).all
          : EMPTY_PROJECTION.all,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [view.kind, ssr, isClient, ready, coloured, lanes, laneAdapter, timelineStart, timelineEnd, resolvedTimelineWindow.slotMinutes],
  );
  const placed = timelinePlaced ?? projected.all;

  const paging = pagingAllowed && neighbours !== null && isClient && ready;
  const pageAt = neighbours?.at;
  const pageCopy = useMemo(() => {
    const made = new Map<number, ReactNode>();
    return (offset: number) => {
      if (!paging || !pageAt) return null;
      if (!made.has(offset)) {
        const page = pageAt(offset);
        const projection = projectEvents(coloured, page, {
          dayStartMin: g.dayStartMin,
          dayEndMin: g.dayEndMin,
          timeZone: g.displayZone,
        });
        made.set(offset, <PageCopy view={page} projection={projection} showWeekNumbers={showWeekNumbers} allDayLane={allDayLane} workingHours={workingHours} cramped={cramped} />);
      }
      return made.get(offset);
    };
  }, [paging, pageAt, coloured, g.dayStartMin, g.dayEndMin, g.displayZone, showWeekNumbers, allDayLane, workingHours, cramped]);
  const pageKey = `${view.days[0]?.toDateString()}:${view.dayCount}`;
  const gutter = useMemo(
    () => <PageCopy view={view} projection={EMPTY_PROJECTION} showWeekNumbers={showWeekNumbers} allDayLane={allDayLane} workingHours={workingHours} cramped={cramped} />,
    [view, showWeekNumbers, allDayLane, workingHours, cramped],
  );
  const placeholderPage = useCallback(
    (offset: number) =>
      pageAt ? <PagePlaceholder view={pageAt(offset)} showWeekNumbers={showWeekNumbers} allDayLane={allDayLane} /> : null,
    [pageAt, showWeekNumbers, allDayLane],
  );

  // everything below the app bar — the element a range step slides
  const surfaceRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  // The pager switches on a render after the grid and wraps it in a different tree, which remounts
  // the scroller at 0 (midnight). Its position is carried across; leaving the time grid forgets it,
  // so coming back opens at the usual hour.
  const scrollTopRef = useRef<number | null>(null);
  const scrollerRef = useCallback((scroller: HTMLDivElement | null) => {
    scrollRef.current = scroller;
    const page = scroller?.closest<HTMLElement>("[data-kloq-live-page]");
    if (!scroller || !page) return;
    if (scroller.scrollTop === 0 && scrollTopRef.current) scroller.scrollTop = scrollTopRef.current;
    const host = page.closest<HTMLElement>("[data-pager-root]") ?? page;
    const measure = () =>
      host.style.setProperty("--kloq-scrollbar-width", `${scroller.offsetWidth - scroller.clientWidth}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    return () => {
      // refs detach before the node leaves the document, so this still reads where it was
      scrollTopRef.current = scroller.scrollTop;
      observer.disconnect();
      scrollRef.current = null;
    };
  }, []);
  const canvasRef = useRef<HTMLDivElement>(null);
  const draftRef = useRef<HTMLDivElement>(null);
  const laneRef = useRef<HTMLDivElement>(null);
  const laneDraftRef = useRef<HTMLDivElement>(null);
  const registry = useRef(new Map<string, HTMLElement>()).current;

  const selection = useSelectionController({
    store: calendarStore,
    view,
    projected: placed,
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
                ? g.t("announce_range", {
                    first: view.namesLong[p.dayIndex] ?? "",
                    last: view.namesLong[p.endDayIndex] ?? "",
                  })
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
  const order = useMemo(() => selectionOrder(placed), [placed]);
  const rovingId = rovingTarget(order, selectedId);

  const focusEvent = useFocusFollow({
    rootRef,
    surfaceRef,
    registry,
    rovingId,
    selectedId,
    count: selection.count,
    announce,
    t: g.t,
  });

  const handleReverted = useRevertAnimation({ registry, announce, eventOf });

  useViewTransitions({ rootRef, surfaceRef, pending, view, projected });

  const density = useMemo(
    () =>
      (ssr || isClient) && ready && isYear
        ? densityByDay(coloured, {
            start: range.start,
            end: range.end,
            timeZone: g.displayZone,
          })
        : EMPTY_DENSITY,
    [ssr, isClient, ready, isYear, coloured, range, g.displayZone],
  );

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

  const resolvedConstraints = useMemo(() => createConstraints(constraints), [constraints]);
  const constraintScope = useMemo(
    () => ({ constraints: resolvedConstraints, days: view.days }),
    [resolvedConstraints, view.days],
  );

  const askScope = useRecurrenceScope();
  const {
    commitPlacement,
    commitCreate,
    commitMove,
    commitResize,
    commitSpan,
    commitDuplicate,
    toggleAllDay,
    moveByDays,
    keyboardPatch,
  } = usePlacementCommits({
    store: calendarStore,
    view,
    projectedRef,
    askScope,
    constraints: resolvedConstraints,
    announce,
    whenOf,
    eventOf,
    onDefaultCalendar,
    authoredZone,
    snapshot: (masterId) => {
      pendingMorph.current = captureSnapshot(rootRef.current, true, masterId);
    },
    onPlanSelected: (from, to) => {
      selection.setLead(to);
      setPanelId((cur) => (cur === from ? to : cur));
    },
    onCreated: setNewId,
  });

  const notifyEventClick = useStable((id: string) => {
    const ev = calendarStore.get(masterIdOf(id));
    if (ev) onEventClick?.(ev, id);
  });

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
        notifyEventClick(id);
      },
      onCanvasClick: (e) => {
        setNewId(null);
        selection.clear();
        if (onSlotClick && e) {
          const at = slotAtPointer(e);
          if (at) onSlotClick(at.slot);
        }
      },
      commitCreate,
      commitMove,
      commitResize,
      commitSpan,
      commitDuplicate,
      getTimedEvents: () => projectedRef.current.timed,
      constraints: resolvedConstraints,
      announce,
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
    announceUndo(g.t),
  );
  const redo = withHistory(
    controlled ? (onRedo ?? (() => {})) : history.redo,
    announceRedo(g.t),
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
              announce(announceDeleted([master], g.t));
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
        announce(announceDeleted(targets, g.t));
        requestAnimationFrame(() => focusEvent(next));
      },
      recolor: (color) => {
        selection.recolor(color);
        announce(announceColor(selection.selectedEvents(), color, g.t));
      },
      duplicate: () => {
        if (!g.creatable) return;
        const events = selection.selectedEvents();
        selection.duplicate();
        if (events.length === 1) announce(announceDuplicated(events[0], {}, g.t));
        else if (events.length > 1) announce(announceDuplicatedMany(events.length, g.t));
      },
    }),
    [selection, order, calendarStore, announce, focusEvent, askScope, g.t, g.creatable],
  );

  const [commandOpen, setCommandOpen] = useState(false);
  const paletteOn =
    commandPalette !== false && plugins.some((plugin) => plugin.name === PLUGIN.command);
  const paletteCommands =
    typeof commandPalette === "object" ? commandPalette.commands : undefined;
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  /** Create a snap-sized event, pop it in, select it, reveal it. */
  const { quickCreate, slotAtPointer, onCanvasDoubleClick } = useQuickCreate({
    store: calendarStore,
    view,
    registry,
    canvasRef,
    onDefaultCalendar,
    authoredZone,
    constraints: resolvedConstraints,
    announce,
    whenOf,
    onCreated: (id) => {
      setNewId(id);
      selection.setLead(id);
      setPanelId(id);
    },
  });

  const focusSlotCursor = useCallback(() => {
    const cursors = rootRef.current?.querySelectorAll<HTMLElement>("[data-cal-slot-cursor]");
    [...(cursors ?? [])].find((el) => !el.closest("[inert]"))?.focus();
  }, [rootRef]);

  const slotPicker = useMemo(() => {
    if (g.creatable || !onSlotClick) return undefined;
    const label = (slot: GridSlot | null) => {
      if (!slot) return g.t("grid_slot_none");
      const day = view.days[slot.dayIndex];
      return g.t("grid_slot_name", {
        day: day ? fullDate(day, g.locale) : "",
        time: g.formatRange(slot.startMin, slot.endMin),
      });
    };
    return {
      first: () => firstOpenSlot(view, g, resolvedConstraints),
      step: (current: GridSlot, key: SlotStepKey) =>
        stepOpenSlot(current, key, view, g, resolvedConstraints),
      pick: (slot: GridSlot) => onSlotClick(slot.slot),
      announce: (slot: GridSlot | null) => announce(label(slot)),
      label,
    };
  }, [g, onSlotClick, view, resolvedConstraints, announce]);

  useCalendarKeys({
    rootRef,
    globalShortcuts,
    keymap,
    flashEdges,
    projected: placed,
    view,
    selectedId,
    registry,
    select: (id) => {
      setNewId(null);
      selection.setLead(id);
      setPanelId((cur) => (cur !== null ? id : null));
    },
    panelOpen: panelId !== null && panelId === selectedId,
    openPanel: (id) => {
      setPanelId(id);
      notifyEventClick(id);
    },
    clearSelection: () => {
      setNewId(null);
      setPanelId(null);
      selection.clear();
    },
    updateEvent: keyboardPatch,
    quickCreate: () => quickCreate(),
    undo,
    redo,
    openCommand: () => setCommandOpen((v) => !v),
    commandPalette: paletteOn,
    openShortcuts: () => setShortcutsOpen(true),
    stepRange: step,
    stepDay,
    navigationKeys,
    goToday,
    switchView,
    selection: speakingSelection,
    onFocusSlot: slotPicker && isTimeGrid ? focusSlotCursor : undefined,
  });

  useEffect(() => watchSystemScheme(), []);
  const { initialScrollTop } = useGridMount({ rootRef, scrollRef, canvasRef, laneRef, isTimeGrid });
  useEffect(() => {
    if (!isTimeGrid) scrollTopRef.current = null;
  }, [isTimeGrid]);

  // A rule edit can rename the occurrence under the panel (`id` → `id#instant`
  // when an event starts repeating) or drop it entirely (weekly → monthly).
  // Stay on the same series instead of losing the panel mid-edit.
  const selectedEvent = selectedId
    ? (placed.find((e) => e.id === selectedId) ?? null)
    : null;
  // the panel reads day-column placements; a timeline bar is re-expressed as one
  const timelinePanel =
    timelinePlaced && selectedEvent
      ? panelPlacement(selectedEvent, g.displayZone, g.locale)
      : null;

  // the selection follows its series through a rule edit (see use-selection);
  // the panel follows the selection, render-phase so it never unmounts in between
  if (
    panelId !== null &&
    selectedId !== null &&
    panelId !== selectedId &&
    masterIdOf(panelId) === masterIdOf(selectedId)
  ) {
    setPanelId(selectedId);
  }

  const panelOpen = panelId !== null && panelId === selectedId;

  // pointer and Enter selection: opens the panel unless told not to
  const select = useStable(
    (id: string | null, opts?: { isNew?: boolean; open?: boolean; click?: boolean }) => {
      setNewId(opts?.isNew ? id : null);
      selection.setLead(id);
      setPanelId(opts?.open === false ? null : id);
      if (opts?.click && id !== null) notifyEventClick(id);
    },
  );
  const onMoveByDays = useStable(moveByDays);
  const resetAll = useStable(() => {
    selection.clear();
    calendarStore.reset();
  });
  const paletteQuickCreate = useStable(() => quickCreate());
  // fixed identity: the grid is memoised, and the preview re-listens when this changes
  const previewSlotAt = useStable(slotAtPointer);
  const paletteSelectEvent = useStable((e: CalEvent) => {
    pendingMorph.current = captureSnapshot(rootRef.current);
    setNewId(null);
    applyDate(new Date(parseInstant(e.start)));
    selection.setLead(e.id);
    setPanelId(e.id);
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        registry.get(e.id)?.scrollIntoView({ block: "center", behavior: "smooth" }),
      ),
    );
  });
  const closePanel = useStable(() => {
    setNewId(null);
    setPanelId(null);
  });
  // the panel's discard path: a just-created event is thrown away, anything else just closes
  const discardPanel = useStable(() => {
    if (newId !== null && selectedEvent && eventKeyOf(selectedEvent) === newId) {
      calendarStore.remove(newId);
      selection.clear();
    }
    setNewId(null);
    setPanelId(null);
  });

  // what the chrome parts and `useKloq()` see; memoised so unrelated state doesn't re-render consumers
  const chrome: KloqChrome = useMemo(
    () => ({
      view,
      viewSetting: effectiveView,
      collapsed: responsiveView.collapsed,
      narrow: responsiveView.width > 0 ? responsiveView.narrow : undefined,
      ready,
      timeline: lanes !== undefined && pluginViews.has("timeline"),
      hasView,
      fits: (v: KloqView) =>
        !resolveEffectiveView(responsiveView.width, v, responsiveView.config).collapsed,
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
      openCommand: paletteOn ? () => setCommandOpen((v) => !v) : () => {},
      openShortcuts: () => setShortcutsOpen(true),
      keymap,
    }),
    [
      view,
      effectiveView,
      responsiveView.collapsed,
      responsiveView.narrow,
      responsiveView.width,
      responsiveView.config,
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
      paletteOn,
      lanes,
      ready,
      pluginViews,
      hasView,
    ],
  );

  const app: KloqApp = useMemo(
    () => ({
      keymap,
      view,
      viewSetting: effectiveView,
      events,
      selected: selectedEvent,
      hasView,
      switchView,
      jumpToDay,
      goToday,
      step,
      quickCreate: paletteQuickCreate,
      reset: resetAll,
      revealEvent: paletteSelectEvent,
      command: paletteOn
        ? { open: commandOpen, setOpen: setCommandOpen, commands: paletteCommands }
        : null,
      shortcuts: { open: shortcutsOpen, setOpen: setShortcutsOpen, onCustomize: onCustomizeKeybinds },
      designMode: { enabled: dmEnabled, hint: dmHint },
    }),
    [
      keymap,
      view,
      effectiveView,
      events,
      selectedEvent,
      hasView,
      switchView,
      jumpToDay,
      goToday,
      step,
      paletteQuickCreate,
      resetAll,
      paletteSelectEvent,
      paletteOn,
      commandOpen,
      paletteCommands,
      shortcutsOpen,
      onCustomizeKeybinds,
      dmEnabled,
      dmHint,
    ],
  );

  const renderView = pluginViews.get(view.kind as PluginViewKind);

  return (
    <AppProvider value={app}>
    <AnnounceProvider value={announce}>
    <StoreProvider value={calendarStore}>
    <SelectionProvider value={speakingSelection}>
    <ChromeProvider value={chrome}>
    <ConstraintsProvider value={constraintScope}>
      {/* `h-full`, never `h-dvh`: the component fills whatever box the host gives it */}
      <div
        ref={rootRef}
        data-kloq-root
        data-kloq-theme={theme && theme !== "coss" ? theme : undefined}
        onDoubleClick={(e) => {
          if (!onEventDoubleClick) return;
          const el = (e.target as Element).closest<HTMLElement>("[data-cal-event]");
          const id = el?.dataset.calEvent;
          if (!id) return;
          const ev = calendarStore.get(masterIdOf(id));
          if (ev) onEventDoubleClick(ev, id);
        }}
        lang={g.locale}
        className={rootClassName}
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
          aria-label={
            ready
              ? g.t("announce_view", { view: viewLabel(viewSetting, g.t), range: rangeLabel })
              : viewLabel(viewSetting, g.t)
          }
          /* no focus ring: a landing pad, never tabbed to */
          className="relative isolate flex min-h-0 flex-1 flex-col outline-none">
          {/* not ready = no date to print yet: the structure at its final size, nothing that names a day */}
          {!ready && !isTimeGrid ? null : renderView ? (
            renderView({
              view,
              viewSetting: effectiveView,
              weekStartsOn,
              narrow: responsiveView.narrow,
              events: projected.all,
              density,
              selectedId,
              rovingId,
              registerNode,
              select,
              jumpToDay,
              openMonth,
              switchView,
              moveByDays: onMoveByDays,
              workingHours,
              keymap,
              announce,
              onDefaultCalendar,
              authoredZone,
              timeline: {
                lanes: lanes ?? EMPTY_LANES,
                adapter: laneAdapter ?? DEFAULT_LANE_ADAPTER,
                window: resolvedTimelineWindow,
                events: timelinePlaced,
              },
            })
          ) : (
            <GutterDateProvider value={gutterDate}>
              <TimeGridPager
                enabled={paging}
                columns={view.dayCount}
                gutter={gutter}
                page={pageKey}
                onPage={shiftDays}
                scrollRef={scrollRef}
                copy={pageCopy}
                placeholder={placeholderPage}
              >
              {!ready ? (
                <div aria-hidden className="h-9 shrink-0 border-b" />
              ) : (
              <DayHeaderRow view={view} showWeekNumbers={showWeekNumbers} gutterDate={gutterDate} onTimeZonesClick={onTimeZonesClick} />
              )}

              {!allDayLane ? null : !ready ? <AllDayLaneFrame /> : (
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
                cramped={cramped}
              />
              )}

              <div className="relative flex min-h-0 flex-1 flex-col">
                {/* before the grid in the DOM: its tab stop comes and goes with the time of day,
                    and must never sit between the grid and the event panel */}
                {ready ? (
                  <C.JumpToNow
                    scrollRef={scrollRef}
                    todayIndex={view.todayIndex}
                    narrow={responsiveView.narrow}
                  />
                ) : null}
                <C.Scroller
                  render={
                    <div
                      ref={scrollerRef}
                      data-cal-scroll
                      data-craft="edge-scroll"
                      className="min-h-0 flex-1 overflow-y-auto overscroll-y-none overscroll-x-auto group-data-paging/pager:[scrollbar-color:transparent_transparent]"
                    />
                  }
                >
                  {!ready ? <WeekGridFrame /> : (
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
                    slotAt={previewSlotAt}
                    slotPicker={slotPicker}
                    selectedId={selectedId}
                    workingHours={workingHours}
                    days={view.days}
                    viewSetting={effectiveView}
                    onSwitchView={switchView}
                    onSelect={select}
                    rovingId={rovingId}
                    cramped={cramped}
                  />
                  )}
                </C.Scroller>
                {ssr || !ready ? (
                  /* pre-paint scroll: the layout effect runs at hydration, after SSR HTML painted at midnight */
                  <script
                    dangerouslySetInnerHTML={{
                      __html: `(function(){var s=document.currentScript;if(!s)return;var el=s.parentElement.querySelector("[data-cal-scroll]");if(el&&!el.scrollTop)el.scrollTop=${initialScrollTop};})()`,
                    }}
                  />
                ) : null}
              </div>
              </TimeGridPager>
            </GutterDateProvider>
          )}
        </div>

        <ExitPresence>
          {selectedEvent && panelOpen && C.EventPanel ? (
            <C.EventPanel
              event={timelinePanel?.event ?? selectedEvent}
              onSelectOccurrence={(id, date) => {
                const day = startOfLocalDay(date).getTime();
                if (!view.days.some((d) => startOfLocalDay(d).getTime() === day))
                  applyDate(date);
                selection.setLead(id);
                setPanelId(id);
              }}
              currentUserEmail={currentUserEmail}
              dayNamesLong={timelinePanel?.namesLong ?? view.namesLong}
              dayNamesShort={timelinePanel?.namesShort ?? view.namesShort}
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
                  announceResized(
                    selectedEvent.source,
                    { time: g.formatRange(startMin, endMin) },
                    g.t,
                  ),
                );
              }}
              onClose={closePanel}
              onCancel={discardPanel}
            />
          ) : null}
        </ExitPresence>

        {plugins.map(({ name, Overlay }) => (Overlay ? <Overlay key={name} /> : null))}
      </div>
    </ConstraintsProvider>
    </ChromeProvider>
    </SelectionProvider>
    </StoreProvider>
    </AnnounceProvider>
    </AppProvider>
  );
}
