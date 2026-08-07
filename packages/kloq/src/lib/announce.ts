/**
 * announce — every sentence the calendar says out loud.
 *
 * The component had no live regions at all: a drag committed, an event was
 * deleted, undo put three of them back, a failed commit shook a block — and a
 * screen reader user was told none of it. This module is the *text*; the
 * region that speaks it lives in `calendar/live-region.tsx` and the wiring is
 * in `calendar-app.tsx`.
 *
 * Pure on purpose. Announcement copy is the kind of thing that rots quietly —
 * a plural that reads "1 events", a title that says "Untitled" when the block
 * says "New event", a range that loses its day. All of that is testable here
 * without a DOM, and none of it is testable once it's inline in a callback.
 *
 * ## The rules the copy follows
 *
 *  - **What, then where, then when.** "Design review moved to Tuesday, 10:00 AM
 *    to 11:30 AM" — the object first, because that's what the listener is
 *    holding; the destination second, because that's what changed.
 *  - **Say the result, not the gesture.** "moved to Tuesday" rather than
 *    "drag committed". A live region is a statement of fact about the
 *    calendar, not a narration of the input device.
 *  - **One sentence, no trailing period.** Screen readers pause on a region
 *    change anyway, and a period makes some voices read "dot".
 *  - **Announce on commit, never per frame.** Nothing in here is called from a
 *    rAF loop; the drag engine publishes ~60 frames a second and a polite
 *    region asked to speak that often says nothing at all.
 */

/** What every builder needs to name an event. */
export interface EventRef {
  /** the event's title; blank and undefined both become "Untitled event" */
  title?: string;
}

/** When an event is, said the way the grid says it. */
export interface WhenRef {
  /** long day name, or a full date — whatever the view is showing */
  day?: string;
  /** a formatted range, e.g. `10:00 AM – 11:30 AM` */
  time?: string;
  /** true for an all-day event; `time` is then ignored */
  allDay?: boolean;
}

/**
 * An untitled event has to be *called* something. The block shows nothing and
 * the panel's placeholder is "New event", so the spoken name says it is
 * untitled rather than inventing a name that isn't on screen.
 */
export function eventName(e: EventRef | undefined): string {
  const t = e?.title?.trim();
  return t ? t : "Untitled event";
}

/** `n` of a thing, pluralised. `count(1, "event")` → `"1 event"`. */
export function count(n: number, singular: string, plural = `${singular}s`): string {
  return `${n} ${n === 1 ? singular : plural}`;
}

/**
 * "Tuesday, 10:00 AM – 11:30 AM", "Tuesday, all day", or whichever half is
 * actually known. Returns "" when neither is — callers drop the clause rather
 * than announcing a dangling comma.
 */
export function describeWhen(when: WhenRef | undefined): string {
  if (!when) return "";
  const parts: string[] = [];
  if (when.day) parts.push(when.day);
  if (when.allDay) parts.push("all day");
  else if (when.time) parts.push(when.time);
  return parts.join(", ");
}

const withWhen = (head: string, when: WhenRef | undefined, joiner = "to") => {
  const tail = describeWhen(when);
  if (!tail) return head;
  return joiner ? `${head} ${joiner} ${tail}` : `${head} ${tail}`;
};

/* ── the events themselves ─────────────────────────────────────────── */

/** A drag or a keyboard nudge landed. */
export function announceMoved(e: EventRef, when: WhenRef): string {
  return withWhen(`${eventName(e)} moved`, when);
}

/** A resize landed. The day doesn't change, so only the range is worth saying. */
export function announceResized(e: EventRef, when: WhenRef): string {
  return withWhen(`${eventName(e)} resized`, when);
}

/** A multi-day span grew or shrank in the all-day lane. */
export function announceSpanned(e: EventRef, when: WhenRef): string {
  return withWhen(`${eventName(e)} now spans`, when, "");
}

/** Drag-create, `c`, double-click, ⌘K quick add — all land here. */
export function announceCreated(e: EventRef, when: WhenRef): string {
  const tail = describeWhen(when);
  const name = e.title?.trim();
  const head = name ? `${name} created` : "New event created";
  return tail ? `${head}, ${tail}` : head;
}

/** ⌥-drag, ⌘D, or the context menu's Duplicate. */
export function announceDuplicated(e: EventRef, when: WhenRef): string {
  return withWhen(`${eventName(e)} duplicated`, when);
}

/**
 * Delete. Names the event when there's one to name, counts when there are
 * several — "3 events deleted" is more useful than three separate titles read
 * in a row, and the undo announcement puts them back as a count too.
 */
export function announceDeleted(events: readonly EventRef[]): string {
  if (events.length === 0) return "";
  if (events.length === 1) return `${eventName(events[0])} deleted`;
  return `${count(events.length, "event")} deleted`;
}

/** Colour keys 1–5, the panel's swatches, the context menu's colour row. */
export function announceColor(
  events: readonly EventRef[],
  color: string,
): string {
  if (events.length === 0) return "";
  if (events.length === 1) return `${eventName(events[0])} is now ${color}`;
  return `${count(events.length, "event")} are now ${color}`;
}

/**
 * The panel's calendar picker. Says where the event went, not that a field
 * changed — "Standup moved to Work" is the fact; `calendarId` is our word for
 * it and nobody listening has ever seen it.
 */
export function announceCalendar(e: EventRef, calendar: string): string {
  return `${eventName(e)} moved to ${calendar}`;
}

/** The all-day toggle in the panel — the only keyboard route to the lane. */
export function announceAllDay(e: EventRef, allDay: boolean, when?: WhenRef): string {
  const name = eventName(e);
  if (!allDay) return withWhen(`${name} is no longer all day, moved`, when);
  // the day, not the range: "all day" has already been said, and repeating it
  // as part of the `when` clause reads "all day, Tuesday, all day"
  const tail = when?.day ?? "";
  return tail ? `${name} is now all day, ${tail}` : `${name} is now all day`;
}

/* ── refusals ──────────────────────────────────────────────────────── */

/**
 * The gestures a constraint can refuse, named the way the SENTENCE needs them
 * rather than the way the engine does — a lane move and a lane resize are both
 * "span" to a listener, because what changed is the run of days.
 */
export type RefusedGesture =
  | "create"
  | "move"
  | "resize"
  | "span"
  | "duplicate"
  | "paste";

const REFUSED_VERB: Record<Exclude<RefusedGesture, "create">, string> = {
  move: "cannot be moved there",
  resize: "cannot be resized that far",
  span: "cannot span those days",
  duplicate: "cannot be duplicated there",
  paste: "cannot be pasted there",
};

/**
 * A drop the calendar refused — `isSlotDisabled`, `canDrop`, or the
 * `minDate`/`maxDate` window.
 *
 * Said once per gesture, not per frame: the engine announces when the target
 * first fails to advance past a boundary, and again (assertively) if the
 * release itself is refused and the block springs home. A polite region asked
 * to speak on every frame of a drag along a disabled edge says nothing at all.
 *
 * "cannot be moved there" rather than "invalid drop target": the listener is
 * holding an event and pushing it somewhere, and what they need to know is
 * that it did not go, not that a predicate returned false.
 */
export function announceRefused(gesture: RefusedGesture, e?: EventRef): string {
  if (gesture === "create") return "Cannot create an event there";
  return `${eventName(e)} ${REFUSED_VERB[gesture]}`;
}

/**
 * One hatched region, for the visually-hidden list the grid renders beside the
 * paint. The shade is a texture over a tint; without this, "you may not
 * schedule between noon and one" is conveyed by pixels alone.
 */
export function describeUnavailable(when: WhenRef): string {
  const tail = describeWhen(when);
  return tail ? `Unavailable, ${tail}` : "Unavailable";
}

/* ── history, selection, navigation ────────────────────────────────── */

/**
 * Undo/redo. The store knows *that* something changed, not what it was called
 * before, so this deliberately does not try to describe the change — an
 * inaccurate description is worse than a plain acknowledgement, and the grid
 * itself is the description.
 */
export const announceUndo = () => "Undone";
export const announceRedo = () => "Redone";

/** Selection size, after a marquee, ⌘A, ⇧-click or ⇧-arrow. */
export function announceSelection(n: number): string {
  if (n === 0) return "Selection cleared";
  return `${count(n, "event")} selected`;
}

/**
 * A view or range change. Both are the same announcement — what a listener
 * needs is "where am I now", and that is the view plus the visible range.
 */
export function announceView(view: string, range?: string): string {
  return range ? `${view}, ${range}` : view;
}

/**
 * The visible range, from the days on screen. One day says the day; a span
 * says both ends. `formatDay` is injected so the caller owns locale and zone —
 * this module never touches `Intl`.
 */
export function describeRange(
  days: readonly Date[],
  formatDay: (d: Date) => string,
): string {
  if (days.length === 0) return "";
  const first = formatDay(days[0]);
  if (days.length === 1) return first;
  const last = formatDay(days[days.length - 1]);
  return first === last ? first : `${first} to ${last}`;
}

/* ── the assertive channel ─────────────────────────────────────────── */

/**
 * An optimistic commit was rejected and the change has been rolled back.
 *
 * This is the one assertive announcement in the component, and it is assertive
 * because it is the *only* signal that the change didn't stick: the visual tell
 * is a shake, which `prefers-reduced-motion` suppresses entirely. Silence there
 * meant an event that appeared to move, moved back, and said nothing.
 */
export function announceReverted(events: readonly EventRef[]): string {
  if (events.length === 0) return "Change could not be saved and was undone";
  if (events.length === 1)
    return `${eventName(events[0])} could not be saved and was put back`;
  return `${count(events.length, "change")} could not be saved and were put back`;
}
