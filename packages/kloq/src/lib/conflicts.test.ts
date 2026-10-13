import { describe, expect, it } from "vitest";
import {
  conflictBetween,
  conflictClusters,
  conflictsFor,
  describeConflicts,
  eventInterval,
  findConflicts,
  intervalsOverlap,
  isBlocking,
  isConflicting,
  overlapMs,
  participantsOf,
  SELF_PARTICIPANT,
  sharedParticipants,
  type ConflictOptions,
  conflictScopeOf,
  registerConflictScope,
  setConflictScope,
} from "./conflicts";
import { formatInstant, type Attendee, type CalEvent } from "./calendar-types";

/* ── fixtures ─────────────────────────────────────────────────────────── */

const at = (d: number, h: number, mi = 0) =>
  formatInstant(new Date(2026, 7, d, h, mi));

const ms = (d: number, h: number, mi = 0) => new Date(2026, 7, d, h, mi).getTime();

interface EvOpts {
  day?: number;
  busy?: boolean;
  attendees?: (string | Attendee)[];
  organizer?: string;
  title?: string;
}

/** A timed event on 7 Aug 2026 unless told otherwise. */
const ev = (
  id: string,
  startHour: number,
  endHour: number,
  o: EvOpts = {},
): CalEvent => ({
  id,
  title: o.title ?? id,
  color: "blue",
  start: at(o.day ?? 7, Math.floor(startHour), Math.round((startHour % 1) * 60)),
  end: at(o.day ?? 7, Math.floor(endHour), Math.round((endHour % 1) * 60)),
  ...(o.busy === undefined ? {} : { busy: o.busy }),
  ...(o.organizer ? { organizer: o.organizer } : {}),
  ...(o.attendees
    ? {
        attendees: o.attendees.map((a) =>
          typeof a === "string" ? { email: a } : a,
        ),
      }
    : {}),
});

const banner = (id: string, from: number, toExclusive: number): CalEvent => ({
  id,
  title: id,
  color: "rose",
  allDay: true,
  start: `2026-08-${String(from).padStart(2, "0")}`,
  end: `2026-08-${String(toExclusive).padStart(2, "0")}`,
});

const shared: ConflictOptions = { requireSharedAttendee: true };
const ids = (list: readonly CalEvent[]) => list.map((e) => e.id);

/* ── intervals ────────────────────────────────────────────────────────── */

describe("eventInterval", () => {
  it("reads a timed event's real instants", () => {
    expect(eventInterval(ev("a", 9, 10))).toEqual({
      start: ms(7, 9),
      end: ms(7, 10),
    });
  });

  it("reads an all-day event's EXCLUSIVE end as local midnight", () => {
    expect(eventInterval(banner("a", 7, 8))).toEqual({
      start: ms(7, 0),
      end: ms(8, 0),
    });
  });

  it("is null for unparseable instants", () => {
    expect(
      eventInterval({ id: "x", title: "x", color: "blue", start: "?", end: "?" }),
    ).toBeNull();
  });

  it("is null for a zero- or negative-length event — it occupies no time", () => {
    expect(eventInterval(ev("a", 9, 9))).toBeNull();
    expect(eventInterval(ev("a", 10, 9))).toBeNull();
  });
});

describe("intervalsOverlap / overlapMs", () => {
  const a = { start: 10, end: 20 };
  it("is half-open — touching is not overlapping", () => {
    expect(intervalsOverlap(a, { start: 20, end: 30 })).toBe(false);
    expect(intervalsOverlap({ start: 0, end: 10 }, a)).toBe(false);
    expect(intervalsOverlap(a, { start: 19, end: 30 })).toBe(true);
  });

  it("measures the shared slice", () => {
    expect(overlapMs(a, { start: 15, end: 30 })).toBe(5);
    expect(overlapMs(a, { start: 20, end: 30 })).toBe(0);
    expect(overlapMs(a, { start: 12, end: 14 })).toBe(2);
  });
});

/* ── blocking ─────────────────────────────────────────────────────────── */

describe("isBlocking", () => {
  it("counts a plain event — absent busy means busy", () => {
    expect(isBlocking(ev("a", 9, 10))).toBe(true);
    expect(isBlocking(ev("a", 9, 10, { busy: true }))).toBe(true);
  });

  it("excludes a free event", () => {
    expect(isBlocking(ev("a", 9, 10, { busy: false }))).toBe(false);
  });

  it("excludes an all-day banner by default, includes it on request", () => {
    expect(isBlocking(banner("a", 7, 8))).toBe(false);
    expect(isBlocking(banner("a", 7, 8), { includeAllDay: true })).toBe(true);
  });

  it("still honours free on an all-day event that was opted in", () => {
    expect(
      isBlocking({ ...banner("a", 7, 8), busy: false }, { includeAllDay: true }),
    ).toBe(false);
  });
});

/* ── people ───────────────────────────────────────────────────────────── */

describe("participantsOf", () => {
  it("is the organiser plus the attendees, lowercased", () => {
    const e = ev("a", 9, 10, {
      organizer: "Boss@Acme.com",
      attendees: ["Sam@Acme.com"],
    });
    expect([...participantsOf(e)]).toEqual(["boss@acme.com", "sam@acme.com"]);
  });

  it("drops attendees who declined", () => {
    const e = ev("a", 9, 10, {
      attendees: [{ email: "sam@acme.com", status: "declined" }, "mo@acme.com"],
    });
    expect([...participantsOf(e)]).toEqual(["mo@acme.com"]);
    expect([...participantsOf(e, { ignoreDeclined: false })]).toEqual([
      "sam@acme.com",
      "mo@acme.com",
    ]);
  });

  it("falls back to the self sentinel when the event names nobody", () => {
    expect([...participantsOf(ev("a", 9, 10))]).toEqual([SELF_PARTICIPANT]);
    expect([...participantsOf(ev("a", 9, 10), { viewer: "me@acme.com" })]).toEqual([
      SELF_PARTICIPANT,
      "me@acme.com",
    ]);
  });

  it("falls back to self when everyone on it declined", () => {
    const e = ev("a", 9, 10, {
      attendees: [{ email: "sam@acme.com", status: "declined" }],
    });
    expect(participantsOf(e).has(SELF_PARTICIPANT)).toBe(true);
  });
});

describe("sharedParticipants", () => {
  it("finds a person on both invites, case-insensitively", () => {
    const a = ev("a", 9, 10, { attendees: ["Sam@Acme.com", "mo@acme.com"] });
    const b = ev("b", 9, 10, { attendees: ["sam@ACME.com"] });
    expect(sharedParticipants(a, b)).toEqual(["sam@acme.com"]);
  });

  it("matches an organiser against an attendee", () => {
    const a = ev("a", 9, 10, { organizer: "sam@acme.com" });
    const b = ev("b", 9, 10, { attendees: ["sam@acme.com"] });
    expect(sharedParticipants(a, b)).toEqual(["sam@acme.com"]);
  });

  it("is empty for two invites with nobody in common", () => {
    const a = ev("a", 9, 10, { attendees: ["sam@acme.com"] });
    const b = ev("b", 9, 10, { attendees: ["mo@acme.com"] });
    expect(sharedParticipants(a, b)).toEqual([]);
  });

  it("pairs two solo events through the self sentinel", () => {
    expect(sharedParticipants(ev("a", 9, 10), ev("b", 9, 10))).toEqual([
      SELF_PARTICIPANT,
    ]);
  });

  it("does not pair a solo event with someone else's meeting", () => {
    const meeting = ev("b", 9, 10, { attendees: ["sam@acme.com"] });
    expect(sharedParticipants(ev("a", 9, 10), meeting)).toEqual([]);
    // …unless the viewer is on it
    expect(
      sharedParticipants(ev("a", 9, 10), meeting, { viewer: "sam@acme.com" }),
    ).toEqual(["sam@acme.com"]);
  });
});

/* ── pairwise ─────────────────────────────────────────────────────────── */

describe("conflictBetween", () => {
  it("reports the shared slice", () => {
    const pair = conflictBetween(ev("a", 9, 11), ev("b", 10, 12));
    expect(pair?.overlap).toEqual({ start: ms(7, 10), end: ms(7, 11) });
  });

  it("does not conflict with itself", () => {
    const a = ev("a", 9, 11);
    expect(conflictBetween(a, { ...a })).toBeNull();
  });

  it("does not fire on back-to-back events", () => {
    expect(isConflicting(ev("a", 9, 10), ev("b", 10, 11))).toBe(false);
  });

  it("fires on a one-minute overlap", () => {
    expect(isConflicting(ev("a", 9, 10), ev("b", 9.75, 11))).toBe(true);
  });

  it("fires on full containment", () => {
    expect(isConflicting(ev("a", 9, 17), ev("b", 12, 13))).toBe(true);
  });

  it("never fires when either side is free", () => {
    expect(isConflicting(ev("a", 9, 11, { busy: false }), ev("b", 10, 12))).toBe(false);
    expect(isConflicting(ev("a", 9, 11), ev("b", 10, 12, { busy: false }))).toBe(false);
  });

  it("ignores events on different days", () => {
    expect(isConflicting(ev("a", 9, 11), ev("b", 9, 11, { day: 8 }))).toBe(false);
  });

  it("ignores an all-day banner unless it was opted in", () => {
    const timed = ev("a", 9, 11);
    expect(isConflicting(timed, banner("b", 7, 8))).toBe(false);
    expect(isConflicting(timed, banner("b", 7, 8), { includeAllDay: true })).toBe(true);
    // and the banner still has to actually cover the day
    expect(isConflicting(timed, banner("b", 8, 9), { includeAllDay: true })).toBe(false);
  });

  it("with requireSharedAttendee, only fires for a person on both", () => {
    const mine = ev("a", 9, 11, { attendees: ["sam@acme.com"] });
    const theirs = ev("b", 10, 12, { attendees: ["mo@acme.com"] });
    const also = ev("c", 10, 12, { attendees: ["sam@acme.com", "jo@acme.com"] });
    expect(isConflicting(mine, theirs)).toBe(true); // plain overlap
    expect(isConflicting(mine, theirs, shared)).toBe(false); // …but not for anyone
    expect(isConflicting(mine, also, shared)).toBe(true);
    expect(conflictBetween(mine, also, shared)?.shared).toEqual(["sam@acme.com"]);
  });

  it("with requireSharedAttendee, a declined guest is not double-booked", () => {
    const a = ev("a", 9, 11, { attendees: ["sam@acme.com"] });
    const b = ev("b", 10, 12, {
      attendees: [{ email: "sam@acme.com", status: "declined" }, "mo@acme.com"],
    });
    expect(isConflicting(a, b, shared)).toBe(false);
    expect(isConflicting(a, b, { ...shared, ignoreDeclined: false })).toBe(true);
  });

  it("with requireSharedAttendee, two of your own solo events still clash", () => {
    expect(isConflicting(ev("a", 9, 11), ev("b", 10, 12), shared)).toBe(true);
  });

  it("leaves `shared` empty when the shared test wasn't asked for", () => {
    expect(conflictBetween(ev("a", 9, 11), ev("b", 10, 12))?.shared).toEqual([]);
  });
});

/* ── whole-calendar ───────────────────────────────────────────────────── */

describe("findConflicts", () => {
  it("is empty for an empty or conflict-free calendar", () => {
    expect(findConflicts([])).toEqual([]);
    expect(findConflicts([ev("a", 9, 10), ev("b", 10, 11), ev("c", 11, 12)])).toEqual(
      [],
    );
  });

  it("reports each pair once, earlier event first", () => {
    const pairs = findConflicts([ev("b", 10, 12), ev("a", 9, 11)]);
    expect(pairs).toHaveLength(1);
    expect([pairs[0].a.id, pairs[0].b.id]).toEqual(["a", "b"]);
  });

  it("reports all three pairs of a triple booking", () => {
    const pairs = findConflicts([ev("a", 9, 12), ev("b", 10, 12), ev("c", 11, 12)]);
    expect(pairs.map((p) => `${p.a.id}${p.b.id}`).sort()).toEqual(["ab", "ac", "bc"]);
  });

  it("does not chain through a gap — A–B–C where A and C are disjoint", () => {
    const pairs = findConflicts([ev("a", 9, 11), ev("b", 10, 13), ev("c", 12, 14)]);
    expect(pairs.map((p) => `${p.a.id}${p.b.id}`).sort()).toEqual(["ab", "bc"]);
  });

  it("agrees with the naive O(n²) pairing on a mixed calendar", () => {
    const events = [
      ev("a", 9, 11),
      ev("b", 10, 10.5),
      ev("c", 11, 12, { busy: false }),
      ev("d", 11, 13),
      ev("e", 12, 14),
      ev("f", 9, 10, { day: 8 }),
      ev("g", 9.5, 9.75, { day: 8 }),
      banner("h", 7, 9),
    ];
    const naive: string[] = [];
    for (let i = 0; i < events.length; i++)
      for (let j = i + 1; j < events.length; j++)
        if (isConflicting(events[i], events[j]))
          naive.push([events[i].id, events[j].id].sort().join(""));
    expect(findConflicts(events).map((p) => [p.a.id, p.b.id].sort().join("")).sort()).toEqual(
      naive.sort(),
    );
  });

  it("does not mutate or reorder the input", () => {
    const input = [ev("b", 10, 12), ev("a", 9, 11)];
    const snapshot = structuredClone(input);
    findConflicts(input);
    expect(input).toEqual(snapshot);
  });
});

describe("conflictsFor", () => {
  const cal = [
    ev("me", 9, 11, { attendees: ["sam@acme.com"] }),
    ev("with-sam", 10, 12, { attendees: ["sam@acme.com"] }),
    ev("with-mo", 10, 12, { attendees: ["mo@acme.com"] }),
    ev("after", 11, 12, { attendees: ["sam@acme.com"] }),
    ev("free", 9.5, 10, { busy: false, attendees: ["sam@acme.com"] }),
  ];

  it("finds every overlapping busy event", () => {
    // equal starts tie-break on id, so the order is total and render-stable
    expect(ids(conflictsFor(cal[0], cal))).toEqual(["with-mo", "with-sam"]);
  });

  it("filters to the ones that share a person", () => {
    expect(ids(conflictsFor(cal[0], cal, shared))).toEqual(["with-sam"]);
  });

  it("excludes the event itself even though it's in the list", () => {
    expect(ids(conflictsFor(cal[0], cal))).not.toContain("me");
  });

  it("is empty for a free event — free never conflicts", () => {
    expect(conflictsFor(cal[4], cal)).toEqual([]);
  });

  it("orders by start", () => {
    const e = ev("x", 8, 18);
    const out = conflictsFor(e, [ev("late", 15, 16), ev("early", 9, 10), e]);
    expect(ids(out)).toEqual(["early", "late"]);
  });
});

describe("conflictClusters", () => {
  it("is empty when nothing conflicts", () => {
    expect(conflictClusters([ev("a", 9, 10), ev("b", 10, 11)])).toEqual([]);
  });

  it("groups a chain into one cluster even where the ends are disjoint", () => {
    const clusters = conflictClusters([
      ev("a", 9, 11),
      ev("b", 10, 13),
      ev("c", 12, 14),
    ]);
    expect(clusters.map(ids)).toEqual([["a", "b", "c"]]);
  });

  it("keeps separate collisions separate, ordered by start", () => {
    const clusters = conflictClusters([
      ev("late1", 15, 17),
      ev("late2", 16, 18),
      ev("early1", 9, 11),
      ev("early2", 10, 12),
    ]);
    expect(clusters.map(ids)).toEqual([
      ["early1", "early2"],
      ["late1", "late2"],
    ]);
  });

  it("leaves uninvolved events out entirely", () => {
    const clusters = conflictClusters([
      ev("a", 9, 11),
      ev("b", 10, 12),
      ev("alone", 14, 15),
    ]);
    expect(clusters.flat().map((e) => e.id)).not.toContain("alone");
  });
});

describe("describeConflicts", () => {
  it("names one, two, then counts", () => {
    const a = ev("a", 9, 10, { title: "Design review" });
    const b = ev("b", 9, 10, { title: "Standup" });
    const c = ev("c", 9, 10, { title: "1:1" });
    expect(describeConflicts([])).toBe("");
    expect(describeConflicts([a])).toBe("Overlaps Design review");
    expect(describeConflicts([a, b])).toBe("Overlaps Design review and Standup");
    expect(describeConflicts([a, b, c])).toBe("Overlaps Design review and 2 others");
  });

  it("falls back to Untitled for a nameless event", () => {
    expect(describeConflicts([ev("a", 9, 10, { title: "  " })])).toBe(
      "Overlaps Untitled",
    );
  });
});

describe("sameResource", () => {
  const room = (e: CalEvent) => (e as unknown as { resourceId?: string }).resourceId;
  const inRoom = (id: string, from: number, to: number, resourceId: string) =>
    ({ ...ev(id, from, to), resourceId }) as unknown as CalEvent;
  const sameResource = (a: CalEvent, b: CalEvent) => room(a) === room(b);

  it("overlapping bookings on different resources do not conflict", () => {
    const a = inRoom("a", 9, 11, "boardroom");
    const b = inRoom("b", 10, 12, "studio");
    const c = inRoom("c", 10, 12, "boardroom");
    expect(ids(conflictsFor(a, [a, b, c], { ...shared, viewer: "me@x.io" }))).toEqual(["b", "c"]);
    expect(ids(conflictsFor(a, [a, b, c], { ...shared, viewer: "me@x.io", sameResource }))).toEqual(["c"]);
  });

  it("a registered scope is never applied on its own: a check names its scope", () => {
    const store = {};
    const a = inRoom("a", 9, 11, "boardroom");
    const b = inRoom("b", 10, 12, "studio");
    expect(conflictScopeOf(store)).toBeUndefined();

    setConflictScope(store, sameResource);
    expect(conflictScopeOf(store)).toBe(sameResource);
    // a check that does not ask for the store's scope is untouched by it
    expect(isConflicting(a, b)).toBe(true);
    expect(isConflicting(a, b, { sameResource: conflictScopeOf(store) })).toBe(false);

    setConflictScope(store, null);
    expect(conflictScopeOf(store)).toBeUndefined();
  });

  it("two stores keep their own scope: mounting one view never changes another's conflicts", () => {
    const person = (e: CalEvent) => (e as unknown as { staffId?: string }).staffId;
    const samePerson = (a: CalEvent, b: CalEvent) => person(a) === person(b);
    const calendar = {};
    const rooms = {};
    const people = {};
    const a = { ...inRoom("a", 9, 12, "sunroom"), staffId: "ada" } as unknown as CalEvent;
    const b = { ...inRoom("b", 10, 11, "sunroom"), staffId: "ben" } as unknown as CalEvent;
    const c = { ...inRoom("c", 10, 11, "boardroom"), staffId: "ada" } as unknown as CalEvent;
    const seen = (store: object) =>
      ids(conflictsFor(a, [a, b, c], { sameResource: conflictScopeOf(store) }));

    expect(seen(calendar)).toEqual(["b", "c"]);

    const offRooms = registerConflictScope(rooms, sameResource);
    const offPeople = registerConflictScope(people, samePerson);
    expect(seen(calendar)).toEqual(["b", "c"]);
    expect(seen(rooms)).toEqual(["b"]);
    expect(seen(people)).toEqual(["c"]);

    offPeople();
    expect(seen(rooms)).toEqual(["b"]);
    expect(conflictScopeOf(people)).toBeUndefined();
    offRooms();
    expect(seen(rooms)).toEqual(["b", "c"]);
  });

  it("two views on one store unregister only themselves", () => {
    const store = {};
    const other: typeof sameResource = () => true;
    const offFirst = registerConflictScope(store, sameResource);
    const offSecond = registerConflictScope(store, other);
    expect(conflictScopeOf(store)).toBe(other);
    offSecond();
    expect(conflictScopeOf(store)).toBe(sameResource);
    offFirst();
    expect(conflictScopeOf(store)).toBeUndefined();
  });
});
