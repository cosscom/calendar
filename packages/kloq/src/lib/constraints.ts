/**
 * constraints — how the grid says "not here".
 *
 * Until now nothing could refuse a drop. Every gesture the engine armed
 * committed somewhere, and the only thing that ever stopped a block was the
 * drawn day window (`clampMinutes`). A calendar that cannot express "no
 * meetings before 9am", "this room is booked", or "you cannot schedule in the
 * past" is missing the constraint half of scheduling entirely.
 *
 * This module is the PURE half. It knows nothing about pointers, columns,
 * pixels or React: it takes slots as real `Date` pairs and answers yes/no.
 * The engine's column↔instant bridge lives in `use-drag-engine.ts`, the paint
 * lives in `calendar/time-shade.tsx`, and the sentence lives in `announce.ts`.
 *
 * Shaped exactly like `lib/calendar-config.ts`: an all-optional INPUT
 * (`KloqConstraints`) that a host passes, one resolver (`createConstraints`)
 * that fills in defaults and never throws, and a resolved object
 * (`Constraints`) that everything downstream reads — including the drag
 * engine, out of its options ref, inside the rAF loop.
 *
 * ## The one rule
 *
 * > **A constraint restricts what a gesture NEWLY OCCUPIES. Nothing is ever
 * > trapped: any region the event already covered is exempt.**
 *
 * Every per-gesture difference below falls out of that single sentence rather
 * than being legislated case by case, which is what keeps the rules from
 * drifting apart as gestures are added:
 *
 *  - **create** — nothing was occupied before, so the WHOLE body is checked.
 *    A drag-create grows up to the edge of a disabled region and stops.
 *  - **move** — the event relocates wholesale, so in the normal case (origin
 *    and target disjoint) the whole body is checked, exactly as you'd expect.
 *    The exemption only shows itself when target and origin overlap — nudging
 *    an event that is *already* half inside a disabled region checks only the
 *    sliver it newly enters, so it can be slid out but not pushed deeper.
 *  - **resize** — the swept delta between the old edge and the new one. This
 *    is the case the exemption is really for: **growing** an event across a
 *    disabled boundary is refused at the boundary, and **shrinking** is always
 *    allowed, because a shrink occupies nothing new. Checking "the resulting
 *    body" instead would freeze an event that already overlaps a disabled
 *    region — it could not even be made smaller — which is a trap, not a
 *    constraint.
 *  - **lane-move / lane-resize** — the same two rules at day granularity, on
 *    all-day slots.
 *  - **duplicate** (⌥-drag, ⌘D) and **paste** — these MAKE A NEW EVENT. The
 *    source's occupancy is not the copy's, so there is no exemption and the
 *    whole body is checked, even where a plain move of the same event over
 *    the same pixels would have been allowed. That difference is real and
 *    intended: moving your own meeting out of a blocked hour is fine; leaving
 *    a second copy inside it is not.
 *
 * `canDrop` is deliberately outside all of that. It is the host's whole-drop
 * veto: it is called once, with the COMPLETE target and the event being
 * dropped, never with a sub-slice, and never for a create (there is no event
 * yet to hand it).
 *
 * ## Cost
 *
 * `createConstraints({})` returns an object whose `active` flag is `false`,
 * and every entry point short-circuits on it. The default path — which is
 * every host that never passes a constraint — is one boolean read per frame
 * and zero allocation. When constraints ARE active the engine memoises each
 * probe on the snapped column-space target, so the host's predicates are
 * called on snap-boundary crossings (a few times a second), not 60 times.
 */

import {
  addDays,
  startOfLocalDay,
  type CalEvent,
  type DayColumns,
} from "./calendar-types";
import { MINUTES_PER_DAY } from "./date-math";

/* ── the input ─────────────────────────────────────────────────────── */

/**
 * A window of time a gesture wants to occupy. `end` is EXCLUSIVE, the same
 * convention the store uses for an all-day `end`.
 *
 * For `allDay` slots `start` is local midnight of the first day and `end` is
 * local midnight after the last — a calendar day, not a moment.
 */
export interface Slot {
  start: Date;
  /** exclusive */
  end: Date;
  allDay: boolean;
}

/** Every gesture that can be refused. */
export type ConstraintGesture =
  | "create"
  | "move"
  | "resize"
  | "lane-move"
  | "lane-resize"
  | "duplicate"
  | "paste";

/**
 * Does this gesture get the "already occupied" exemption?
 *
 * `false` for the three that produce a NEW event — see the module docs. Kept
 * as a table rather than an `if` chain so adding a gesture forces a decision
 * at the type level.
 */
export const EXEMPTS_ORIGIN: Record<ConstraintGesture, boolean> = {
  create: false,
  move: true,
  resize: true,
  "lane-move": true,
  "lane-resize": true,
  duplicate: false,
  paste: false,
};

/** Constraints as a host passes them — every field optional. */
export interface KloqConstraints {
  /**
   * Nothing may be created, moved, resized or pasted so that it starts before
   * this instant. Inclusive: a slot starting exactly at `minDate` is allowed;
   * a slot *ending* exactly at `minDate` lies entirely before it and is not.
   *
   * All-day slots are compared at DAY granularity — `minDate` of 10am today
   * still permits an all-day event on today, because a date-only slot is a
   * calendar day and not a moment.
   */
  minDate?: Date;
  /**
   * The mirror of `minDate`, on the exclusive end: a slot ending exactly at
   * `maxDate` is allowed, one starting exactly at `maxDate` is not. All-day
   * slots may run to the end of `maxDate`'s day.
   */
  maxDate?: Date;
  /**
   * "No meetings here." Called with a slot the calendar is asking about;
   * return `true` to refuse it.
   *
   * Called with sub-slices of a gesture's target (see the module docs), so it
   * must answer for any window, not just whole events. It is also what the
   * grid PAINTS: `disabledBands` samples it across the visible range at the
   * snap resolution to draw the hatched regions, so it should be cheap and
   * must be pure — the same slot has to give the same answer.
   */
  isSlotDisabled?(slot: Slot): boolean;
  /**
   * The whole-drop veto, for anything `isSlotDisabled` cannot see — a rule
   * about the EVENT, not about the time. "This room only takes events under
   * an hour", "a read-only calendar can't receive drops", "not on top of
   * another attendee's conflict".
   *
   * Called once per gesture with the complete target, never with a slice,
   * and never for a create.
   */
  canDrop?(event: CalEvent, target: Slot): boolean;
}

/* ── the resolved object ───────────────────────────────────────────── */

/** Resolved, validated constraints plus the predicates, always callable. */
export interface Constraints {
  /**
   * Is there any constraint at all? THE fast path: every entry point returns
   * "allowed" on `!active` before touching a `Date`, so a host that passes
   * nothing costs one boolean read per frame.
   */
  readonly active: boolean;
  /** epoch ms; `-Infinity` when the host passed no (valid) `minDate` */
  readonly minTime: number;
  /** epoch ms; `+Infinity` when the host passed no (valid) `maxDate` */
  readonly maxTime: number;
  /** `minTime` floored to its local day — the all-day comparison point */
  readonly minDayTime: number;
  /** the exclusive end of `maxTime`'s local day */
  readonly maxDayTime: number;
  readonly hasBounds: boolean;
  readonly hasSlotRule: boolean;
  readonly hasDropRule: boolean;
  /** `false` when the host passed no rule — never throws, never undefined */
  isSlotDisabled(slot: Slot): boolean;
  /** `true` when the host passed no rule */
  canDrop(event: CalEvent, target: Slot): boolean;
}

/** A finite `Date` or nothing. Invalid dates are dropped, never thrown on. */
function timeOf(d: Date | undefined, fallback: number): number {
  if (!(d instanceof Date)) return fallback;
  const t = d.getTime();
  return Number.isFinite(t) ? t : fallback;
}

/**
 * Resolve host constraints into the object everything downstream reads.
 *
 * Same contract as `createSettings`: invalid input degrades rather than
 * throwing. An unparseable `minDate` is treated as no `minDate`; a
 * `minDate` after `maxDate` leaves a window nothing fits in, which is
 * refusal-of-everything and is a coherent (if unhelpful) thing for a host to
 * have asked for — the engine simply never advances and every drop springs
 * back, rather than the calendar exploding.
 */
export function createConstraints(c: KloqConstraints = {}): Constraints {
  const minTime = timeOf(c.minDate, -Infinity);
  const maxTime = timeOf(c.maxDate, Infinity);
  const hasBounds = minTime !== -Infinity || maxTime !== Infinity;
  const hasSlotRule = typeof c.isSlotDisabled === "function";
  const hasDropRule = typeof c.canDrop === "function";

  const slotRule = c.isSlotDisabled;
  const dropRule = c.canDrop;

  return {
    active: hasBounds || hasSlotRule || hasDropRule,
    minTime,
    maxTime,
    minDayTime:
      minTime === -Infinity
        ? -Infinity
        : startOfLocalDay(new Date(minTime)).getTime(),
    maxDayTime:
      maxTime === Infinity
        ? Infinity
        : addDays(startOfLocalDay(new Date(maxTime)), 1).getTime(),
    hasBounds,
    hasSlotRule,
    hasDropRule,
    isSlotDisabled: slotRule ? (slot) => slotRule(slot) === true : () => false,
    canDrop: dropRule ? (e, t) => dropRule(e, t) !== false : () => true,
  };
}

/** The constraints a calendar has when the host passes none. */
export const NO_CONSTRAINTS: Constraints = createConstraints();

/* ── evaluating one slot ───────────────────────────────────────────── */

/**
 * Is this slot inside `[minDate, maxDate]`?
 *
 * Half-open on both sides in the way that matches how a slot is half-open:
 * the slot must start no earlier than the floor and end no later than the
 * ceiling. So a slot that ENDS exactly at `minDate` is out (it is entirely
 * before it), and a slot that ends exactly at `maxDate` is in.
 */
export function withinBounds(c: Constraints, slot: Slot): boolean {
  if (!c.hasBounds) return true;
  const lo = slot.allDay ? c.minDayTime : c.minTime;
  const hi = slot.allDay ? c.maxDayTime : c.maxTime;
  return slot.start.getTime() >= lo && slot.end.getTime() <= hi;
}

/** Bounds and the host's slot rule together. `canDrop` is NOT part of this. */
export function slotAllowed(c: Constraints, slot: Slot): boolean {
  if (!c.active) return true;
  if (!withinBounds(c, slot)) return false;
  return !c.isSlotDisabled(slot);
}

/**
 * The parts of `target` that `origin` did not already cover — 0, 1 or 2
 * pieces. This is the whole of the "nothing is trapped" rule.
 *
 * With no origin, or an origin of a different all-day-ness (a promotion), the
 * target is entirely new.
 */
export function newlyOccupied(target: Slot, origin?: Slot): Slot[] {
  if (!origin || origin.allDay !== target.allDay) return [target];
  const ts = target.start.getTime();
  const te = target.end.getTime();
  const os = origin.start.getTime();
  const oe = origin.end.getTime();
  if (oe <= ts || os >= te) return [target]; // disjoint
  const out: Slot[] = [];
  if (ts < os)
    out.push({ start: target.start, end: new Date(os), allDay: target.allDay });
  if (te > oe)
    out.push({ start: new Date(oe), end: target.end, allDay: target.allDay });
  return out;
}

/* ── evaluating a gesture ──────────────────────────────────────────── */

/** What a gesture is asking the calendar for. */
export interface DropRequest {
  gesture: ConstraintGesture;
  /** everything the event will occupy once the gesture lands */
  target: Slot;
  /** what it occupied before; absent for create and paste */
  origin?: Slot;
  /** the event being moved/resized/duplicated/pasted; absent for a create */
  event?: CalEvent;
}

/** Why a drop was refused. `slot` is the offending piece, for the copy. */
export interface Refusal {
  gesture: ConstraintGesture;
  reason: "bounds" | "disabled" | "canDrop";
  slot: Slot;
}

/**
 * Evaluate a gesture. `null` means allowed — the shape is deliberately
 * "reason or nothing" rather than a boolean, because the refusal reason is
 * what the announcement and any future host callback need.
 */
export function refusalOf(c: Constraints, req: DropRequest): Refusal | null {
  if (!c.active) return null;
  const { gesture, target } = req;

  if (c.hasBounds || c.hasSlotRule) {
    const origin = EXEMPTS_ORIGIN[gesture] ? req.origin : undefined;
    for (const piece of newlyOccupied(target, origin)) {
      if (!withinBounds(c, piece))
        return { gesture, reason: "bounds", slot: piece };
      if (c.hasSlotRule && c.isSlotDisabled(piece))
        return { gesture, reason: "disabled", slot: piece };
    }
  }

  /* The host's veto, last: it is the most expensive and the most likely to
     want a fully-formed target. Never called without an event — a create has
     nothing to hand it, which is exactly why `isSlotDisabled` exists. */
  if (c.hasDropRule && req.event && !c.canDrop(req.event, target))
    return { gesture, reason: "canDrop", slot: target };

  return null;
}

/** `refusalOf` as a predicate, for call sites that only need yes/no. */
export function allows(c: Constraints, req: DropRequest): boolean {
  return refusalOf(c, req) === null;
}

/* ── column space ──────────────────────────────────────────────────── */

/**
 * Build a timed slot from the engine's column space.
 *
 * `toInstant` is injected rather than imported so this stays pure and
 * zone-agnostic: the engine passes `settings.fromDisplay`, which reads a
 * wall-clock `Date` in the DISPLAY zone and returns epoch ms. Omit it and the
 * browser's own clock is used, which is what every test wants.
 */
export function timedSlot(
  view: DayColumns,
  col: number,
  startMin: number,
  endMin: number,
  toInstant: (d: Date) => number = (d) => d.getTime(),
): Slot {
  const day = view.days[Math.max(0, Math.min(view.days.length - 1, col))];
  const base = startOfLocalDay(day);
  const s = new Date(base);
  s.setMinutes(s.getMinutes() + Math.round(startMin));
  const e = new Date(base);
  e.setMinutes(e.getMinutes() + Math.round(endMin));
  return { start: new Date(toInstant(s)), end: new Date(toInstant(e)), allDay: false };
}

/**
 * Build an all-day slot spanning columns `[startCol, endCol]` INCLUSIVE — the
 * lane's own convention. No zone conversion: a date-only slot is a calendar
 * day, and a calendar day is the same day everywhere.
 */
export function allDaySlot(view: DayColumns, startCol: number, endCol: number): Slot {
  const n = view.days.length - 1;
  const a = Math.max(0, Math.min(n, Math.min(startCol, endCol)));
  const b = Math.max(0, Math.min(n, Math.max(startCol, endCol)));
  return {
    start: startOfLocalDay(view.days[a]),
    end: addDays(startOfLocalDay(view.days[b]), 1),
    allDay: true,
  };
}

/* ── painting ──────────────────────────────────────────────────────── */

/**
 * A contiguous run of refused minutes in one visible column — what
 * `time-shade.tsx` hatches.
 */
export interface DisabledBand {
  /** visible column */
  dayIndex: number;
  /** absolute minutes from midnight, inclusive */
  startMin: number;
  /** absolute minutes from midnight, exclusive */
  endMin: number;
}

export interface BandOptions {
  /** first drawn minute (`settings.dayStartMin`) */
  dayStartMin?: number;
  /** last drawn minute, exclusive (`settings.dayEndMin`) */
  dayEndMin?: number;
  /**
   * Sampling resolution. The bands are what the user SEES, and what they see
   * has to line up with where the drag actually stops — which is the snap
   * grid — so this defaults to 15 and callers pass `settings.snapMinutes`.
   * A host whose rule changes on a finer boundary than the snap can never be
   * dragged to that boundary anyway.
   */
  stepMinutes?: number;
  /** `settings.fromDisplay`; omit for the browser's clock */
  toInstant?: (d: Date) => number;
}

/**
 * Every refused region in the visible range, merged into runs.
 *
 * Sampled rather than solved: `isSlotDisabled` is an arbitrary host predicate,
 * so there is nothing to solve. It is called `dayCount × (dayMinutes / step)`
 * times — 672 for a default week — from a `useMemo` in the shade, never from
 * the rAF loop.
 *
 * Returns `[]` immediately when nothing is constrained.
 */
export function disabledBands(
  view: DayColumns,
  c: Constraints,
  opts: BandOptions = {},
): DisabledBand[] {
  if (!c.active || !(c.hasBounds || c.hasSlotRule)) return [];
  const from = opts.dayStartMin ?? 0;
  const to = opts.dayEndMin ?? MINUTES_PER_DAY;
  const step = Math.max(1, Math.round(opts.stepMinutes ?? 15));
  const bands: DisabledBand[] = [];

  for (let col = 0; col < view.days.length; col++) {
    let runStart: number | null = null;
    for (let min = from; min < to; min += step) {
      const end = Math.min(to, min + step);
      const blocked = !slotAllowed(c, timedSlot(view, col, min, end, opts.toInstant));
      if (blocked) {
        if (runStart === null) runStart = min;
      } else if (runStart !== null) {
        bands.push({ dayIndex: col, startMin: runStart, endMin: min });
        runStart = null;
      }
    }
    if (runStart !== null) bands.push({ dayIndex: col, startMin: runStart, endMin: to });
  }
  return bands;
}

/**
 * Which columns refuse an all-day event outright — the lane's equivalent of
 * `disabledBands`. Exposed for the all-day lane; the shade does not draw it.
 */
export function disabledAllDayColumns(view: DayColumns, c: Constraints): number[] {
  if (!c.active || !(c.hasBounds || c.hasSlotRule)) return [];
  const out: number[] = [];
  for (let col = 0; col < view.days.length; col++)
    if (!slotAllowed(c, allDaySlot(view, col, col))) out.push(col);
  return out;
}
