/**
 * The timeline's visible span. One continuous window rather than a day: 30-min
 * slots across a working day for room booking, day slots across a fortnight for
 * a roster, and later week slots across a quarter for a Gantt. The only thing
 * that changes between them is the divisor.
 */

import { createVerticalAxis, type KloqAxis } from "./axis";

export interface TimelineWindow {
  start: Date;
  end: Date;
  /** the snap and tick unit, in minutes */
  slotMinutes: number;
  /** px per slot, before zoom */
  pxPerSlot: number;
}

const MS_PER_MIN = 60_000;

export const DEFAULT_WINDOW: TimelineWindow = {
  start: new Date(new Date().setHours(8, 0, 0, 0)),
  end: new Date(new Date().setHours(18, 0, 0, 0)),
  slotMinutes: 30,
  pxPerSlot: 40,
};

const num = (v: number | undefined, fallback: number, lo: number, hi: number) =>
  v === undefined || !Number.isFinite(v)
    ? fallback
    : Math.min(hi, Math.max(lo, v));

/**
 * Validate and normalise. Junk is clamped, never thrown on, matching how
 * `createSettings` treats a bad config: a backwards range becomes one slot
 * wide rather than an error.
 */
export function resolveWindow(w: Partial<TimelineWindow> = {}): TimelineWindow {
  const slotMinutes = num(w.slotMinutes, DEFAULT_WINDOW.slotMinutes, 1, 43_200);
  const pxPerSlot = num(w.pxPerSlot, DEFAULT_WINDOW.pxPerSlot, 1, 2_000);
  const start = w.start ?? DEFAULT_WINDOW.start;
  const proposed = w.end ?? DEFAULT_WINDOW.end;
  const end =
    proposed.getTime() > start.getTime()
      ? proposed
      : new Date(start.getTime() + slotMinutes * MS_PER_MIN);
  return { start, end, slotMinutes, pxPerSlot };
}

/** Minutes from the window's start to an instant. Negative before it. */
export const minutesFromStart = (w: TimelineWindow, at: Date | number): number =>
  ((typeof at === "number" ? at : at.getTime()) - w.start.getTime()) / MS_PER_MIN;

/** The instant a minute offset names. */
export const instantAtMinute = (w: TimelineWindow, min: number): Date =>
  new Date(w.start.getTime() + min * MS_PER_MIN);

/**
 * The timeline's axis: time runs across, and the origin is the window start —
 * so minute 0 is the left edge, not midnight.
 *
 * The arithmetic is identical to the vertical axis with a zero origin, so it
 * reuses that implementation rather than restating it, and overrides only the
 * orientation.
 */
export function createHorizontalAxis(w: TimelineWindow): KloqAxis {
  const totalMin = minutesFromStart(w, w.end);
  const perHour = (w.pxPerSlot / w.slotMinutes) * 60;
  const base = createVerticalAxis({
    hourHeight: perHour,
    dayStartMin: 0,
    dayEndMin: totalMin,
  });
  return { ...base, orientation: "x" };
}

export interface Tick {
  /** minutes from the window start */
  min: number;
  label: string;
  /** does this tick get the heavier rule and the upper-tier label? */
  major: boolean;
}

/**
 * One tick per slot. "Major" is the next unit up: hour boundaries on a
 * sub-hour window, day boundaries on a sub-day one, and every tick on a window
 * whose slot is already a day or larger.
 */
export function ticksOf(w: TimelineWindow, locale?: string): Tick[] {
  const total = minutesFromStart(w, w.end);
  const count = Math.ceil(total / w.slotMinutes);
  const majorEvery = w.slotMinutes < 60 ? 60 : w.slotMinutes < 1440 ? 1440 : w.slotMinutes;
  const l = locale ?? "en-US";
  const ticks: Tick[] = [];
  for (let i = 0; i < count; i += 1) {
    const min = i * w.slotMinutes;
    const at = instantAtMinute(w, min);
    const absolute = at.getHours() * 60 + at.getMinutes();
    const major =
      majorEvery >= 1440
        ? absolute === 0 || w.slotMinutes >= 1440
        : absolute % majorEvery === 0;
    ticks.push({
      min,
      major,
      label:
        w.slotMinutes >= 1440
          ? at.toLocaleDateString(l, { weekday: "short", day: "numeric" })
          : at.toLocaleTimeString(l, { hour: "numeric", minute: "2-digit" }),
    });
  }
  return ticks;
}
