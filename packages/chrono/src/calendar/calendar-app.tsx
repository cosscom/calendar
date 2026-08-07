"use client";

import { RotateCcw } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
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
  DAY_END_HOUR,
  dateOnlyAfter,
  dateOnlyAt,
  HOUR_HEIGHT,
  instantAt,
  instantPlus,
  pxToMinutes,
  resolveView,
  SNAP_MIN,
  snapMinutes,
  wallMinutesBetween,
  type CalEvent,
  type CalEventPatch,
  type ChronoView,
  type PlacedEvent,
} from "../lib/calendar-types";
import { projectEvents } from "../lib/projection";
import { cn } from "../lib/utils";
import { AllDayLane } from "./all-day-lane";
import { ChronoCommandMenu } from "./chrono-command";
import { ShortcutsOverlay } from "./shortcuts-overlay";
import { useCalendarKeys } from "./use-calendar-keys";
import { useHistory } from "./use-history";
import { KEYBOARD_SPRING, KEYBOARD_SPRING_MS } from "./use-drag-engine";
import {
  DEFAULT_COMPONENTS,
  SlotsProvider,
  useSlots,
  type ChronoComponents,
} from "./slots";
import { JumpToNow } from "./jump-to-now";
import type { WorkingHours } from "./time-shade";
import { springLinear, useDragEngine } from "./use-drag-engine";
import { WeekGrid } from "./week-grid";

export interface ChronoProps {
  /** "week", "day", or a 2–7 day span */
  view?: ChronoView;
  /**
   * Slot overrides — swap any visual piece while the engine keeps the
   * physics. See slots.ts for each contract.
   */
  components?: Partial<ChronoComponents>;
  /** 0 = Sunday … 6 = Saturday; default Monday */
  weekStartsOn?: number;
  /** anchor date for the view; defaults to today */
  date?: Date;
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

export function CalendarApp({
  view: viewProp = "week",
  weekStartsOn = 1,
  date,
  components,
  designMode = true,
  workingHours = { start: 9, end: 17 },
  globalShortcuts = false,
  ...storeProps
}: ChronoProps = {}) {
  const slots = useMemo(
    () => ({ ...DEFAULT_COMPONENTS, ...components }),
    [components],
  );
  return (
    <SlotsProvider value={slots}>
      <CalendarAppInner
        viewProp={viewProp}
        weekStartsOn={weekStartsOn}
        date={date}
        designMode={designMode}
        workingHours={workingHours}
        globalShortcuts={globalShortcuts}
        {...storeProps}
      />
    </SlotsProvider>
  );
}

interface InnerProps
  extends Pick<
    ChronoProps,
    | "events"
    | "onEventsChange"
    | "defaultEvents"
    | "persistence"
    | "onCommit"
    | "onUndo"
    | "onRedo"
  > {
  viewProp: ChronoView;
  weekStartsOn: number;
  date?: Date;
  designMode: boolean | { hint?: boolean };
  workingHours: WorkingHours | false;
  globalShortcuts: boolean;
}

function CalendarAppInner({
  viewProp,
  weekStartsOn,
  date,
  events: eventsProp,
  onEventsChange,
  defaultEvents,
  persistence,
  onCommit,
  designMode,
  workingHours,
  globalShortcuts,
  onUndo,
  onRedo,
}: InnerProps) {
  const C = useSlots();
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
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** id of the event created by the most recent drag-create — the panel
      autofocuses its title only for this one */
  const [newId, setNewId] = useState<string | null>(null);

  // The header switcher owns the view after mount; the prop re-asserts
  // itself whenever it changes. Jump-to-day (⌘K) anchors via dateSetting.
  const [viewSetting, setViewSetting] = useState<ChronoView>(viewProp);
  useEffect(() => setViewSetting(viewProp), [viewProp]);
  const [dateSetting, setDateSetting] = useState<Date | undefined>(undefined);

  const anchorDate = dateSetting ?? date;
  const dateKey = anchorDate ? anchorDate.toDateString() : "today";
  const view = useMemo(
    () => resolveView(viewSetting, weekStartsOn, anchorDate),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [viewSetting, weekStartsOn, dateKey],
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
  const projected = useMemo(() => projectEvents(events, view), [events, view]);

  const rootRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const draftRef = useRef<HTMLDivElement>(null);
  const laneRef = useRef<HTMLDivElement>(null);
  const laneDraftRef = useRef<HTMLDivElement>(null);
  const registry = useRef(new Map<string, HTMLElement>()).current;
  const pendingMorph = useRef<Snapshot | null>(null);

  // optimistic revert: called pre-revert, so we can FLIP — the block
  // springs back from where the failed commit put it (the same physics
  // that placed it un-places it), then shakes off the failure.
  seam.onReverted = (ids) => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const pre = new Map<string, DOMRect>();
    for (const id of ids) {
      const node = registry.get(id);
      if (node) pre.set(id, node.getBoundingClientRect());
    }
    // double rAF: the revert has re-rendered by the second frame
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        for (const id of ids) {
          const node = registry.get(id);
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

  const switchView = (next: ChronoView) => {
    if (next === viewSetting) return;
    pendingMorph.current = captureSnapshot(rootRef.current);
    setSelectedId(null);
    setNewId(null);
    setViewSetting(next);
  };

  /** ⌘K "Jump to day" — day view anchored on that date, same morph. */
  const jumpToDay = (d: Date) => {
    pendingMorph.current = captureSnapshot(rootRef.current);
    setSelectedId(null);
    setNewId(null);
    setDateSetting(d);
    setViewSetting("day");
  };

  const goToday = () => {
    pendingMorph.current = captureSnapshot(rootRef.current);
    setDateSetting(undefined);
  };

  useLayoutEffect(() => {
    if (!pendingMorph.current) return;
    const snap = pendingMorph.current;
    pendingMorph.current = null;
    playViewMorph(rootRef.current, snap);
  }, [view]);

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
      scrollRef,
      canvasRef,
      draftRef,
      laneRef,
      laneDraftRef,
      openEditor: (id) => {
        // selecting a different event ends the "just created" affordance
        setNewId((cur) => (cur === id ? cur : null));
        setSelectedId(id);
      },
      onCanvasClick: () => {
        setNewId(null);
        setSelectedId(null);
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
                start: instantAt(view, draft.dayIndex, draft.startMin),
                end: instantAt(view, draft.dayIndex, draft.endMin),
              },
        );
        setNewId(id);
        return id;
      },
      commitMove: (id, patch) => {
        const ev = calendarStore.get(id);
        if (!ev || ev.allDay) return;
        // Duration in WALL-CLOCK minutes off the store copy, re-materialised
        // at the target — never `end - start` in ms. A 1h meeting dragged
        // across a spring-forward boundary is still 1h; elapsed ms would
        // make it 0h or 2h. `instantPlus` steps from the materialised START,
        // so the gap is skipped once rather than swallowed twice, and a
        // cross-midnight event keeps its real length.
        const duration = wallMinutesBetween(ev.start, ev.end);
        const start = instantAt(view, patch.dayIndex, patch.startMin);
        calendarStore.update(id, { start, end: instantPlus(start, duration) });
      },
      commitResize: (id, patch) => {
        // resize never changes the day: reuse the placement's column
        const placed = projectedRef.current.timed.find((e) => e.id === id);
        if (!placed) return;
        calendarStore.update(id, {
          start: instantAt(view, placed.dayIndex, patch.startMin),
          end: instantAt(view, placed.dayIndex, patch.endMin),
        });
      },
      commitSpan: (id, patch) => {
        calendarStore.update(id, {
          start: dateOnlyAt(view, patch.dayIndex),
          end: dateOnlyAfter(view, patch.endDayIndex),
        });
      },
      commitDuplicate: (sourceId, patch) => {
        const src = calendarStore.get(sourceId);
        const id = newEventId();
        // ⌥-duplicate only fires on a grid block; an all-day chip has no
        // move-drag path into here
        if (!src || src.allDay) return id;
        // same wall-clock duration rule as commitMove
        const duration = wallMinutesBetween(src.start, src.end);
        const start = instantAt(view, patch.dayIndex, patch.startMin);
        calendarStore.add({ ...src, id, start, end: instantPlus(start, duration) });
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
      const start =
        startMin ??
        Math.min((new Date().getHours() + 1) * 60, DAY_END_HOUR * 60 - 30);
      const id = newEventId();
      calendarStore.add({
        id,
        title: "",
        color: "blue",
        start: instantAt(view, day, start),
        end: instantAt(view, day, start + 30),
      });
      setNewId(id);
      setSelectedId(id);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const node = registry.get(id);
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
    [view, calendarStore, registry],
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
        DAY_END_HOUR * 60 - 30,
        Math.max(0, snapMinutes(pxToMinutes(e.clientY - rect.top), SNAP_MIN)),
      );
      quickCreate(col, min);
    },
    [view, quickCreate],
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
      setSelectedId(id);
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
          next.start = instantAt(view, col, patch.startMin ?? placed.startMin);
          next.end = instantAt(view, col, patch.endMin ?? placed.endMin);
        }
      }
      calendarStore.update(id, next);
    },
    quickCreate: () => quickCreate(),
    undo,
    redo,
    openCommand: () => setCommandOpen((v) => !v),
    openShortcuts: () => setShortcutsOpen(true),
  });

  // "Match system appearance" is only honoured while the OS is being watched.
  useEffect(() => watchSystemScheme(), []);

  // First paint must be flawless: swap in persisted events and set the scroll
  // position BEFORE the browser paints, then stagger the blocks in (once).
  useLayoutEffect(() => {
    calendarStore.hydrate();
    const scroll = scrollRef.current;
    if (scroll) scroll.scrollTop = HOUR_HEIGHT * 7.5;

    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const blocks = [
      ...(laneRef.current?.querySelectorAll<HTMLElement>("[data-cal-event]") ??
        []),
      ...(canvasRef.current?.querySelectorAll<HTMLElement>(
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

  const selectedEvent = selectedId
    ? (projected.all.find((e) => e.id === selectedId) ?? null)
    : null;

  const VIEW_OPTIONS: { key: ChronoView; label: string }[] = [
    { key: "day", label: "Day" },
    { key: 3, label: "3 days" },
    { key: "week", label: "Week" },
  ];

  return (
    <DesignModeProvider scopeRef={rootRef} globalToggle={globalShortcuts}>
    <StoreProvider value={calendarStore}>
      <div ref={rootRef} className="flex h-dvh flex-col overflow-hidden">
        {/* app bar */}
        <header className="flex items-center justify-between border-b px-4 py-2.5">
          <div className="flex items-baseline gap-3">
            <h1 className="font-heading text-sm font-semibold tracking-tight">
              Chrono
            </h1>
            <span
              className="text-sm text-muted-foreground"
              suppressHydrationWarning
            >
              {view.days[0].toLocaleDateString("en-US", {
                month: "long",
                year: "numeric",
              })}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="xs"
              className="text-muted-foreground"
              onClick={goToday}
            >
              Today
            </Button>
            {/* view switcher */}
            <div className="flex items-center rounded-md border p-0.5">
              {VIEW_OPTIONS.map((opt) => (
                <Button
                  key={String(opt.key)}
                  variant="ghost"
                  size="xs"
                  data-active={viewSetting === opt.key || undefined}
                  className={cn(
                    "h-6 rounded-[5px] px-2 text-xs text-muted-foreground",
                    "data-active:bg-accent data-active:text-foreground",
                  )}
                  onClick={() => switchView(opt.key)}
                >
                  {opt.label}
                </Button>
              ))}
            </div>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="xs"
                    className="text-muted-foreground"
                    onClick={() => {
                      setSelectedId(null);
                      calendarStore.reset();
                    }}
                  >
                    <RotateCcw />
                    Reset
                  </Button>
                }
              />
              <TooltipPopup>Restore sample events</TooltipPopup>
            </Tooltip>
          </div>
        </header>

        {/* day headers */}
        <div
          className="grid shrink-0 border-b pl-14"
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
          onSelect={(id, opts) => {
            setNewId(opts?.isNew ? id : null);
            setSelectedId(id);
          }}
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
              onSelect={(id, opts) => {
                setNewId(opts?.isNew ? id : null);
                setSelectedId(id);
              }}
            />
          </div>
          <JumpToNow scrollRef={scrollRef} todayIndex={view.todayIndex} />
        </div>

        {selectedEvent ? (
          <C.EventPanel
            event={selectedEvent}
            dayNamesLong={view.namesLong}
            dayNamesShort={view.namesShort}
            isNew={selectedEvent.id === newId}
            getAnchor={(id) => registry.get(id) ?? null}
            onClose={() => {
              setNewId(null);
              setSelectedId(null);
            }}
            onCancel={() => {
              // Escape on a just-created event throws the draft away; on an
              // existing one it's just a close. Routed through the store so
              // persistence and the onCommit seam see the removal like any
              // other change.
              if (selectedEvent.id === newId) calendarStore.remove(newId);
              setNewId(null);
              setSelectedId(null);
            }}
          />
        ) : null}

        <ChronoCommandMenu
          open={commandOpen}
          onOpenChange={setCommandOpen}
          days={view.days}
          namesLong={view.namesLong}
          viewSetting={viewSetting}
          onSwitchView={switchView}
          onJumpToDay={jumpToDay}
          onToday={goToday}
          onQuickCreate={() => quickCreate()}
          onReset={() => {
            setSelectedId(null);
            calendarStore.reset();
          }}
          onShortcuts={() => setShortcutsOpen(true)}
        />
        <ShortcutsOverlay open={shortcutsOpen} onOpenChange={setShortcutsOpen} />

        {dmEnabled ? <DesignModeOverlay /> : null}
        {dmHint ? <DesignModeHint /> : null}
      </div>
    </StoreProvider>
    </DesignModeProvider>
  );
}
