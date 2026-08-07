/** Shared calendar domain types + grid constants. */

import {
  describeAuthoredZone,
  formatInstantInZone,
  isForeignZone,
  toMs,
  unzonedInstant,
  zonedDate,
  type InstantLike,
} from "./timezone";

/* ────────────────────────────────────────────────────────────────────
   Display zones.

   Every helper below works in WALL-CLOCK terms, and until now the wall was
   always the browser's. `displayTimeZone` makes it configurable — "travel to
   time zone" — and the mechanism is `lib/timezone`'s proxy `Date`: a `Date`
   whose local getters read some other zone's clock. Hand one to
   `startOfLocalDay`, `minutesOfDate` or `daysBetween` and they answer in the
   display zone with no change at all.

   So the helpers that *consume* a Date need nothing. The ones that CREATE or
   SERIALISE an instant do, because they have to know which clock the wall
   they're reading belongs to — those take an optional trailing `timeZone`,
   and with it omitted every one of them is byte-identical to what it was.
   ──────────────────────────────────────────────────────────────────── */

/**
 * A `Date` whose local getters read `timeZone`'s wall clock, or a plain
 * `Date` when no zone is given. The single entry point the rest of the
 * calendar uses to move an instant into display space.
 */
export function displayDate(t: InstantLike, timeZone?: string): Date {
  return timeZone ? zonedDate(t, timeZone) : new Date(toMs(t));
}

/** Now, on the display zone's clock. */
export function displayNow(timeZone?: string): Date {
  return displayDate(Date.now(), timeZone);
}

/** RSVP state for an invitee. Absent is treated as "pending". */
export type AttendeeStatus = "accepted" | "declined" | "tentative" | "pending";

/**
 * One invitee. `email` is the identity — it's what dedupes a list and what
 * the ICS `ATTENDEE` property serialises as a `mailto:` value.
 */
export interface Attendee {
  email: string;
  name?: string;
  status?: AttendeeStatus;
  /** RFC 5545 `ROLE=OPT-PARTICIPANT` — presence is nice-to-have, not required */
  optional?: boolean;
}

/**
 * The palette an event can be drawn in — keys, not hexes, so every event is
 * tinted through the same table and stays correct in all 14 themes and both
 * schemes.
 */
export type EventColor = "blue" | "violet" | "emerald" | "amber" | "rose";

/**
 * The colour anything drawn falls back to when neither the event nor its
 * calendar names one. The single answer to "what colour is a bare event",
 * which used to be spelled `color: "blue"` in five create paths.
 */
export const DEFAULT_EVENT_COLOR: EventColor = "blue";

/**
 * How a reminder wants to reach you. The component NEVER delivers either —
 * see {@link Reminder}.
 */
export type ReminderMethod = "popup" | "email";

/**
 * One alert on an event, as an offset from its start.
 *
 * `minutesBefore` is positive for "before" (10 = ten minutes before the
 * event), 0 for "at time of event", and negative for "after" — the same sign
 * convention RFC 5545's negative `TRIGGER` duration has, just flipped so the
 * common case reads without a minus sign.
 *
 * **This is data, not behaviour.** Nothing in the component schedules,
 * fires, or notifies. A host computes fire times with `nextReminderAt`
 * (`lib/reminders.ts`) and owns the timer / service worker / push channel —
 * the same seam shape as `onCommit` and `registerNetworkSim`.
 */
export interface Reminder {
  minutesBefore: number;
  method?: ReminderMethod;
}

/**
 * Everything a stored event carries that has nothing to do with *when* it is.
 * The `when` is the discriminated part — see `CalEvent` below.
 */
interface CalEventCore {
  id: string;
  title: string;
  description?: string;
  /**
   * Palette key, resolved to coss theme tokens.
   *
   * OPTIONAL, and the absence is the point: an event with no colour of its own
   * takes its calendar's (see `resolveEventColor`). An event that names one
   * keeps it wherever it moves. Required, this could not be expressed — every
   * event would carry a colour it never chose, and a calendar's colour could
   * only apply by overriding the user's pick.
   */
  color?: EventColor;

  /* ── event model (all optional + additive) ── */

  /** free-text place — a room, an address, "Zoom" */
  location?: string;
  /** video-call link; rendered as a Join affordance */
  meetingUrl?: string;
  /** invitees, in insertion order; `email` is the dedupe key */
  attendees?: Attendee[];
  /**
   * Who owns the invite — RFC 5545 `ORGANIZER`, as a bare address.
   *
   * Deliberately its own field rather than "the first attendee": the
   * attendee list is a *set* that gets sorted, deduped and removed from, so
   * a positional reading of it would silently reassign the role the first
   * time someone drops off the invite. An organiser also need not be an
   * attendee at all (a delegate booking a room), and the reverse — an
   * attendee list with no organiser — is just an event you own.
   */
  organizer?: string;
  /**
   * Alerts, as offsets from the start. Order and duplicates are not
   * meaningful; `normalizeReminders` (`lib/reminders.ts`) is what puts a
   * list in canonical form before it's stored.
   *
   * Nothing here delivers them — see {@link Reminder}.
   */
  reminders?: Reminder[];
  /** free/busy. Absent means busy — the default a calendar assumes. */
  busy?: boolean;
  /** the event can't be edited, moved, resized or deleted from this UI */
  readOnly?: boolean;
  /** source calendar this event belongs to (multi-calendar; no UI yet) */
  calendarId?: string;
  /**
   * RFC 5545 `RRULE` value, without the `RRULE:` prefix —
   * `"FREQ=WEEKLY;BYDAY=MO,WE"`. Authored by the recurrence builder
   * (`calendar/rrule-builder.tsx`) and parsed by `lib/rrule.ts`.
   *
   * Expansion happens through the `expandRecurrence` seam, so a host can
   * substitute its own engine or hand us pre-expanded instances. A rule the
   * builder can't express round-trips untouched and shows as a read-only chip.
   */
  rrule?: string;
  /**
   * Occurrences excluded from {@link rrule} — RFC 5545 `EXDATE`.
   *
   * This is how "delete just this one" works without detaching the series:
   * the master keeps its rule and simply skips that start.
   */
  exdates?: Instant[];
  /**
   * For a **detached** occurrence: the start of the instance in the original
   * series that this event replaces (RFC 5545 `RECURRENCE-ID`).
   *
   * Written by "edit this event only", which adds an `exdates` entry to the
   * master and creates a standalone event carrying this back-reference.
   */
  recurrenceId?: Instant;
  /**
   * The IANA zone this event's wall-clock time was **authored** in —
   * `"Europe/London"` for a meeting someone in London put at 9am.
   *
   * ## It is provenance, not placement
   *
   * `start`/`end` are offset-qualified instants and they alone decide where
   * the block draws. Nothing here moves an event: change `displayTimeZone`
   * and every event slides to its new column and minute because the instants
   * say so, not because of this field. Delete this field and the calendar
   * renders identically.
   *
   * What it buys is the sentence a calendar can otherwise never say: **"9:00
   * AM Europe/London"** next to the 5:00 PM the Tokyo grid is showing. That
   * matters because the authored time is the one the humans agreed on — it is
   * what the invite said, what the recurring series will keep meaning if the
   * UK changes its rules, and what someone means when they say "the 9am".
   *
   * ## The rules
   *
   *  - **Optional, and absent means "no opinion".** An event with no
   *    `timeZone` is shown in the display zone and annotated with nothing.
   *  - **Shown only when it disagrees** with the zone the grid is drawn in
   *    (`isForeignZone`). A London event on a London grid needs no note.
   *  - **Set on authoring, then left alone.** Dragging an event does not
   *    rewrite it: moving a call from 9am to 10am does not move the caller to
   *    another country. `<Kloq displayTimeZone="Asia/Tokyo">` stamps
   *    newly-created events with `"Asia/Tokyo"`; an ICS import stamps whatever
   *    `TZID` the file carried (`lib/ics-import`).
   *  - **An unknown id is inert**, never fatal — `isForeignZone` returns
   *    false and no annotation renders.
   *
   * See `describeAuthoredZone` (`lib/timezone`) for the rendered string, and
   * `eventZoneNote` below for the `CalEvent`-shaped wrapper.
   */
  timeZone?: string;
}

/**
 * A timed event: two offset-qualified instants.
 * `"2026-08-07T09:00:00+01:00"` — the offset is always the one actually in
 * force at that moment, so the pair round-trips through `parseInstant`.
 */
export interface TimedCalEvent extends CalEventCore {
  allDay?: false;
  start: Instant;
  end: Instant;
}

/**
 * An all-day event: two date-only instants, `"2026-08-07"`.
 *
 * **`end` is EXCLUSIVE** — the same convention RFC 5545 uses for a date-only
 * `DTEND`, and the reason a one-day event is `start: "…-07", end: "…-08"`.
 * Every lane surface below the projection is inclusive; the conversion lives
 * in exactly two places (`dateOnlyAfter` on commit, `endCol - 1` in the
 * projection) and nowhere else.
 */
export interface AllDayCalEvent extends CalEventCore {
  allDay: true;
  start: Instant;
  end: Instant;
}

/**
 * A stored event. A discriminated union on `allDay`, because `startMin`/
 * `endMin` used to be required-but-meaningless on an all-day banner (the OOO
 * seed carried `0, 0`) and the compiler had nothing to say about it.
 */
export type CalEvent = TimedCalEvent | AllDayCalEvent;

/**
 * A partial update. `Partial<Omit<CalEvent, "id">>` collapses the union, so
 * this is deliberately loose: it can express "make this all-day" and the
 * store re-asserts the union with a cast when it applies the spread.
 */
export type CalEventPatch = Partial<Omit<CalEvent, "id">>;

/** Busy unless explicitly marked free — absent `busy` is busy. */
export const isBusy = (e: Pick<CalEvent, "busy">) => e.busy !== false;

/** The shape the zone helpers need — a `CalEvent` or a `PlacedEvent.source`. */
type ZonedEvent = Pick<CalEvent, "start" | "end" | "timeZone" | "allDay">;

/**
 * Does this event's authored zone disagree with the zone the grid is drawn
 * in? The one predicate the panel and the block's accessible name should
 * gate the authored-time annotation on.
 *
 * All-day events never qualify: a date-only instant is a calendar day, not a
 * moment, and a calendar day is the same day everywhere.
 */
export function hasForeignZone(e: ZonedEvent, displayZone: string): boolean {
  return !e.allDay && isForeignZone(e.timeZone, displayZone);
}

/**
 * `"9:00 AM – 10:00 AM GMT+1 · London"`, or `""` when there is nothing to
 * say — see {@link CalEventCore.timeZone}. This is the string the event panel
 * renders under the display-zone time.
 */
export function eventZoneNote(
  e: ZonedEvent,
  displayZone: string,
  opts: TimeFormatOptions = {},
): string {
  if (e.allDay) return "";
  return describeAuthoredZone(
    parseInstant(e.start),
    parseInstant(e.end),
    e.timeZone,
    displayZone,
    opts,
  );
}

/* ────────────────────────────────────────────────────────────────────
   PlacedEvent — what the renderer and the engine actually consume.

   `CalEvent` is the STORE type: whatever the host handed us, in whatever
   space the store keeps. `PlacedEvent` is that event *placed into the
   current view* — visible column, minutes from midnight, one contiguous
   piece. The projection between them is a single `useMemo` in
   `calendar-app`; nothing below it ever sees a store event.

   Two rules make the split worth having:

    - `dayIndex` here is a VISIBLE COLUMN. The store holds instants;
      every commit path materialises instants again at the projection
      boundary, and nothing below it ever builds one.
    - `source` is the store event this came from. Commits read duration
      and identity from it, so a placement can never be mistaken for the
      thing it was placed from.

   A timed event that runs past midnight is SPLIT here: one placement per
   visible day it touches, each clipped to its own day, carrying
   `segment: { i, n }` and a distinct {@link PlacementId}.
   ──────────────────────────────────────────────────────────────────── */

/**
 * The id of a PLACEMENT — not of a store event.
 *
 * These two are different strings and always have been, but they were both
 * `string`, and the gap between them has produced six separate silent bugs:
 * a drag commit that no-opped, a keyboard nudge that no-opped, a
 * context-menu recolour and a delete that no-opped, ⌘C/⌘D that did nothing,
 * and one that destroyed data (an absolute write addressed to the master
 * annihilated every earlier occurrence of the series).
 *
 * A placement id is:
 *
 *  - the bare store id, for a plain event that fits inside one day;
 *  - `` `${masterId}#${occurrenceStart}` `` for one instance of a series;
 *  - `` `${id}@${segmentIndex}` `` for one day-slice of a cross-midnight
 *    event — and both suffixes compose, in that order.
 *
 * `store.get(placementId)` returns `undefined` for every form but the first,
 * silently. The brand is what makes the compiler say so instead:
 * `masterIdOf` is the only bridge back to a store id.
 */
export type PlacementId = string & { readonly __placement: unique symbol };

/**
 * Assert that a string is a placement id.
 *
 * Only the projection (which mints them) and the surfaces that read them
 * back off the DOM — `data-cal-event` attributes, registry keys — may call
 * this. Everywhere else, going from a store id to a placement id is a bug,
 * which is the whole point of the brand.
 */
export const asPlacementId = (id: string): PlacementId => id as PlacementId;

/**
 * A STORE id — any string that is *not* a {@link PlacementId}.
 *
 * The brand alone only catches the harmless direction (a store id used where
 * a placement id belongs). This catches the direction that has actually cost
 * us data: the optional-`never` property is satisfied by any ordinary
 * `string`, and by nothing carrying `__placement`. So
 * `store.update(placed.id, …)` is a compile error, and
 * `store.update(masterIdOf(placed.id), …)` is not.
 */
export type StoreId = string & { readonly __placement?: never };

export interface PlacedEvent {
  id: PlacementId;
  title: string;
  description?: string;
  /**
   * RESOLVED, and therefore required: a placement is what gets drawn, and by
   * the time it exists the event's own colour, its calendar's and the default
   * have already been reconciled (`resolveEventColor`). `source.color` is the
   * event's own — that is the one a colour picker writes.
   */
  color: EventColor;

  location?: string;
  meetingUrl?: string;
  attendees?: Attendee[];
  busy?: boolean;
  readOnly?: boolean;
  calendarId?: string;

  allDay: boolean;
  /** VISIBLE COLUMN, not a canonical weekday */
  dayIndex: number;
  /** inclusive last column; always `=== dayIndex` for a timed event */
  endDayIndex: number;
  startMin: number;
  endMin: number;
  /**
   * Which piece of a split event this is: piece `i` of `n`, counted over the
   * calendar days the event's own wall-clock span touches. `{ i: 0, n: 1 }`
   * for anything that fits inside one day, which is almost everything.
   *
   * `n` counts the EVENT's days, not the visible ones, so it doesn't change
   * as you scroll and `i < n - 1` genuinely means "runs past midnight"
   * rather than "ran off the edge of the view".
   */
  segment: { i: number; n: number };
  /** the store event this placement came from */
  source: CalEvent;
}

/**
 * Does this placement begin mid-event — i.e. is its leading edge a cut rather
 * than the event's real start?
 *
 * Same vocabulary as `MonthChip.continuesBefore`/`continuesAfter`
 * (`lib/month-grid.ts`) and `AgendaEntry`'s pair, and used the same way: the
 * renderer squares that edge off, drops the resize handle that would lie
 * about what it grabs, and says "continues" in the accessible name.
 */
export const continuesBefore = (e: Pick<PlacedEvent, "segment">): boolean =>
  e.segment.i > 0;

/** Does this placement's trailing edge cut into the next day? */
export const continuesAfter = (e: Pick<PlacedEvent, "segment">): boolean =>
  e.segment.i < e.segment.n - 1;

/**
 * Canonical Monday-first short names. Only a FALLBACK now: indexing this by a
 * visible column is wrong in any non-Monday-start or n-day view, which is
 * exactly the a11y bug real dates fixed. Pass `view.namesShort` wherever the
 * label is user-visible.
 */
export const DAY_NAMES_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/**
 * "Thu – Fri" for a span of visible columns.
 *
 * `names` is per-column, i.e. `view.namesShort`. It defaults to the canonical
 * Monday-first list only so the design-mode drag readout — which sees a frame,
 * not a view — still says something; every user-facing caller passes the view's.
 */
export function formatDaySpan(
  startDay: number,
  endDay: number,
  names: string[] = DAY_NAMES_SHORT,
): string {
  const a = names[startDay] ?? `Day ${startDay + 1}`;
  const b = names[endDay] ?? `Day ${endDay + 1}`;
  return startDay === endDay ? a : `${a} – ${b}`;
}

/* ────────────────────────────────────────────────────────────────────
   View descriptor — the single source of truth for what days are on
   screen. Everything that used to assume "7 columns, Monday first"
   (engine, grid, lane, headers) reads this instead.

   `days` is the whole mapping now that events carry real instants: a
   column IS a date. The old canonical-weekday indirection
   (`canonical` / `columnOf`) is gone with it.
   ──────────────────────────────────────────────────────────────────── */

export type KloqView = "week" | "day" | "month" | "agenda" | "year" | number;

/**
 * What *shape* a view is, independent of how many days it happens to show.
 *
 * The distinction matters in exactly two places and nowhere else:
 *  - the renderer picks a surface (time grid / month cells / agenda list)
 *  - navigation steps by the view's own unit (a day, n days, a week, a
 *    month, an agenda page)
 *
 * `"days"` is the n-day view; its `dayCount` carries the n.
 */
export type KloqViewKind =
  | "day"
  | "days"
  | "week"
  | "month"
  | "agenda"
  | "year";

/**
 * n-day bounds. Notion's own menu goes to 9 with an "Other…" escape hatch,
 * so a hard clamp at 7 was a real limitation rather than a considered one.
 * Two is the floor because a 1-day n-view is just `"day"`.
 */
export const MIN_N_DAY_VIEW = 2;
export const MAX_N_DAY_VIEW = 14;

/** A month grid is always 6 rows of 7 — a stable height beats a jumping one. */
export const MONTH_WEEKS = 6;
export const MONTH_DAYS = MONTH_WEEKS * 7;

/** How many days one page of the agenda covers, and what ‹ › step by there. */
export const AGENDA_DAYS = 30;

/** Months in a year view. Not a tuning knob — it names the 12 in the grid. */
export const YEAR_MONTHS = 12;

/** The shape of a view. `2` and `9` are both `"days"`; their `n` is `dayCount`. */
export function viewKind(view: KloqView): KloqViewKind {
  if (
    view === "week" ||
    view === "day" ||
    view === "month" ||
    view === "agenda" ||
    view === "year"
  )
    return view;
  return "days";
}

/** Does this view draw the scrollable hour grid (and therefore the lane, the
 *  now-line, and the drag engine)? Month and agenda do not. */
export function isTimeGridView(view: KloqView | KloqViewKind): boolean {
  const kind =
    view === "days" ? "days" : viewKind(view as KloqView);
  return kind === "day" || kind === "days" || kind === "week";
}

export interface ViewDescriptor {
  /** the view's shape — which surface renders, and what ‹ › step by */
  kind: KloqViewKind;
  /** visible column count */
  dayCount: number;
  /** actual date per column, local midnight, consecutive */
  days: Date[];
  /** column showing today, or -1 */
  todayIndex: number;
  /** per-column labels derived from real dates */
  namesShort: string[];
  namesLong: string[];
  /**
   * Month views only: local midnight on the 1st of the month being shown.
   * `days` for a month runs from the week-aligned cell *before* it to the one
   * after, so the month itself can't be read off `days[0]`.
   */
  month?: Date;
  /**
   * Year views only: local midnight on 1 January of the year being shown.
   *
   * Unlike `month`, this one IS `days[0]` — a year view's columns are exactly
   * its own year, with no week alignment either side, because the twelve
   * mini-month grids do their own padding (`lib/year-grid.ts`). It exists as
   * its own field anyway so `formatViewTitle` and a host reading the
   * descriptor never have to infer "the year" from a 365-element array.
   */
  year?: Date;
}

/**
 * The part of a view any date helper actually needs. Taking this rather than
 * a full `ViewDescriptor` lets the context menus — which are handed a bare
 * `days` array — build instants without inventing a descriptor.
 */
export interface DayColumns {
  days: Date[];
}

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

/** Back up to the `weekStartsOn`-aligned start of `d`'s week. Never mutates. */
export function startOfWeek(d: Date, weekStartsOn: number = 1): Date {
  const out = startOfLocalDay(d);
  out.setDate(out.getDate() - ((out.getDay() - weekStartsOn + 7) % 7));
  return out;
}

/**
 * Resolve a view into concrete columns.
 * - `"week"`:   weekStartsOn-aligned week containing `date` (7 columns)
 * - `"day"`:    just `date`, full width
 * - `n`:        n days starting at `date`, clamped to 2–14
 * - `"month"`:  the 6×7 grid covering `date`'s month, week-aligned, so the
 *               first and last rows carry adjacent-month days (42 columns)
 * - `"agenda"`: a rolling 30-day page starting at `date`
 * - `"year"`:   1 January to 31 December of `date`'s year (365 or 366 columns)
 *
 * Month and agenda return a *wide* descriptor on purpose: `projectEvents`
 * takes columns, so the same projection feeds every surface and nothing has
 * to grow a second placement path.
 *
 * ## Why a year is columns too, and why it is NOT projected
 *
 * A year descriptor keeps the same contract — real, consecutive, local-midnight
 * days — so `rangeOfView`, `columnOfDate`, `describeRange`, `onRangeChange` and
 * ⌘K's per-day jumps all keep working with no special case anywhere. Building
 * 365 `Date`s is cheap.
 *
 * What is NOT cheap is running them through `projectEvents`: that is 365
 * columns of placement, a year-wide recurrence expansion (a daily rule becomes
 * 365 occurrences per master), and a `PlacedEvent` object per instance — all to
 * produce, in the end, one small integer per day. Worse, everything keyed on
 * the projection (`selectionOrder`, the roving index, the keyboard walk, the
 * FLIP snapshot, the engine's per-frame `getTimedEvents`) would silently become
 * O(year) instead of O(week).
 *
 * So `calendar-app` skips the projection for a year view entirely and
 * aggregates day loads straight off the store — see `lib/year-grid.ts`. The
 * descriptor stays honest; the placement pass is simply not the right tool at
 * this scale.
 *
 * ## `date` is a calendar day, not a moment
 *
 * With `opts.timeZone` set, the columns are days in the DISPLAY zone — but
 * `date` is still read for its wall-clock Y/M/D, never converted. An anchor of
 * `new Date(2026, 7, 7)` means "the week containing Friday 7 August" in every
 * zone, which is what a date picker, a URL param and `⌘K → jump to day` all
 * mean by it. Converting it would make "go to 7 August" land on the 6th for
 * half the world.
 *
 * What the zone DOES decide is `todayIndex`: "today" is a question about the
 * clock, and on a Tokyo grid viewed from London it is tomorrow.
 */
export function resolveView(
  view: KloqView = "week",
  weekStartsOn: number = 1,
  date: Date = new Date(),
  /**
   * Locale for the per-column weekday names, and the display zone "today" is
   * measured in. Optional and last, so the existing three-argument calls keep
   * their en-US, browser-zone output.
   */
  opts?: { locale?: string; timeZone?: string },
): ViewDescriptor {
  const anchor = startOfLocalDay(date);
  const kind = viewKind(view);

  let start: Date;
  let count: number;
  let month: Date | undefined;
  let year: Date | undefined;
  if (kind === "year") {
    year = new Date(anchor.getFullYear(), 0, 1);
    start = year;
    // 365 or 366, counted in calendar days rather than branched on a leap-year
    // rule — the same arithmetic every other length in this file uses
    count = daysBetween(year, new Date(anchor.getFullYear() + 1, 0, 1));
  } else if (kind === "week") {
    start = startOfWeek(anchor, weekStartsOn);
    count = 7;
  } else if (kind === "day") {
    start = anchor;
    count = 1;
  } else if (kind === "month") {
    month = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    start = startOfWeek(month, weekStartsOn);
    count = MONTH_DAYS;
  } else if (kind === "agenda") {
    start = anchor;
    count = AGENDA_DAYS;
  } else {
    start = anchor;
    count = Math.max(
      MIN_N_DAY_VIEW,
      Math.min(MAX_N_DAY_VIEW, Math.round(view as number)),
    );
  }

  const days: Date[] = Array.from({ length: count }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return d;
  });
  const today = displayNow(opts?.timeZone);

  return {
    kind,
    dayCount: count,
    days,
    month,
    year,
    todayIndex: days.findIndex((d) => sameDay(d, today)),
    namesShort: weekdayNames(days, opts?.locale, "short"),
    namesLong: weekdayNames(days, opts?.locale, "long"),
  };
}

/**
 * Per-column weekday names, formatted at most seven times.
 *
 * A weekday name depends only on `getDay()`, so the naive
 * `days.map(d => d.toLocaleDateString(…))` formats the same seven strings over
 * and over: 84 `Intl` calls for a month, 730 for a year. Memoising on the
 * weekday index gives byte-identical output for 14 calls at most, and the
 * saving is the difference between a year descriptor being free and being a
 * frame.
 *
 * The `?? "en-US"` default is load-bearing: it is the historical output of
 * every caller that passes no locale.
 */
function weekdayNames(
  days: readonly Date[],
  locale: string | undefined,
  weekday: "short" | "long",
): string[] {
  const table = new Array<string | undefined>(7);
  return days.map((d) => {
    const i = d.getDay();
    return (table[i] ??= d.toLocaleDateString(locale ?? "en-US", { weekday }));
  });
}

/* ────────────────────────────────────────────────────────────────────
   Instants — the real-date vocabulary `CalEvent` is built from.

   A timed event is a pair of offset-qualified `Instant`s, an all-day event
   a pair of date-only strings, and the view descriptor maps real days to
   visible columns.

   Everything here is pure and works in LOCAL time, which is the time the
   grid is drawn in. A date-only string is a *calendar day*, not an epoch
   moment: it parses to local midnight, never UTC midnight.
   ──────────────────────────────────────────────────────────────────── */

/**
 * A point in time, serialised.
 *
 *  - timed:   RFC 3339 with an offset — `"2026-02-11T09:30:00+01:00"`
 *             (a bare local datetime, no offset, is read as local time)
 *  - all-day: a date-only calendar day — `"2026-02-11"`
 */
export type Instant = string;

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Is this instant a date-only (all-day) value rather than a moment?
 *
 * A shape check, not a validity check: `"2026-13-40"` matches, and then
 * rolls over in `parseInstant` the way `new Date(y, m, d)` does.
 */
export function isDateOnly(s: Instant): boolean {
  return DATE_ONLY.test(s);
}

/**
 * Epoch milliseconds for an instant, or `NaN` if it can't be parsed
 * (same failure mode as `Date.parse`, so callers can `Number.isNaN` it).
 *
 * Date-only values resolve to LOCAL midnight — `new Date("2026-02-11")`
 * would give UTC midnight, which is the wrong day in half the world.
 */
export function parseInstant(s: Instant): number {
  const m = DATE_ONLY.exec(s);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  return Date.parse(s);
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/** Local calendar day of a Date as `"YYYY-MM-DD"`. */
export function toDateOnlyString(d: Date): Instant {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Midnight at the start of `d`'s local day. Never mutates the input. */
export function startOfLocalDay(d: Date): Date {
  const out = new Date(d);
  out.setHours(0, 0, 0, 0);
  return out;
}

/** `n` days later (or earlier) in local calendar terms. Never mutates. */
export function addDays(d: Date, n: number): Date {
  const out = new Date(d);
  out.setDate(out.getDate() + n);
  return out;
}

/** Visible column holding `d`'s local day, or -1 when it's off-screen. */
export function columnOfDate(view: DayColumns, d: Date): number {
  return view.days.findIndex((day) => sameDay(day, d));
}

/** Minutes from local midnight — the grid's y axis. Seconds are dropped. */
export function minutesOfDate(d: Date): number {
  return d.getHours() * 60 + d.getMinutes();
}

const MS_PER_DAY = 86_400_000;

/**
 * Whole local calendar days from `a` to `b`. Rounds, so a 23- or 25-hour DST
 * day still counts as one — the arithmetic a calendar means by "a day".
 */
export function daysBetween(a: Date, b: Date): number {
  return Math.round(
    (startOfLocalDay(b).getTime() - startOfLocalDay(a).getTime()) / MS_PER_DAY,
  );
}

/**
 * An event's duration in WALL-CLOCK minutes.
 *
 * Not elapsed milliseconds: a 1h meeting dragged across a spring-forward
 * boundary must stay 1h, and `end - start` in ms would make it 0h or 2h. So
 * the day difference is counted in calendar days and the remainder in
 * minutes-from-midnight, which is exactly what the grid draws.
 *
 * Returns 0 if either instant is unparseable.
 */
export function wallMinutesBetween(
  start: Instant,
  end: Instant,
  /**
   * Whose wall. Omit for the browser's. With a display zone set this must be
   * that zone, or a meeting that spans a changeover in the display zone but
   * not in the browser's gets the wrong height by an hour.
   */
  timeZone?: string,
): number {
  const a = parseInstant(start);
  const b = parseInstant(end);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  const da = displayDate(a, timeZone);
  const db = displayDate(b, timeZone);
  return daysBetween(da, db) * 1440 + minutesOfDate(db) - minutesOfDate(da);
}

/** Column index clamped into the view; a view always has ≥ 1 column. */
const clampColumn = (view: DayColumns, col: number) =>
  Math.max(0, Math.min(view.days.length - 1, col));

/**
 * The instant at `minutes` past midnight in visible column `col`.
 *
 * Wall-clock arithmetic, so DST does what a calendar expects: minutes are
 * added to local midnight and the offset is read off the RESULT. A time
 * that doesn't exist (spring-forward gap) normalises forward, exactly as
 * `Date` does; the emitted offset is always the one in force at that
 * moment, so the string round-trips through `parseInstant` unchanged.
 *
 * `minutes` outside 0–1439 rolls the date, so `1440` is midnight the
 * following day — the same convention the ICS exporter uses.
 */
export function instantAt(
  view: DayColumns,
  col: number,
  minutes: number,
  /**
   * The zone the column grid is drawn in. Omit for the browser's zone —
   * every existing call site does, and gets exactly what it always got.
   */
  timeZone?: string,
): Instant {
  const d = startOfLocalDay(view.days[clampColumn(view, col)]);
  d.setMinutes(d.getMinutes() + Math.round(minutes));
  return formatInstant(d, timeZone);
}

/**
 * A `Date` as an offset-qualified instant, in wall-clock terms.
 *
 * With `timeZone` given, `d` is read as a PROXY carrying that zone's wall
 * clock (see `lib/timezone`), and the emitted offset is that zone's — so a
 * calendar displayed in Tokyo stores `+09:00` whatever zone the browser is in.
 * Without it, `d` is an ordinary local `Date`, exactly as before.
 */
export function formatInstant(d: Date, timeZone?: string): Instant {
  if (timeZone) return formatInstantInZone(unzonedInstant(d, timeZone), timeZone);
  // getTimezoneOffset is minutes WEST of UTC — the sign flips in the string
  const off = -d.getTimezoneOffset();
  const zone =
    off === 0
      ? "Z"
      : `${off < 0 ? "-" : "+"}${pad2(Math.floor(Math.abs(off) / 60))}:${pad2(Math.abs(off) % 60)}`;
  return (
    `${toDateOnlyString(d)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}` +
    zone
  );
}

/**
 * `minutes` WALL-CLOCK minutes after `start`.
 *
 * This is how a commit builds an `end`: materialise the start, then step
 * forward by the duration. Stepping from *column midnight* twice instead
 * loses an hour in a spring-forward gap — 01:00 and 02:00 both normalise to
 * 02:00 on a day where 01:00 doesn't exist, and a 1h meeting dropped there
 * would store as 0h. Anchoring the second step on the FIRST one's result
 * means the gap is skipped once, not twice.
 *
 * Returns `start` unchanged if it can't be parsed.
 */
export function instantPlus(
  start: Instant,
  minutes: number,
  /** whose wall clock the step is measured on; omit for the browser's */
  timeZone?: string,
): Instant {
  const ms = parseInstant(start);
  if (Number.isNaN(ms)) return start;
  const d = displayDate(ms, timeZone);
  d.setMinutes(d.getMinutes() + Math.round(minutes));
  return formatInstant(d, timeZone);
}

/** The date-only instant for visible column `col`. */
export function dateOnlyAt(view: DayColumns, col: number): Instant {
  return toDateOnlyString(view.days[clampColumn(view, col)]);
}

/**
 * The date-only instant for the day AFTER visible column `col` — the
 * exclusive `end` an all-day span commits with.
 *
 * This is one of exactly two places the inclusive↔exclusive `+1` may live
 * (the other is `endDayIndex = endCol - 1` in the projection). It exists as
 * its own function rather than `dateOnlyAt(view, col + 1)` because
 * `dateOnlyAt` CLAMPS into the view: an all-day event ending on the last
 * column would clamp its exclusive end back onto its own start and render as
 * a zero-length chip. The day after the last column is outside the view by
 * construction, so it has to be computed, not looked up.
 */
export function dateOnlyAfter(view: DayColumns, col: number): Instant {
  return toDateOnlyString(addDays(view.days[clampColumn(view, col)], 1));
}

/* ────────────────────────────────────────────────────────────────────
   Grid geometry — the DEFAULTS.

   These were the single source of truth; they are now the fallback the
   resolved settings object is built from (`lib/calendar-config.ts`). They
   stay exported, and stay 64px / midnight-to-midnight / 15-5-15, because
   they're public API and because every helper below has to keep behaving
   identically for a caller that passes no options.

   Inside the component nothing reads these: `useKloqSettings()` (or, in the
   drag engine, `optsRef.current.settings`) carries the host's configuration.
   ──────────────────────────────────────────────────────────────────── */

export const HOUR_HEIGHT = 64; // px per hour
export const DAY_START_HOUR = 0;
export const DAY_END_HOUR = 24;
export const SNAP_MIN = 15; // default snap
export const SNAP_FINE_MIN = 5; // with ⌥ held
export const MIN_EVENT_MIN = 15;
export const DRAG_THRESHOLD_PX = 4; // intent threshold before create/move engages

/** Default-geometry px↔time. Configured geometry lives on `KloqSettings`. */
export const minutesToPx = (min: number) => (min / 60) * HOUR_HEIGHT;
export const pxToMinutes = (px: number) => (px / HOUR_HEIGHT) * 60;

export const snapMinutes = (min: number, step: number) =>
  Math.round(min / step) * step;

export const clampMinutes = (min: number) =>
  Math.max(DAY_START_HOUR * 60, Math.min(DAY_END_HOUR * 60, min));

/* ────────────────────────────────────────────────────────────────────
   Time formatting.

   `formatMinutes`/`formatRange` are public API and used to hardcode an
   en-US 12-hour clock. They now take an OPTIONAL options argument; with it
   omitted the output is unchanged, byte for byte, which is why the legacy
   path is hand-rolled rather than routed through `Intl`.
   ──────────────────────────────────────────────────────────────────── */

export interface TimeFormatOptions {
  /** BCP 47 tag. Omit for the legacy en-US output. */
  locale?: string;
  /** Force a 12- or 24-hour clock. Omit and the locale decides. */
  hour12?: boolean;
}

/** Does this locale use a 12-hour clock? Memoised — `Intl` construction isn't free. */
const hour12Cache = new Map<string, boolean>();
function localeIsHour12(locale: string | undefined): boolean {
  const key = locale ?? "";
  const hit = hour12Cache.get(key);
  if (hit !== undefined) return hit;
  let is12 = true;
  try {
    is12 =
      new Intl.DateTimeFormat(locale, { hour: "numeric" }).resolvedOptions()
        .hour12 ?? false;
  } catch {
    is12 = true; // an invalid tag falls back to the legacy clock
  }
  hour12Cache.set(key, is12);
  return is12;
}

/** A throwaway Date carrying `min` as a local wall-clock time. */
const atMinutes = (min: number) => {
  const d = new Date(2000, 0, 1);
  d.setMinutes(Math.round(min));
  return d;
};

/**
 * A minute-of-day as a clock label — `"9 AM"`, `"9:30 AM"`, or `"09:00"` and
 * `"13:30"` on a 24-hour clock.
 *
 * With no options this is the historical en-US 12-hour output and does no
 * `Intl` work at all. Pass `{ locale }`, `{ hour12 }` or both and it becomes
 * a real `toLocaleTimeString`: on a 12-hour clock the `:00` is dropped (a
 * calendar gutter reads "9 AM", not "9:00 AM"); on a 24-hour clock it never
 * is, because "09" alone doesn't read as a time.
 *
 * Minutes past 1440 wrap — `1440` is midnight, the convention the projection
 * and the ICS exporter already use.
 */
export function formatMinutes(min: number, opts?: TimeFormatOptions): string {
  const h = Math.floor(min / 60) % 24;
  const m = Math.round(min % 60);
  if (!opts || (opts.locale === undefined && opts.hour12 === undefined)) {
    const period = h < 12 ? "AM" : "PM";
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return m === 0
      ? `${h12} ${period}`
      : `${h12}:${String(m).padStart(2, "0")} ${period}`;
  }
  const use12 = opts.hour12 ?? localeIsHour12(opts.locale);
  const d = atMinutes(h * 60 + m);
  try {
    return d.toLocaleTimeString(
      opts.locale,
      use12
        ? m === 0
          ? { hour: "numeric", hour12: true }
          : { hour: "numeric", minute: "2-digit", hour12: true }
        : { hour: "2-digit", minute: "2-digit", hourCycle: "h23" },
    );
  } catch {
    return formatMinutes(min);
  }
}

/** `"9 AM – 10 AM"`. Same options, same defaults, as `formatMinutes`. */
export function formatRange(
  startMin: number,
  endMin: number,
  opts?: TimeFormatOptions,
): string {
  return `${formatMinutes(startMin, opts)} – ${formatMinutes(endMin, opts)}`;
}
