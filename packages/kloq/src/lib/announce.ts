/**
 * announce — live-region copy, pure. One sentence, no trailing period (some voices read "dot");
 * spoken by `calendar/live-region.tsx`, on commit, never per frame.
 *
 * Every builder takes the translator last and reads in English without it.
 */

import { EN_T, type KloqTranslate } from "./i18n";

interface EventRef {
  title?: string;
}

export interface WhenRef {
  day?: string;
  time?: string;
  /** when true, `time` is ignored */
  allDay?: boolean;
}

export function eventName(e: EventRef | undefined, t: KloqTranslate = EN_T): string {
  const title = e?.title?.trim();
  return title ? title : t("event_untitled_name");
}

/** English only — `"3 events"`. Translated code calls `t.n()` on a plural key instead. */
export function count(n: number, singular: string, plural = `${singular}s`): string {
  return `${n} ${n === 1 ? singular : plural}`;
}

export function describeWhen(when: WhenRef | undefined, t: KloqTranslate = EN_T): string {
  if (!when) return "";
  if (when.allDay) {
    return when.day
      ? t("announce_when_day_all_day", { day: when.day })
      : t("announce_when_all_day");
  }
  if (when.day && when.time) return t("announce_when_day_time", { day: when.day, time: when.time });
  return when.day ?? when.time ?? "";
}

export function announceMoved(e: EventRef, when: WhenRef, t: KloqTranslate = EN_T): string {
  const event = eventName(e, t);
  const tail = describeWhen(when, t);
  return tail ? t("announce_moved_to", { event, when: tail }) : t("announce_moved", { event });
}

export function announceResized(e: EventRef, when: WhenRef, t: KloqTranslate = EN_T): string {
  const event = eventName(e, t);
  const tail = describeWhen(when, t);
  return tail ? t("announce_resized_to", { event, when: tail }) : t("announce_resized", { event });
}

export function announceSpanned(e: EventRef, when: WhenRef, t: KloqTranslate = EN_T): string {
  const event = eventName(e, t);
  const tail = describeWhen(when, t);
  return tail ? t("announce_spans_when", { event, when: tail }) : t("announce_spans", { event });
}

export function announceCreated(e: EventRef, when: WhenRef, t: KloqTranslate = EN_T): string {
  const tail = describeWhen(when, t);
  const event = e.title?.trim();
  if (!event) return tail ? t("announce_created_new_at", { when: tail }) : t("announce_created_new");
  return tail ? t("announce_created_at", { event, when: tail }) : t("announce_created", { event });
}

export function announceDuplicated(e: EventRef, when: WhenRef, t: KloqTranslate = EN_T): string {
  const event = eventName(e, t);
  const tail = describeWhen(when, t);
  return tail
    ? t("announce_duplicated_to", { event, when: tail })
    : t("announce_duplicated", { event });
}

/** Several at once: the store knows how many, not where each landed. */
export function announceDuplicatedMany(n: number, t: KloqTranslate = EN_T): string {
  return t.n("announce_events_duplicated", n);
}

export function announceDeleted(events: readonly EventRef[], t: KloqTranslate = EN_T): string {
  if (events.length === 0) return "";
  if (events.length === 1) return t("announce_deleted", { event: eventName(events[0], t) });
  return t.n("announce_events_deleted", events.length);
}

const COLORS = ["blue", "violet", "emerald", "amber", "rose"] as const;

/** An event colour's name in the calendar's language; a host's own colour word is said as written. */
export function colorName(color: string, t: KloqTranslate = EN_T): string {
  const known = COLORS.find((c) => c === color);
  return known ? t(`color_${known}`) : color;
}

export function announceColor(
  events: readonly EventRef[],
  colorId: string,
  t: KloqTranslate = EN_T,
): string {
  if (events.length === 0) return "";
  const color = colorName(colorId, t);
  if (events.length === 1) return t("announce_color", { event: eventName(events[0], t), color });
  return t.n("announce_events_color", events.length, { color });
}

export function announceCalendar(e: EventRef, calendar: string, t: KloqTranslate = EN_T): string {
  return t("announce_calendar", { event: eventName(e, t), calendar });
}

export function announceAllDay(
  e: EventRef,
  allDay: boolean,
  when?: WhenRef,
  t: KloqTranslate = EN_T,
): string {
  const event = eventName(e, t);
  if (!allDay) {
    const tail = describeWhen(when, t);
    return tail ? t("announce_timed_to", { event, when: tail }) : t("announce_timed", { event });
  }
  // the day only — the full `when` clause would read "all day, Tuesday, all day"
  const day = when?.day ?? "";
  return day ? t("announce_all_day_on", { event, day }) : t("announce_all_day", { event });
}

/** Named for the sentence, not the engine: a lane move and a lane resize are both "span". */
export type RefusedGesture =
  | "create"
  | "move"
  | "resize"
  | "span"
  | "duplicate"
  | "paste";

/** A refused drop. Said once per gesture, never per frame. */
export function announceRefused(
  gesture: RefusedGesture,
  e?: EventRef,
  t: KloqTranslate = EN_T,
): string {
  if (gesture === "create") return t("announce_refused_create");
  return t(`announce_refused_${gesture}`, { event: eventName(e, t) });
}

export function describeUnavailable(when: WhenRef, t: KloqTranslate = EN_T): string {
  const tail = describeWhen(when, t);
  return tail ? t("announce_unavailable_when", { when: tail }) : t("announce_unavailable");
}

/** Deliberately undescriptive: the store knows that something changed, not what. */
export const announceUndo = (t: KloqTranslate = EN_T) => t("announce_undone");
export const announceRedo = (t: KloqTranslate = EN_T) => t("announce_redone");

export function announceSelection(n: number, t: KloqTranslate = EN_T): string {
  if (n === 0) return t("announce_selection_cleared");
  return t.n("announce_selected", n);
}

export function announceView(view: string, range?: string, t: KloqTranslate = EN_T): string {
  return range ? t("announce_view", { view, range }) : view;
}

/** A view the box is too narrow for, then where the calendar landed instead. */
export function announceFolded(asked: string, where: string, t: KloqTranslate = EN_T): string {
  return t("announce_folded", { view: asked, where });
}

/** `formatDay` is injected so the caller owns locale and zone — this module never touches `Intl`. */
export function describeRange(
  days: readonly Date[],
  formatDay: (d: Date) => string,
  t: KloqTranslate = EN_T,
): string {
  if (days.length === 0) return "";
  const first = formatDay(days[0]);
  if (days.length === 1) return first;
  const last = formatDay(days[days.length - 1]);
  return first === last ? first : t("announce_range", { first, last });
}

/**
 * Optimistic commit rejected and rolled back. The one assertive announcement:
 * the visual tell is a shake, which `prefers-reduced-motion` suppresses.
 */
export function announceReverted(events: readonly EventRef[], t: KloqTranslate = EN_T): string {
  if (events.length === 0) return t("announce_reverted");
  if (events.length === 1) return t("announce_reverted_event", { event: eventName(events[0], t) });
  return t.n("announce_reverted_changes", events.length);
}
