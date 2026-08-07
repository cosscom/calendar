/**
 * long-press.ts — the touch create gesture, as a value.
 *
 * Tier 4 item 22. On a mouse, "drag on empty grid" is unambiguous: there is
 * nothing else a press-and-move on the canvas could mean. On touch it
 * competes directly with scrolling the day, which is the single most common
 * thing a finger does on a calendar. So touch gets a different opener: hold
 * still for ~500ms and the create arms; move first and it was a scroll.
 *
 * The machine is pulled out of the engine and made pure for three reasons:
 *
 *  - it is the one piece of touch behaviour that can be tested without a
 *    touchscreen, and the engine cannot be
 *  - the timing/threshold relationship (move-before-timer cancels,
 *    timer-before-move arms, and neither can happen twice) is exactly the
 *    kind of thing that rots into a tangle of booleans inside a 1700-line
 *    file
 *  - the same machine drives the *affordance*: `longPressProgress` is what
 *    the charging ring reads, so what you see and what will happen are
 *    derived from one state rather than kept in sync
 *
 * The threshold is the engine's existing `DRAG_THRESHOLD_PX` (4px) on
 * purpose — "movement before the timer cancels into a scroll" must use the
 * same definition of movement the rest of the engine does, or a 3px wobble
 * would cancel a long press while not being enough to start a drag, and the
 * gesture would die with nothing to show for it.
 */

import { DRAG_THRESHOLD_PX } from "./calendar-types";

/** How long a finger has to sit still. Matches base-ui's context-menu delay. */
export const LONG_PRESS_MS = 500;

export type LongPressPhase = "pending" | "armed" | "cancelled";

export interface LongPressState {
  readonly phase: LongPressPhase;
  /** where the finger went down */
  readonly x: number;
  readonly y: number;
  /** `performance.now()` at pointerdown */
  readonly startedAt: number;
  readonly delayMs: number;
  readonly movePx: number;
}

export interface LongPressOptions {
  delayMs?: number;
  movePx?: number;
}

/** Which pointer types get the long-press opener rather than drag-on-empty. */
export function wantsLongPress(pointerType: string | undefined): boolean {
  return pointerType === "touch" || pointerType === "pen";
}

export function beginLongPress(
  x: number,
  y: number,
  startedAt: number,
  opts: LongPressOptions = {},
): LongPressState {
  return {
    phase: "pending",
    x,
    y,
    startedAt,
    delayMs: opts.delayMs ?? LONG_PRESS_MS,
    movePx: opts.movePx ?? DRAG_THRESHOLD_PX,
  };
}

/**
 * The finger moved.
 *
 * Only a PENDING press can be cancelled by movement — once armed, movement is
 * the drag itself (you long-press, then drag to size the event without
 * lifting), and re-cancelling there would make the gesture impossible to
 * complete. Returns the same object when nothing changes so the caller can
 * compare by identity and skip work.
 */
export function longPressMove(
  s: LongPressState,
  x: number,
  y: number,
): LongPressState {
  if (s.phase !== "pending") return s;
  if (Math.hypot(x - s.x, y - s.y) < s.movePx) return s;
  return { ...s, phase: "cancelled" };
}

/** Time passed. Arms the press once the delay is up, exactly once. */
export function longPressTick(s: LongPressState, now: number): LongPressState {
  if (s.phase !== "pending") return s;
  if (now - s.startedAt < s.delayMs) return s;
  return { ...s, phase: "armed" };
}

/** Give up — a lift, a second finger, a `pointercancel`. */
export function cancelLongPress(s: LongPressState): LongPressState {
  return s.phase === "cancelled" ? s : { ...s, phase: "cancelled" };
}

/**
 * 0 → 1 while pending; 1 once armed; 0 once cancelled.
 *
 * The cancelled case returning 0 rather than "whatever it had reached" is
 * what lets the affordance be a pure function of state: a cancelled press
 * collapses its ring instead of freezing it part-drawn.
 */
export function longPressProgress(s: LongPressState, now: number): number {
  if (s.phase === "armed") return 1;
  if (s.phase === "cancelled") return 0;
  if (s.delayMs <= 0) return 1;
  return Math.min(1, Math.max(0, (now - s.startedAt) / s.delayMs));
}

export const isPending = (s: LongPressState | null): boolean =>
  s?.phase === "pending";
export const isArmed = (s: LongPressState | null): boolean =>
  s?.phase === "armed";
