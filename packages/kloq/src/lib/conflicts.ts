/**
 * Conflict detection — busy-time collision. Pure, no React, no DOM.
 *
 * **Not the same question as `lib/overlap.ts`.** That one is layout: which
 * blocks share screen space in a day column, in minutes-from-midnight, so
 * they can be split into columns. This one is scheduling: which events
 * actually double-book somebody, in real epoch time, across days, honouring
 * free/busy and who's on the invite. Two events can overlap visually without
 * conflicting (one is marked free) and conflict without overlapping visually
 * (they're in different weeks of a month view, or one is all-day).
 *
 * The design decision worth stating: **a conflict is a property of a person,
 * not of a calendar.** Two meetings at 3pm that share no attendees aren't a
 * double-booking, they're two rooms doing their jobs. Reporting those is the
 * noise that trains people to ignore the warning, so `requireSharedAttendee`
 * exists and the panel turns it on.
 *
 * Nothing here blocks anything. A calendar that refuses a double-booking is
 * wrong — sometimes you mean it. It just has to say so.
 */

import {
  isBusy,
  isDateOnly,
  parseInstant,
  type CalEvent,
} from "./calendar-types";
import { attendeeStatus, emailKey } from "./attendees";
import { eventTitle } from "./event-text";

/* -------------------------------------------------------------------------
 * Intervals
 * ---------------------------------------------------------------------- */

/** Half-open epoch-ms range: `[start, end)`. */
export interface EventInterval {
  start: number;
  end: number;
}

/**
 * An event's occupied time, or `null` if its instants don't parse.
 *
 * All-day `end` is already EXCLUSIVE in the model, so a one-day banner is
 * `[Mon 00:00, Tue 00:00)` and needs no adjustment here. A zero- or
 * negative-length event (`end <= start`) yields `null`: it occupies no time,
 * so it can't collide with anything, and letting it through would make
 * "touching events don't conflict" accidentally false for it.
 */
export function eventInterval(event: CalEvent): EventInterval | null {
  const start = parseInstant(event.start);
  const end = parseInstant(event.end);
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  if (end <= start) return null;
  return { start, end };
}

/**
 * Half-open overlap: touching is not overlapping. A 10:00–11:00 followed by
 * an 11:00–12:00 is a back-to-back day, not a conflict — the single most
 * important boundary case in the whole file.
 */
export function intervalsOverlap(a: EventInterval, b: EventInterval): boolean {
  return a.start < b.end && b.start < a.end;
}

/** Milliseconds two intervals share, or 0. */
export function overlapMs(a: EventInterval, b: EventInterval): number {
  return Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));
}

/* -------------------------------------------------------------------------
 * People
 * ---------------------------------------------------------------------- */

/**
 * Stands in for "whoever owns this calendar" when an event names nobody.
 *
 * A solo event has no attendee list, but it still occupies *your* time, so
 * two of them at once is a real conflict. The sentinel is what makes that
 * fall out of the same shared-participant test rather than needing a special
 * case — and it's `\0`-prefixed so it can never collide with an address.
 */
export const SELF_PARTICIPANT = "\u0000self";

export interface ConflictOptions {
  /**
   * Only report a collision when the two events share at least one person.
   * Default `false` — the plain "these two overlap" question. The panel
   * passes `true`, because that's the version worth interrupting someone for.
   */
  requireSharedAttendee?: boolean;
  /**
   * Who "you" are. With `requireSharedAttendee`, an event you're on and an
   * event with no attendees at all both count as yours, so they conflict with
   * each other. Without a viewer, an event with no attendees is still
   * "self" — it just can't be matched against a named person.
   */
  viewer?: string;
  /**
   * Whether an all-day event can conflict. Default `false`: an all-day
   * banner is a label on the day ("Croatia", "Release week"), not a block of
   * occupied hours, and treating it as one makes every meeting that week a
   * conflict. A host with genuinely blocking all-day events opts in.
   */
  includeAllDay?: boolean;
  /**
   * Ignore attendees who declined when working out who's on an event.
   * Default `true` — somebody who said no isn't double-booked.
   */
  ignoreDeclined?: boolean;
}

/**
 * The set of people an event occupies time for: its organiser plus its
 * attendees, lowercased. Falls back to `SELF_PARTICIPANT` (and the viewer, if
 * given) when the event names nobody.
 */
export function participantsOf(
  event: CalEvent,
  opts: ConflictOptions = {},
): Set<string> {
  const ignoreDeclined = opts.ignoreDeclined !== false;
  const out = new Set<string>();
  if (event.organizer) out.add(emailKey(event.organizer));
  for (const a of event.attendees ?? []) {
    if (ignoreDeclined && attendeeStatus(a) === "declined") continue;
    out.add(emailKey(a.email));
  }
  if (out.size === 0) {
    out.add(SELF_PARTICIPANT);
    if (opts.viewer) out.add(emailKey(opts.viewer));
  }
  return out;
}

/** Who both events occupy time for, in `a`'s order. Empty when nobody does. */
export function sharedParticipants(
  a: CalEvent,
  b: CalEvent,
  opts: ConflictOptions = {},
): string[] {
  const other = participantsOf(b, opts);
  return [...participantsOf(a, opts)].filter((p) => other.has(p));
}

/* -------------------------------------------------------------------------
 * Conflicts
 * ---------------------------------------------------------------------- */

/** Can this event collide with anything at all, before looking at a partner? */
export function isBlocking(event: CalEvent, opts: ConflictOptions = {}): boolean {
  if (!isBusy(event)) return false;
  if (!opts.includeAllDay && (event.allDay === true || isDateOnly(event.start)))
    return false;
  return eventInterval(event) !== null;
}

/** Two events, the time they share, and who's double-booked by it. */
export interface ConflictPair {
  a: CalEvent;
  b: CalEvent;
  /** the shared slice, epoch ms, half-open */
  overlap: EventInterval;
  /**
   * Who's on both. Contains `SELF_PARTICIPANT` when the collision is on an
   * event that names nobody. Empty only when `requireSharedAttendee` is off.
   */
  shared: string[];
}

/**
 * Do these two conflict? Same-id pairs never do — an event doesn't conflict
 * with itself, which matters because `conflictsFor` is usually called with
 * the event still in the list.
 */
export function isConflicting(
  a: CalEvent,
  b: CalEvent,
  opts: ConflictOptions = {},
): boolean {
  return conflictBetween(a, b, opts) !== null;
}

/** The pair, or `null` if these two don't conflict. */
export function conflictBetween(
  a: CalEvent,
  b: CalEvent,
  opts: ConflictOptions = {},
): ConflictPair | null {
  if (a.id === b.id) return null;
  if (!isBlocking(a, opts) || !isBlocking(b, opts)) return null;
  const ia = eventInterval(a);
  const ib = eventInterval(b);
  if (!ia || !ib || !intervalsOverlap(ia, ib)) return null;
  const shared = opts.requireSharedAttendee ? sharedParticipants(a, b, opts) : [];
  if (opts.requireSharedAttendee && shared.length === 0) return null;
  return {
    a,
    b,
    overlap: {
      start: Math.max(ia.start, ib.start),
      end: Math.min(ia.end, ib.end),
    },
    shared,
  };
}

/**
 * Every conflicting pair in the list.
 *
 * Sorted by start, then swept against a small active set, so it's
 * O(n log n + k) in the number of pairs actually reported rather than the
 * O(n²) the naive double loop costs on a busy month. Pair order within a
 * result is always (earlier start first, id as the tie-break), so the output
 * is stable across renders.
 */
export function findConflicts(
  events: readonly CalEvent[],
  opts: ConflictOptions = {},
): ConflictPair[] {
  const blocking = events
    .filter((e) => isBlocking(e, opts))
    .map((e) => ({ event: e, interval: eventInterval(e)! }))
    .sort(
      (x, y) =>
        x.interval.start - y.interval.start ||
        x.interval.end - y.interval.end ||
        x.event.id.localeCompare(y.event.id),
    );

  const out: ConflictPair[] = [];
  const active: typeof blocking = [];
  for (const cur of blocking) {
    // drop everything that ended at or before this one starts
    for (let i = active.length - 1; i >= 0; i--) {
      if (active[i].interval.end <= cur.interval.start) active.splice(i, 1);
    }
    for (const open of active) {
      const pair = conflictBetween(open.event, cur.event, opts);
      if (pair) out.push(pair);
    }
    active.push(cur);
  }
  return out;
}

/**
 * The events that conflict with `event`, earliest first. `events` may
 * contain `event` itself — it's filtered by id, not by identity.
 */
export function conflictsFor(
  event: CalEvent,
  events: readonly CalEvent[],
  opts: ConflictOptions = {},
): CalEvent[] {
  if (!isBlocking(event, opts)) return [];
  const hits: { e: CalEvent; start: number }[] = [];
  for (const other of events) {
    if (!conflictBetween(event, other, opts)) continue;
    hits.push({ e: other, start: parseInstant(other.start) });
  }
  return hits
    .sort((x, y) => x.start - y.start || x.e.id.localeCompare(y.e.id))
    .map((h) => h.e);
}

/**
 * Connected components of the conflict graph — a "3 things at 2pm" cluster
 * rather than three separate pairs. Only events involved in at least one
 * conflict appear; clusters are ordered by their earliest start, and members
 * within a cluster by start then id.
 *
 * Union-find over the pairs `findConflicts` already computed, so this costs
 * one extra near-linear pass rather than a second sweep.
 */
export function conflictClusters(
  events: readonly CalEvent[],
  opts: ConflictOptions = {},
): CalEvent[][] {
  const pairs = findConflicts(events, opts);
  if (pairs.length === 0) return [];

  const parent = new Map<string, string>();
  const find = (id: string): string => {
    let root = parent.get(id) ?? id;
    if (root !== id) {
      root = find(root);
      parent.set(id, root);
    }
    return root;
  };
  const union = (x: string, y: string) => {
    const rx = find(x);
    const ry = find(y);
    if (rx !== ry) parent.set(rx, ry);
  };

  const byId = new Map<string, CalEvent>();
  for (const p of pairs) {
    byId.set(p.a.id, p.a);
    byId.set(p.b.id, p.b);
    parent.set(p.a.id, parent.get(p.a.id) ?? p.a.id);
    parent.set(p.b.id, parent.get(p.b.id) ?? p.b.id);
    union(p.a.id, p.b.id);
  }

  const groups = new Map<string, CalEvent[]>();
  for (const [id, event] of byId) {
    const root = find(id);
    const group = groups.get(root);
    if (group) group.push(event);
    else groups.set(root, [event]);
  }

  const startOf = (e: CalEvent) => parseInstant(e.start);
  const clusters = [...groups.values()].map((g) =>
    g.sort((x, y) => startOf(x) - startOf(y) || x.id.localeCompare(y.id)),
  );
  return clusters.sort(
    (x, y) => startOf(x[0]) - startOf(y[0]) || x[0].id.localeCompare(y[0].id),
  );
}

/**
 * "Overlaps Design review" / "Overlaps Design review and 2 others" — the
 * panel's one-line warning. Empty string for no conflicts, so the caller can
 * test the list rather than the sentence.
 */
export function describeConflicts(conflicts: readonly CalEvent[]): string {
  if (conflicts.length === 0) return "";
  const first = eventTitle(conflicts[0]);
  if (conflicts.length === 1) return `Overlaps ${first}`;
  if (conflicts.length === 2) {
    const second = eventTitle(conflicts[1]);
    return `Overlaps ${first} and ${second}`;
  }
  return `Overlaps ${first} and ${conflicts.length - 1} others`;
}
