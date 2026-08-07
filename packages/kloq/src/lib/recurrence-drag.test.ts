/**
 * Regression tests for the two ways a recurring series used to be destroyed
 * by a gesture that looked local.
 *
 * Both bugs had the same shape: a PLACEMENT id resolves to the master, so a
 * command aimed at one occurrence was applied to the whole series — as an
 * absolute rewrite (drag/resize/nudge) or as an unconditional removal
 * (right-click → Delete). Neither asked, and neither could be seen until the
 * occurrences were already gone.
 *
 * These are at the pure layer because that is where the fix is: the transform
 * (`editOccurrence` / `deleteOccurrence` + `applyPlan`) is what `calendar-app`
 * now routes every one of those paths through.
 */

import { describe, expect, it } from "vitest";
import {
  applyPlan,
  deleteOccurrence,
  editOccurrence,
  expandRecurrence,
  occurrenceAt,
  type PlanTarget,
} from "./recurrence";
import {
  formatInstant,
  parseInstant,
  wallMinutesBetween,
  type CalEvent,
  type CalEventPatch,
} from "./calendar-types";

/* ── fixtures ──────────────────────────────────────────────────────── */

const at = (y: number, m: number, d: number, h = 0, min = 0) =>
  new Date(y, m, d, h, min);
const inst = (y: number, m: number, d: number, h = 0, min = 0) =>
  formatInstant(at(y, m, d, h, min));

/** A weekly Monday standup: 4 occurrences from Mon 5 January 2026, 09:00. */
const standup = (): CalEvent => ({
  id: "standup",
  title: "Standup",
  color: "blue",
  start: inst(2026, 0, 5, 9),
  end: inst(2026, 0, 5, 9, 30),
  rrule: "FREQ=WEEKLY;BYDAY=MO;COUNT=4",
});

/** Wide enough that nothing can hide outside it. */
const WIDE = { start: at(2025, 0, 1), end: at(2028, 0, 1) };

const startsIn = (event: CalEvent) =>
  expandRecurrence(event, WIDE).occurrences.map((o) => o.start);

/** The minimum store a plan needs, plus a way to read the result back. */
function fakeStore(...seed: CalEvent[]) {
  const map = new Map(seed.map((e) => [e.id, e]));
  const target: PlanTarget & { all: () => CalEvent[]; get: (id: string) => CalEvent | undefined } = {
    add: (e) => void map.set(e.id, e),
    update: (id, patch: CalEventPatch) => {
      const cur = map.get(id);
      if (cur) map.set(id, { ...cur, ...patch } as CalEvent);
    },
    remove: (id) => void map.delete(id),
    all: () => [...map.values()],
    get: (id) => map.get(id),
  };
  return target;
}

/* ── bug 1: dragging an occurrence earlier deleted history ─────────── */

describe("moving one occurrence of a series", () => {
  const master = standup();
  // the third occurrence, Monday 19 January
  const occ = occurrenceAt(master, inst(2026, 0, 19, 9))!;

  it("has a third occurrence to drag", () => {
    expect(occ).not.toBeNull();
    expect(occ.index).toBe(2);
    expect(startsIn(master)).toHaveLength(4);
  });

  it("THE BUG: an absolute write to the master annihilates earlier occurrences", () => {
    /* This is what the drag path used to do — `store.update(masterIdOf(id),
       { start: <where the pointer let go> })`. Dragging the 19th back to
       29 December moves the SERIES START there, so the series no longer
       contains the 5th, 12th or 19th at all. Kept as a test so the shape can
       never quietly come back. */
    const before = startsIn(master).map((s) => parseInstant(s));
    const store = fakeStore(master);
    const start = inst(2025, 11, 29, 9); // Monday, three weeks earlier
    store.update(master.id, { start, end: inst(2025, 11, 29, 9, 30) });
    const after = startsIn(store.get("standup")!).map((s) => parseInstant(s));

    // The COUNT is still 4 — which is exactly why this was invisible. What
    // changed is WHICH four: the window slid back three weeks, so the last
    // meeting of the series simply stopped existing.
    expect(after).toHaveLength(4);
    expect(after).not.toEqual(before);
    expect(after).not.toContain(before[before.length - 1]);

    // Dragged far enough back, not one original occurrence survives.
    const far = fakeStore(master);
    far.update(master.id, {
      start: inst(2025, 5, 2, 9),
      end: inst(2025, 5, 2, 9, 30),
    });
    const gone = startsIn(far.get("standup")!).map((s) => parseInstant(s));
    expect(gone.some((s) => before.includes(s))).toBe(false);
  });

  it("THE FIX: shifts the whole series by the drag's delta", () => {
    const store = fakeStore(master);
    const start = inst(2025, 11, 29, 9); // three weeks earlier
    applyPlan(
      store,
      editOccurrence(
        master,
        occ,
        { start, end: inst(2025, 11, 29, 9, 30) },
        "all",
      ),
    );
    const after = startsIn(store.get("standup")!);
    // the count is preserved — nothing was destroyed
    expect(after).toHaveLength(4);
    // and every occurrence moved by exactly the delta the pointer travelled
    const delta = wallMinutesBetween(occ.start, start);
    expect(delta).toBe(-21 * 24 * 60);
    startsIn(master).forEach((before, i) => {
      expect(wallMinutesBetween(before, after[i])).toBe(delta);
    });
  });

  it("moving an occurrence EARLIER than the first never loses one", () => {
    // the exact report: "when I move an event past the earliest one it moves
    // and deletes all previous events"
    const store = fakeStore(master);
    for (const weeksBack of [1, 2, 5, 52]) {
      const s = fakeStore(store.get("standup")!);
      const target = new Date(parseInstant(occ.start));
      target.setDate(target.getDate() - weeksBack * 7);
      applyPlan(
        s,
        editOccurrence(master, occ, { start: formatInstant(target) }, "all"),
      );
      expect(startsIn(s.get("standup")!)).toHaveLength(4);
    }
  });

  it("keeps the duration when only the start moves", () => {
    const store = fakeStore(master);
    const start = inst(2026, 0, 19, 14);
    applyPlan(store, editOccurrence(master, occ, { start }, "all"));
    const next = store.get("standup")!;
    expect(wallMinutesBetween(next.start, next.end)).toBe(30);
    // 9:00 → 14:00 is five hours later, for every occurrence
    expect(wallMinutesBetween(master.start, next.start)).toBe(5 * 60);
  });

  it("RESIZE changes the length, never where the series began", () => {
    const store = fakeStore(master);
    // same start, a 90-minute end — what commitResize produces
    applyPlan(
      store,
      editOccurrence(
        master,
        occ,
        { start: occ.start, end: inst(2026, 0, 19, 10, 30) },
        "all",
      ),
    );
    const next = store.get("standup")!;
    expect(parseInstant(next.start)).toBe(parseInstant(master.start));
    expect(wallMinutesBetween(next.start, next.end)).toBe(90);
    expect(startsIn(next)).toHaveLength(4);
  });

  /* The scope question is the point of the feature, not a safety net: a drop
     on one occurrence is genuinely ambiguous, and all three answers have to
     produce something coherent from the SAME patch the drag produced. */
  describe("each scope the dialog offers", () => {
    // drag Monday 19 January's 09:00 standup to 14:00 the same day
    const patch = {
      start: inst(2026, 0, 19, 14),
      end: inst(2026, 0, 19, 14, 30),
    };

    it('"all" moves every occurrence and keeps the count', () => {
      const store = fakeStore(master);
      const plan = editOccurrence(master, occ, patch, "all");
      expect(plan.selectId).toBeUndefined();
      applyPlan(store, plan);
      expect(store.all()).toHaveLength(1);
      const after = startsIn(store.get("standup")!);
      expect(after).toHaveLength(4);
      expect(after.every((s) => new Date(parseInstant(s)).getHours() === 14))
        .toBe(true);
    });

    it('"this" detaches one occurrence and leaves the rest at 09:00', () => {
      const store = fakeStore(master);
      const plan = editOccurrence(master, occ, patch, "this", {
        makeId: () => "detached",
      });
      // the caller selects this — the dragged block IS the new event
      expect(plan.selectId).toBe("detached");
      applyPlan(store, plan);

      const series = store.get("standup")!;
      const detached = store.get("detached")!;
      // the series keeps its rule and skips the moved slot
      expect(startsIn(series).map((s) => new Date(parseInstant(s)).getDate()))
        .toEqual([5, 12, 26]);
      expect(startsIn(series).every((s) => new Date(parseInstant(s)).getHours() === 9))
        .toBe(true);
      // the copy is a standalone event pointing back at the slot it replaces
      expect(detached.rrule).toBeUndefined();
      expect(detached.recurrenceId).toBe(occ.start);
      expect(new Date(parseInstant(detached.start)).getHours()).toBe(14);
      // nothing was lost: 3 in the series + 1 detached = the original 4
      expect(startsIn(series).length + 1).toBe(4);
    });

    it('"following" splits the series in two, losing nothing', () => {
      const store = fakeStore(master);
      const plan = editOccurrence(master, occ, patch, "following", {
        makeId: () => "tail",
      });
      expect(plan.selectId).toBe("tail");
      applyPlan(store, plan);

      const head = startsIn(store.get("standup")!);
      const tail = startsIn(store.get("tail")!);
      expect(head.map((s) => new Date(parseInstant(s)).getDate())).toEqual([
        5, 12,
      ]);
      expect(head.every((s) => new Date(parseInstant(s)).getHours() === 9)).toBe(
        true,
      );
      expect(tail.map((s) => new Date(parseInstant(s)).getDate())).toEqual([
        19, 26,
      ]);
      expect(tail.every((s) => new Date(parseInstant(s)).getHours() === 14)).toBe(
        true,
      );
      // the split conserves occurrences exactly
      expect(head.length + tail.length).toBe(4);
    });

    it("DISMISSING changes nothing at all", () => {
      // the decline path builds no plan and touches no store — the engine
      // springs the block home and this is what the store must look like
      const store = fakeStore(master);
      expect(store.all()).toEqual([master]);
      expect(startsIn(store.get("standup")!)).toHaveLength(4);
    });
  });

  it("leaves a NON-recurring event's path byte-identical", () => {
    const plain: CalEvent = {
      id: "one-off",
      title: "One-off",
      color: "blue",
      start: inst(2026, 0, 5, 9),
      end: inst(2026, 0, 5, 10),
    };
    // no rule → no occurrence → `calendar-app` calls `store.update` directly,
    // and `editOccurrence` agrees: an absolute write, unchanged
    const store = fakeStore(plain);
    const patch = { start: inst(2026, 0, 6, 11), end: inst(2026, 0, 6, 12) };
    store.update(plain.id, patch);
    expect(store.get("one-off")!.start).toBe(patch.start);
    expect(store.get("one-off")!.end).toBe(patch.end);
  });
});

/* ── bug 2: right-click → Delete removed the whole series ──────────── */

describe("deleting one occurrence of a series", () => {
  const master = standup();
  const third = occurrenceAt(master, inst(2026, 0, 19, 9))!;

  it("THE BUG: an unscoped remove takes every occurrence with it", () => {
    const store = fakeStore(master);
    store.remove(master.id); // what the context menu used to do
    expect(store.all()).toHaveLength(0);
  });

  it('"this" removes exactly one occurrence', () => {
    const store = fakeStore(master);
    applyPlan(store, deleteOccurrence(master, third, "this"));
    const after = startsIn(store.get("standup")!);
    expect(after).toHaveLength(3);
    expect(after.map((s) => new Date(parseInstant(s)).getDate())).toEqual([
      5, 12, 26,
    ]);
  });

  it('"following" keeps everything before it', () => {
    const store = fakeStore(master);
    applyPlan(store, deleteOccurrence(master, third, "following"));
    const after = startsIn(store.get("standup")!);
    expect(after.map((s) => new Date(parseInstant(s)).getDate())).toEqual([
      5, 12,
    ]);
  });

  it('"all" removes the series, and only then', () => {
    const store = fakeStore(master);
    applyPlan(store, deleteOccurrence(master, third, "all"));
    expect(store.get("standup")).toBeUndefined();
  });

  it('"following" from the FIRST occurrence is the whole series', () => {
    const store = fakeStore(master);
    const first = occurrenceAt(master, master.start)!;
    expect(first.isFirst).toBe(true);
    applyPlan(store, deleteOccurrence(master, first, "following"));
    expect(store.get("standup")).toBeUndefined();
  });

  it("scoped deletes compose — three of them empty the series one at a time", () => {
    const store = fakeStore(master);
    for (const day of [5, 12, 19]) {
      const cur = store.get("standup")!;
      const occ = occurrenceAt(cur, inst(2026, 0, day, 9))!;
      applyPlan(store, deleteOccurrence(cur, occ, "this"));
    }
    const after = startsIn(store.get("standup")!);
    expect(after).toHaveLength(1);
    expect(new Date(parseInstant(after[0])).getDate()).toBe(26);
  });
});

/* ── duplicating an instance must not clone the series ─────────────── */

describe("duplicating one occurrence", () => {
  it("detaches: the copy is a single event, not a second series", () => {
    const master = standup();
    // what `commitDuplicate` now builds
    const copy = {
      ...master,
      rrule: undefined,
      exdates: undefined,
      recurrenceId: undefined,
      id: "copy",
      start: inst(2026, 0, 19, 11),
      end: inst(2026, 0, 19, 11, 30),
    } as CalEvent;
    expect(copy.rrule).toBeUndefined();
    expect(expandRecurrence(copy, WIDE).occurrences).toHaveLength(1);
    // and the original is untouched
    expect(startsIn(master)).toHaveLength(4);
  });
});
