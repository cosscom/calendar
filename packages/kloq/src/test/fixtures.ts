import type { CalEvent } from "../lib/calendar-types";
import { formatInstant, resolveView } from "../lib/calendar-types";
import { projectEvents } from "../lib/projection";

/** Wednesday 12 Aug 2026 — the week is Mon 10 … Sun 16. */
export const ANCHOR = new Date(2026, 7, 12);

export const at = (day: number, h: number, m = 0) =>
  formatInstant(new Date(2026, 7, 10 + day, h, m));

export function timed(
  id: string,
  day: number,
  startH: number,
  endH: number,
  extra: Partial<CalEvent> = {},
): CalEvent {
  return {
    id,
    title: id,
    start: at(day, startH),
    end: at(day, endH),
    ...extra,
  } as CalEvent;
}

export function week() {
  return resolveView("week", 1, ANCHOR);
}

export function place(events: CalEvent[], bounds?: { dayStartMin?: number; dayEndMin?: number }) {
  return projectEvents(events, week(), { ...bounds, expand: false });
}

export function keydown(
  target: EventTarget,
  key: string,
  mods: Partial<Pick<KeyboardEvent, "altKey" | "shiftKey" | "metaKey" | "ctrlKey">> = {},
) {
  const e = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...mods });
  target.dispatchEvent(e);
  return e;
}
