/**
 * selection — the multi-select model, as pure data.
 *
 * Selection used to be one `selectedId: string | null`. It is now an ordered
 * set with two cursors, because the three gestures people expect from every
 * other canvas need exactly that much state:
 *
 *  - **click** replaces the set and moves both cursors
 *  - **⌘/Ctrl-click** toggles one id and moves the anchor to it
 *  - **⇧-click** extends from the ANCHOR to the clicked id, in *reading order*
 *
 * `anchor` is the pivot a range extends from; `lead` is the most recently
 * touched id — the one the event panel opens, the one `aria-pressed` reads
 * back, and the one the old `selectedId` prop maps onto. Keeping them apart is
 * what makes ⇧-click-then-⇧-click-again re-extend from the original pivot
 * rather than ratcheting outward one click at a time.
 *
 * Everything here is pure and immutable: no DOM, no React, no store. The
 * ordering a range extends along is passed IN (`order`), because "reading
 * order" is a view question — column then start time — and the model has no
 * business projecting events to answer it.
 */

import type { PlacedEvent } from "./calendar-types";

/**
 * An ordered, deduped set of event ids plus its two cursors.
 *
 * `ids` is in *selection* order (insertion), not reading order — it is what
 * a bulk operation iterates and what "3 events" counts. Reading order only
 * ever matters inside `extendTo`, which takes it as an argument.
 */
export interface SelectionState {
  readonly ids: readonly string[];
  /** the pivot ⇧-click extends from; `null` when the selection is empty */
  readonly anchor: string | null;
  /** the most recently touched id — the panel target, the roving-tabindex one */
  readonly lead: string | null;
}

export const EMPTY_SELECTION: SelectionState = Object.freeze({
  ids: Object.freeze([]) as readonly string[],
  anchor: null,
  lead: null,
});

/** Modifier keys, normalised. ⌘ on macOS and Ctrl elsewhere are one concept. */
export interface SelectionModifiers {
  /** ⌘ or Ctrl — toggle this id in place */
  toggle?: boolean;
  /** ⇧ — extend from the anchor */
  range?: boolean;
}

const uniq = (ids: readonly string[]): string[] => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
};

/** Build a selection from an id list. The last id becomes both cursors. */
export function selectionFrom(
  ids: readonly string[],
  cursors?: { anchor?: string | null; lead?: string | null },
): SelectionState {
  const next = uniq(ids);
  if (next.length === 0) return EMPTY_SELECTION;
  const last = next[next.length - 1]!;
  const has = (id: string | null | undefined) =>
    id != null && next.includes(id) ? id : null;
  return {
    ids: next,
    anchor: has(cursors?.anchor) ?? last,
    lead: has(cursors?.lead) ?? last,
  };
}

export const isSelected = (sel: SelectionState, id: string): boolean =>
  sel.ids.includes(id);

export const selectionSize = (sel: SelectionState): number => sel.ids.length;

export const isMultiSelection = (sel: SelectionState): boolean =>
  sel.ids.length > 1;

/**
 * Where `id` sits in the selection, 1-based, for an accessible name like
 * "2 of 3 selected". `0` when it isn't selected.
 */
export const selectionIndex = (sel: SelectionState, id: string): number =>
  sel.ids.indexOf(id) + 1;

/** Replace the whole selection with exactly one id (a plain click). */
export function selectOnly(id: string | null): SelectionState {
  return id === null ? EMPTY_SELECTION : { ids: [id], anchor: id, lead: id };
}

/** Replace the selection wholesale, keeping no cursors from before. */
export function replaceSelection(ids: readonly string[]): SelectionState {
  return selectionFrom(ids);
}

export const clearSelection = (): SelectionState => EMPTY_SELECTION;

/** Add ids, keeping existing order; the last added becomes the lead. */
export function addToSelection(
  sel: SelectionState,
  ids: readonly string[],
): SelectionState {
  if (ids.length === 0) return sel;
  const next = uniq([...sel.ids, ...ids]);
  if (next.length === sel.ids.length && sel.lead === ids[ids.length - 1])
    return sel;
  const last = ids[ids.length - 1]!;
  return { ids: next, anchor: sel.anchor ?? last, lead: last };
}

/**
 * Remove ids. When a cursor is removed it falls back to the last surviving
 * id — never to a dangling reference, which is what makes a subsequent
 * ⇧-click still have somewhere to extend from.
 */
export function removeFromSelection(
  sel: SelectionState,
  ids: readonly string[],
): SelectionState {
  if (ids.length === 0) return sel;
  const drop = new Set(ids);
  const next = sel.ids.filter((id) => !drop.has(id));
  if (next.length === sel.ids.length) return sel;
  return selectionFrom(next, { anchor: sel.anchor, lead: sel.lead });
}

/** ⌘/Ctrl-click: flip one id's membership, and make it the new pivot. */
export function toggleSelection(
  sel: SelectionState,
  id: string,
): SelectionState {
  if (!isSelected(sel, id)) return addToSelection(sel, [id]);
  const next = sel.ids.filter((x) => x !== id);
  if (next.length === 0) return EMPTY_SELECTION;
  // the pivot moves to the id you just touched even though it left the set:
  // it can't, so it falls back to whatever is still there
  return selectionFrom(next, { anchor: sel.anchor, lead: sel.lead });
}

/**
 * ⇧-click: select the inclusive run between the anchor and `id`, in reading
 * order. With no anchor (nothing selected yet) this degrades to a plain
 * click, which is what every file list does.
 *
 * `order` is the visible events in reading order. Ids missing from it are
 * treated as unreachable — a range can only cover what's on screen, which is
 * the same rule `⌘A` follows.
 */
export function extendSelection(
  sel: SelectionState,
  id: string,
  order: readonly string[],
): SelectionState {
  const anchor = sel.anchor;
  if (anchor === null) return selectOnly(id);
  const a = order.indexOf(anchor);
  const b = order.indexOf(id);
  if (a < 0 || b < 0) return selectOnly(id);
  const [lo, hi] = a <= b ? [a, b] : [b, a];
  const run = order.slice(lo, hi + 1);
  // the anchor is deliberately preserved so a second ⇧-click re-extends from
  // the original pivot rather than from where the last one landed
  return { ids: run, anchor, lead: id };
}

/** The one entry point a click handler needs. */
export function applySelectionClick(
  sel: SelectionState,
  id: string,
  mods: SelectionModifiers,
  order: readonly string[],
): SelectionState {
  if (mods.range) return extendSelection(sel, id, order);
  if (mods.toggle) return toggleSelection(sel, id);
  return selectOnly(id);
}

/** ⌘A — everything currently on screen, in reading order. */
export function selectAll(order: readonly string[]): SelectionState {
  return selectionFrom(order);
}

/**
 * Drop ids that no longer exist (deleted, filtered out, scrolled out of the
 * visible range). Returns the SAME object when nothing changed, so it is safe
 * to call on every render.
 */
export function retainSelection(
  sel: SelectionState,
  existing: Iterable<string>,
): SelectionState {
  const live = existing instanceof Set ? existing : new Set(existing);
  const next = sel.ids.filter((id) => live.has(id));
  if (next.length === sel.ids.length) return sel;
  if (next.length === 0) return EMPTY_SELECTION;
  return selectionFrom(next, { anchor: sel.anchor, lead: sel.lead });
}

/* ── reading order ─────────────────────────────────────────────────── */

/**
 * Reading order for a set of placements: column first, then start time, then
 * end time, then id. This is the order ⇧-click extends along and the order
 * ⌘A selects in, so it has to be total and stable — hence the id tiebreak.
 *
 * All-day events sort BEFORE timed ones in the same column, which is where
 * they're drawn.
 */
export function selectionOrder(events: readonly PlacedEvent[]): string[] {
  return [...events]
    .sort(
      (a, b) =>
        a.dayIndex - b.dayIndex ||
        Number(b.allDay) - Number(a.allDay) ||
        a.startMin - b.startMin ||
        a.endMin - b.endMin ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    )
    .map((e) => e.id);
}

/* ── marquee hit testing ───────────────────────────────────────────── */

/** A drag rectangle in canvas pixels. Not required to be normalised. */
export interface MarqueeRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** Canvas geometry the hit test needs — the same numbers the grid draws with. */
export interface MarqueeGeometry {
  /** visible column count */
  dayCount: number;
  /** canvas width in px */
  width: number;
  /** absolute minutes-from-midnight → y, i.e. `settings.minutesToPx` */
  minutesToPx: (min: number) => number;
}

const norm = (r: MarqueeRect): MarqueeRect => ({
  x1: Math.min(r.x1, r.x2),
  y1: Math.min(r.y1, r.y2),
  x2: Math.max(r.x1, r.x2),
  y2: Math.max(r.y1, r.y2),
});

/**
 * Ids whose blocks the marquee touches.
 *
 * **Touch, not contain.** Notion, Figma and every OS file manager select on
 * intersection; requiring full containment makes a tall event impossible to
 * catch without dragging past both its edges, which on a 24-hour canvas means
 * scrolling. A zero-area marquee (a click that never moved) selects nothing —
 * the intent threshold means it never gets this far anyway, but the pure
 * function shouldn't depend on that.
 *
 * Column geometry is the block's *cell*, not its overlap-cluster slice: a
 * marquee dragged down an empty part of a column should still catch the
 * half-width events in it. Widening to the cell is the forgiving reading, and
 * it's the one that matches what the user pointed at.
 */
export function eventsInMarquee(
  rect: MarqueeRect,
  events: readonly PlacedEvent[],
  geom: MarqueeGeometry,
): string[] {
  const r = norm(rect);
  if (r.x2 - r.x1 <= 0 && r.y2 - r.y1 <= 0) return [];
  const colWidth = geom.dayCount > 0 ? geom.width / geom.dayCount : 0;
  const hit: string[] = [];
  for (const e of events) {
    if (e.allDay) continue; // the lane is a different surface with its own rect
    const left = e.dayIndex * colWidth;
    const right = (e.endDayIndex + 1) * colWidth;
    if (right <= r.x1 || left >= r.x2) continue;
    const top = geom.minutesToPx(e.startMin);
    const bottom = geom.minutesToPx(e.endMin);
    if (bottom <= r.y1 || top >= r.y2) continue;
    hit.push(e.id);
  }
  return hit;
}
