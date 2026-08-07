"use client";

/**
 * use-selection — the one piece of selection *state*, plus everything that
 * acts on it.
 *
 * Selection used to be `selectedId: string | null` in `calendar-app`. It is
 * now a {@link SelectionState} (see `lib/selection`), and `selectedId` is
 * simply its `lead` — so the event panel, the roving tabindex and every
 * existing `selected` prop keep working unchanged while the set behind them
 * grows.
 *
 * The hook is called ONCE, by `calendar-app`, and published through a context
 * so the grid, the context menus and the keyboard layer can reach it without
 * eight new props each. Everything it mutates goes through `useKloqStore()`,
 * and every *bulk* mutation goes through `store.batch()` — one persistence
 * write, one `onCommit`, one undo step.
 */

import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";
import {
  addDays,
  dateOnlyAt,
  formatInstant,
  instantAt,
  minutesOfDate,
  parseInstant,
  wallMinutesBetween,
  type CalEvent,
  type EventColor,
  type Instant,
  type PlacedEvent,
  type ViewDescriptor,
} from "../lib/calendar-types";
import type { KloqBatchOp, KloqStore } from "../lib/calendar-store";
import { newEventId } from "../lib/calendar-store";
import { masterIdOf, nodesFor, withoutSegment } from "../lib/recurrence";
import type { PlacedOccurrence } from "../lib/projection";
import {
  applySelectionClick,
  addToSelection,
  EMPTY_SELECTION,
  isSelected,
  removeFromSelection,
  replaceSelection,
  retainSelection,
  selectAll as selectAllIds,
  selectionIndex,
  selectionOrder,
  selectOnly,
  type SelectionModifiers,
  type SelectionState,
} from "../lib/selection";
import {
  rebaseEvents,
  readEventsFromClipboard,
  writeEventsToClipboard,
} from "../lib/clipboard";
import { useKloqSettings } from "./settings-context";
import type { KloqSettings } from "../lib/calendar-config";
import { KEYBOARD_SPRING, KEYBOARD_SPRING_MS } from "./use-drag-engine";

const reducedMotion = () =>
  typeof matchMedia === "function" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Where a paste lands when the pointer is somewhere over the grid. */
export interface PasteAnchor {
  /** visible column */
  col: number;
  /** snapped minutes from midnight */
  startMin: number;
}

/** A bulk move, in the units the keyboard layer speaks. */
export interface NudgeDelta {
  days?: number;
  minutes?: number;
}

export interface KloqSelectionHandle {
  state: SelectionState;
  ids: readonly string[];
  count: number;
  /** the panel target — what `selectedId` used to be */
  lead: string | null;
  has(id: string): boolean;
  /** 1-based position in the selection, or 0 — for "2 of 3 selected" */
  indexOf(id: string): number;

  /** a pointer click, with its modifiers already normalised */
  click(id: string, mods: SelectionModifiers): void;
  /** collapse the selection to exactly one id, or clear it */
  setLead(id: string | null): void;
  replace(ids: readonly string[]): void;
  /** ⌘A — every visible event */
  selectAll(): void;
  clear(): void;
  /** commit a marquee; `additive` keeps what was already selected (⇧-drag) */
  applyMarquee(ids: readonly string[], additive: boolean): void;
  /** extend the selection to `id`, walking `selectionOrder` (⇧+arrows) */
  extendTo(id: string): void;

  /** the selected events as STORE events, in reading order */
  selectedEvents(): CalEvent[];

  /** the hovered grid slot, written per-pointermove by the grid (a ref: it is
   *  a paste input, not a render input) */
  hover: RefObject<PasteAnchor | null>;

  /**
   * The three of these act on the selection by default. Pass explicit ids to
   * act on something else — which is what the context menu does when you
   * right-click a block that isn't part of the current selection.
   */
  copy(ids?: readonly string[]): void;
  cut(ids?: readonly string[]): void;
  paste(): void;
  /** ⌘D — a copy of the selection, in place */
  duplicate(): void;
  /** delete every selected event (read-only ones excepted) */
  remove(ids?: readonly string[]): void;
  recolor(color: EventColor): void;
  /** bulk move; refuses rather than clamping, so the set keeps its shape */
  nudge(delta: NudgeDelta): void;
}

export interface SelectionControllerOptions {
  store: KloqStore;
  view: ViewDescriptor;
  /** every visible placement — the ⌘A universe and the reading order */
  projected: readonly PlacedEvent[];
  registry: Map<string, HTMLElement>;
}

/* ── instant arithmetic for bulk moves ─────────────────────────────── */

/**
 * `days` calendar days and `minutes` wall-clock minutes after `instant`.
 *
 * Calendar days, not `days * 1440`: a bulk move across a DST boundary must
 * land on the same clock time on the target day, which minute arithmetic
 * would miss by an hour.
 */
function shiftInstant(instant: Instant, delta: NudgeDelta): Instant {
  const ms = parseInstant(instant);
  if (Number.isNaN(ms)) return instant;
  const d = addDays(new Date(ms), delta.days ?? 0);
  d.setMinutes(d.getMinutes() + (delta.minutes ?? 0));
  return formatInstant(d);
}

/** Would this move push a timed event outside the visible day window? */
function outsideWindow(
  e: CalEvent,
  delta: NudgeDelta,
  g: KloqSettings,
): boolean {
  if (e.allDay) return false;
  const start = parseInstant(e.start);
  if (Number.isNaN(start)) return true;
  const duration = wallMinutesBetween(e.start, e.end);
  const min = minutesOfDate(new Date(start)) + (delta.minutes ?? 0);
  return min < g.dayStartMin || min + duration > g.dayEndMin;
}

/* ── the controller ────────────────────────────────────────────────── */

export function useSelectionController({
  store,
  view,
  projected,
  registry,
}: SelectionControllerOptions): KloqSelectionHandle {
  const g = useKloqSettings();
  const [state, setState] = useState<SelectionState>(EMPTY_SELECTION);
  const hover = useRef<PasteAnchor | null>(null);

  // reading order + the visible id set, recomputed only when placement does
  const order = useMemo(() => selectionOrder(projected), [projected]);
  const visible = useMemo(() => new Set(order), [order]);

  /* An event can leave the selection without anyone telling us: deleted,
     filtered out by a hidden calendar, or simply out of the visible range
     after a step. Pruning during render keeps `count` honest — and
     `retainSelection` returns the same object when nothing changed, so this
     doesn't loop. */
  const live = retainSelection(state, visible);
  if (live !== state) setState(live);

  /* Latest-values ref: the callbacks below are handed to a keyboard layer and
     a context menu that keep them for the life of the mount. */
  const latest = useRef({ store, view, projected, order, state: live, g, registry });
  latest.current = { store, view, projected, order, state: live, g, registry };

  const popIn = useCallback((ids: readonly string[]) => {
    if (reducedMotion()) return;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        for (const id of ids) {
          // one store event can be several nodes — every occurrence of a
          // series, every day of a cross-midnight span
          for (const node of nodesFor(latest.current.registry, id))
          node.animate(
            [
              { opacity: 0, transform: "scale(0.92)" },
              { opacity: 1, transform: "none" },
            ],
            { duration: KEYBOARD_SPRING_MS, easing: KEYBOARD_SPRING },
          );
        }
      }),
    );
  }, []);

  /**
   * Store events for `ids` (default: the selection), in reading order.
   * Ids the store doesn't know are dropped rather than throwing.
   */
  const resolve = useCallback((ids?: readonly string[]): CalEvent[] => {
    const { state: s, store: st, order: ord } = latest.current;
    /* Ranked by PLACEMENT id, and therefore sorted BEFORE resolving. Ranking
       the resolved events instead — `rank.get(event.id)` — silently gave every
       recurring instance rank 0, because a store id is never a key of the
       reading order once the placement carries an occurrence or a segment
       suffix. The branded id is what surfaced it. */
    const rank = new Map<string, number>(ord.map((id, i) => [id, i]));
    return [...(ids ?? s.ids)]
      .sort((a, b) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0))
      /* `withoutSegment`, NOT `masterIdOf`. A cross-midnight event is placed
         once per day it touches and the lead placement is `${id}@0`, which
         the store has never heard of — so without this, ⌥-arrow nudge, ⌘C,
         ⌘D, Delete and the colour keys all silently did nothing on an
         11pm–1am event. (The sixth instance of the placement-id/store-id
         bug, and the reason the ids are branded.)

         Stripping only the SEGMENT suffix is deliberate: a recurring
         instance still resolves to nothing here, which is what keeps
         `resolveForCopy` and the scope dialog in charge of those. */
      .map((id) => st.get(id) ?? st.get(withoutSegment(id)))
      .filter((e): e is CalEvent => e !== undefined);
  }, []);

  /**
   * Resolve for READING — copy, cut's clipboard half, duplicate.
   *
   * `store.get(placementId)` misses every recurring instance: its id is
   * `master#occurrenceStart`, which the store has never heard of, so ⌘C and
   * ⌘D were silently doing nothing on a repeating event. Resolving to the
   * master instead would be worse — you'd copy the whole series and paste
   * something that repeats forever.
   *
   * So an instance materialises as what it looks like: that occurrence, at
   * its own instants, DETACHED. Copying one standup gives you one standup.
   */
  const resolveForCopy = useCallback((ids?: readonly string[]): CalEvent[] => {
    const { state: s, store: st, order: ord, projected: proj } = latest.current;
    // reading order over the PLACEMENT ids — see `resolve`
    const rank = new Map<string, number>(ord.map((id, i) => [id, i]));
    const out: CalEvent[] = [];
    for (const id of [...(ids ?? s.ids)].sort(
      (a, b) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0),
    )) {
      const direct = st.get(id) ?? st.get(withoutSegment(id));
      if (direct) {
        out.push(direct);
        continue;
      }
      const placed = proj.find((e) => e.id === id) as PlacedOccurrence | undefined;
      const occ = placed?.occurrence;
      const master = occ && st.get(masterIdOf(id));
      if (!occ || !master) continue;
      const { rrule: _r, exdates: _x, recurrenceId: _i, ...rest } = master;
      out.push({ ...rest, start: occ.start, end: occ.end } as CalEvent);
    }
    return out;
  }, []);

  const selectedEvents = useCallback((): CalEvent[] => resolve(), [resolve]);

  /** Everything a bulk mutation is allowed to touch. */
  const editable = useCallback(
    (ids?: readonly string[]): CalEvent[] =>
      resolve(ids).filter((e) => !e.readOnly),
    [resolve],
  );

  /**
   * Where a paste lands, in priority order:
   *
   *  1. the **hovered slot** — if the pointer is over the grid, that is what
   *     "here" means, and it's snapped exactly like drag-create
   *  2. the **selected event's slot** — keyboard-only paste after ⌘C still
   *     has a target without reaching for the mouse
   *  3. the **anchor day**, date-only — which makes `rebaseEvents` keep every
   *     event's original time of day and move only the date. That is the
   *     documented fallback: "the original time on the current day".
   */
  const pasteTarget = useCallback((): Instant => {
    const { view: v, projected: p, state: s } = latest.current;
    const h = hover.current;
    if (h) return instantAt(v, h.col, h.startMin);
    const lead = s.lead ? p.find((e) => e.id === s.lead) : undefined;
    if (lead && !lead.allDay) return instantAt(v, lead.dayIndex, lead.startMin);
    return dateOnlyAt(v, v.todayIndex >= 0 ? v.todayIndex : 0);
  }, []);

  const insert = useCallback(
    (events: CalEvent[]) => {
      if (events.length === 0) return;
      // ONE batch: one persistence write, one onCommit, one ⌘Z
      latest.current.store.batch(
        events.map((event): KloqBatchOp => ({ type: "add", event })),
      );
      setState(replaceSelection(events.map((e) => e.id)));
      popIn(events.map((e) => e.id));
    },
    [popIn],
  );

  const copy = useCallback(
    (ids?: readonly string[]) => {
      const events = resolveForCopy(ids);
      if (events.length === 0) return;
      void writeEventsToClipboard(events, {
        locale: latest.current.g.locale,
        hour12: latest.current.g.hour12,
      });
    },
    [resolveForCopy],
  );

  const removeSelection = useCallback(
    (ids?: readonly string[]) => {
      const events = editable(ids);
      if (events.length === 0) return;
      latest.current.store.batch(
        events.map((e): KloqBatchOp => ({ type: "remove", id: e.id })),
      );
      setState((cur) =>
        ids ? removeFromSelection(cur, ids) : EMPTY_SELECTION,
      );
    },
    [editable],
  );

  const cut = useCallback(
    (ids?: readonly string[]) => {
      copy(ids);
      removeSelection(ids);
    },
    [copy, removeSelection],
  );

  const paste = useCallback(() => {
    const target = pasteTarget();
    void readEventsFromClipboard().then(({ events }) => {
      if (events.length === 0) return;
      insert(rebaseEvents(events, { target, newId: () => newEventId() }));
    });
  }, [pasteTarget, insert]);

  /**
   * ⌘D — duplicate in place. Deliberately does NOT touch the system
   * clipboard: duplicating shouldn't cost you whatever you had copied. The
   * internal buffer isn't touched either, for the same reason.
   */
  const duplicate = useCallback(() => {
    const events = resolveForCopy();
    if (events.length === 0) return;
    /* The copies land directly BELOW the whole selection — shifted by its
       total span, so a three-event copy doesn't interleave with its own
       original. If the span doesn't fit before the end of the day the copies
       land exactly on top instead, which is the context menu's rule too: a
       duplicate you can see and drag beats one silently clamped somewhere
       else. */
    const anchor = events[0]!;
    const span = anchor.allDay
      ? 0
      : Math.max(
          0,
          ...events.map((e) => (e.allDay ? 0 : wallMinutesBetween(anchor.start, e.end))),
        );
    const startMs = parseInstant(anchor.start);
    const fits =
      span > 0 &&
      !Number.isNaN(startMs) &&
      minutesOfDate(new Date(startMs)) + 2 * span <= latest.current.g.dayEndMin;
    const target = fits ? shiftInstant(anchor.start, { minutes: span }) : anchor.start;
    insert(rebaseEvents(events, { target }));
  }, [selectedEvents, insert]);

  const recolor = useCallback(
    (color: CalEvent["color"]) => {
      const events = editable();
      if (events.length === 0) return;
      latest.current.store.batch(
        events.map((e): KloqBatchOp => ({
          type: "update",
          id: e.id,
          patch: { color },
        })),
      );
    },
    [editable],
  );

  const nudge = useCallback(
    (delta: NudgeDelta) => {
      const events = editable();
      if (events.length === 0) return;
      const { g: settings, store: st } = latest.current;
      // refuse rather than clamp: clamping per event would collapse the
      // relative offsets that make a multi-selection a *shape*
      if (events.some((e) => outsideWindow(e, delta, settings))) return;
      st.batch(
        events.map((e): KloqBatchOp => ({
          type: "update",
          id: e.id,
          patch: {
            start: shiftInstant(e.start, delta),
            end: shiftInstant(e.end, delta),
          },
        })),
      );
    },
    [editable],
  );

  return useMemo<KloqSelectionHandle>(() => {
    const s = live;
    return {
      state: s,
      ids: s.ids,
      count: s.ids.length,
      lead: s.lead,
      has: (id) => isSelected(s, id),
      indexOf: (id) => selectionIndex(s, id),
      click: (id, mods) =>
        setState((cur) => applySelectionClick(cur, id, mods, latest.current.order)),
      setLead: (id) => setState(selectOnly(id)),
      replace: (ids) => setState(replaceSelection(ids)),
      selectAll: () => setState(selectAllIds(latest.current.order)),
      clear: () => setState(EMPTY_SELECTION),
      applyMarquee: (ids, additive) =>
        setState((cur) =>
          additive ? addToSelection(cur, ids) : replaceSelection(ids),
        ),
      extendTo: (id) =>
        setState((cur) =>
          applySelectionClick(cur, id, { range: true }, latest.current.order),
        ),
      selectedEvents,
      hover,
      copy,
      cut,
      paste,
      duplicate,
      remove: removeSelection,
      recolor,
      nudge,
    };
  }, [live, selectedEvents, copy, cut, paste, duplicate, removeSelection, recolor, nudge]);
}

/* ── context ───────────────────────────────────────────────────────── */

const SelectionContext = createContext<KloqSelectionHandle | null>(null);

export const SelectionProvider = SelectionContext.Provider;

/**
 * The live selection. Returns `null` outside a provider so a slot override
 * rendered standalone (or a test mounting a single block) doesn't throw —
 * every caller treats "no provider" as "single selection, as before".
 */
export function useKloqSelection(): KloqSelectionHandle | null {
  return useContext(SelectionContext);
}

/* ── modifiers ─────────────────────────────────────────────────────── */

interface ModifierEvent {
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
}

/**
 * Apple platforms fire `contextmenu` on ctrl+click, and the drag engine
 * already refuses to arm on `ctrlKey` for exactly that reason. So the toggle
 * modifier is ⌘ there and Ctrl everywhere else — reading Ctrl as "toggle" on
 * a Mac would put an event into the selection every time you opened its
 * right-click menu the Apple way.
 */
export function isAppleLike(): boolean {
  if (typeof navigator === "undefined") return false;
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  return /mac|iphone|ipad|ipod/i.test(
    nav.userAgentData?.platform || nav.platform || nav.userAgent || "",
  );
}

/** ⌘ on Apple, Ctrl elsewhere — "toggle this one". */
export const isToggleModifier = (e: ModifierEvent): boolean =>
  e.metaKey || (e.ctrlKey && !isAppleLike());

/** Normalise a pointer event's modifiers into the selection model's two. */
export function selectionModifiers(e: ModifierEvent): SelectionModifiers {
  return { toggle: isToggleModifier(e), range: e.shiftKey };
}

/** True when a click carries a selection modifier at all. */
export const hasSelectionModifier = (e: ModifierEvent): boolean =>
  isToggleModifier(e) || e.shiftKey;
