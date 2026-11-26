import { describe, expect, it, vi } from "vitest";
import type { CalEvent, DayColumns } from "./calendar-types";
import {
  allDaySlot,
  allows,
  createConstraints,
  disabledAllDayColumns,
  disabledBands,
  EXEMPTS_ORIGIN,
  newlyOccupied,
  NO_CONSTRAINTS,
  refusalOf,
  slotAllowed,
  timedSlot,
  withinBounds,
  type Slot,
} from "./constraints";

/* Local dates throughout — the module never touches `Intl` and the engine
   injects the zone conversion, so these run in any TZ. */
const at = (y: number, m: number, d: number, h = 0, min = 0) =>
  new Date(y, m - 1, d, h, min, 0, 0);

const timed = (start: Date, end: Date): Slot => ({ start, end, allDay: false });
const allDay = (start: Date, end: Date): Slot => ({ start, end, allDay: true });

const view: DayColumns = {
  days: [at(2026, 8, 10), at(2026, 8, 11), at(2026, 8, 12), at(2026, 8, 13)],
};

const anEvent: CalEvent = {
  id: "e1",
  title: "Design review",
  color: "blue",
  start: "2026-08-10T10:00:00Z",
  end: "2026-08-10T11:00:00Z",
};

/* ── the resolver ──────────────────────────────────────────────────── */

describe("createConstraints", () => {
  it("is inert with nothing passed — the whole default path", () => {
    expect(NO_CONSTRAINTS.active).toBe(false);
    expect(NO_CONSTRAINTS.hasBounds).toBe(false);
    expect(NO_CONSTRAINTS.hasSlotRule).toBe(false);
    expect(NO_CONSTRAINTS.hasDropRule).toBe(false);
    // and the predicates are still callable, so nothing downstream branches
    expect(NO_CONSTRAINTS.isSlotDisabled(timed(at(2026, 8, 10), at(2026, 8, 11)))).toBe(
      false,
    );
    expect(NO_CONSTRAINTS.canDrop(anEvent, timed(at(2026, 8, 10), at(2026, 8, 11)))).toBe(
      true,
    );
  });

  it("goes active on any one of the four", () => {
    expect(createConstraints({ minDate: at(2026, 8, 10) }).active).toBe(true);
    expect(createConstraints({ maxDate: at(2026, 8, 10) }).active).toBe(true);
    expect(createConstraints({ isSlotDisabled: () => false }).active).toBe(true);
    expect(createConstraints({ canDrop: () => true }).active).toBe(true);
  });

  it("degrades an invalid date instead of throwing", () => {
    const c = createConstraints({ minDate: new Date("nope") });
    expect(c.active).toBe(false);
    expect(c.minTime).toBe(-Infinity);
  });

  it("coerces a sloppy predicate's return value", () => {
    // a host returning a truthy non-boolean means "disabled"; anything else
    // means "not disabled" — never `undefined` leaking out as a refusal
    const c = createConstraints({
      isSlotDisabled: () => undefined as unknown as boolean,
      canDrop: () => undefined as unknown as boolean,
    });
    expect(c.isSlotDisabled(timed(at(2026, 8, 10), at(2026, 8, 11)))).toBe(false);
    expect(c.canDrop(anEvent, timed(at(2026, 8, 10), at(2026, 8, 11)))).toBe(true);
  });

  it("accepts an inverted window as refusal-of-everything", () => {
    const c = createConstraints({
      minDate: at(2026, 8, 12),
      maxDate: at(2026, 8, 10),
    });
    expect(c.active).toBe(true);
    expect(withinBounds(c, timed(at(2026, 8, 11, 9), at(2026, 8, 11, 10)))).toBe(false);
  });
});

/* ── bounds, exactly ───────────────────────────────────────────────── */

describe("withinBounds", () => {
  const c = createConstraints({
    minDate: at(2026, 8, 11, 9, 0),
    maxDate: at(2026, 8, 11, 17, 0),
  });

  it("admits a slot that starts exactly at minDate", () => {
    expect(withinBounds(c, timed(at(2026, 8, 11, 9, 0), at(2026, 8, 11, 10, 0)))).toBe(
      true,
    );
  });

  it("refuses a slot that ENDS exactly at minDate", () => {
    // it lies entirely before the floor — the boundary case the half-open
    // slot makes easy to get backwards
    expect(withinBounds(c, timed(at(2026, 8, 11, 8, 0), at(2026, 8, 11, 9, 0)))).toBe(
      false,
    );
  });

  it("admits a slot that ends exactly at maxDate", () => {
    expect(withinBounds(c, timed(at(2026, 8, 11, 16, 0), at(2026, 8, 11, 17, 0)))).toBe(
      true,
    );
  });

  it("refuses a slot that STARTS exactly at maxDate", () => {
    expect(withinBounds(c, timed(at(2026, 8, 11, 17, 0), at(2026, 8, 11, 18, 0)))).toBe(
      false,
    );
  });

  it("refuses a slot straddling either edge", () => {
    expect(withinBounds(c, timed(at(2026, 8, 11, 8, 30), at(2026, 8, 11, 9, 30)))).toBe(
      false,
    );
    expect(withinBounds(c, timed(at(2026, 8, 11, 16, 30), at(2026, 8, 11, 17, 30)))).toBe(
      false,
    );
  });

  it("compares all-day slots at DAY granularity", () => {
    // minDate is 9am on the 11th; an all-day event ON the 11th is still fine,
    // because a date-only slot is a calendar day and not a moment
    expect(withinBounds(c, allDay(at(2026, 8, 11), at(2026, 8, 12)))).toBe(true);
    // …and the day before is not
    expect(withinBounds(c, allDay(at(2026, 8, 10), at(2026, 8, 11)))).toBe(false);
    // maxDate is 5pm on the 11th, so the whole of the 11th is available
    expect(withinBounds(c, allDay(at(2026, 8, 11), at(2026, 8, 12)))).toBe(true);
    expect(withinBounds(c, allDay(at(2026, 8, 11), at(2026, 8, 13)))).toBe(false);
  });

  it("is a no-op with no bounds at all", () => {
    const none = createConstraints({ isSlotDisabled: () => true });
    expect(withinBounds(none, timed(at(1970, 1, 1), at(2999, 1, 1)))).toBe(true);
  });
});

/* ── the "nothing is trapped" primitive ────────────────────────────── */

describe("newlyOccupied", () => {
  const t = (h1: number, h2: number) => timed(at(2026, 8, 11, h1), at(2026, 8, 11, h2));

  it("returns the whole target with no origin", () => {
    expect(newlyOccupied(t(9, 10))).toEqual([t(9, 10)]);
  });

  it("returns the whole target when the two are disjoint", () => {
    expect(newlyOccupied(t(14, 15), t(9, 10))).toEqual([t(14, 15)]);
    // touching, not overlapping
    expect(newlyOccupied(t(10, 11), t(9, 10))).toEqual([t(10, 11)]);
  });

  it("returns only the leading sliver when the target grows backwards", () => {
    expect(newlyOccupied(t(8, 10), t(9, 10))).toEqual([t(8, 9)]);
  });

  it("returns only the trailing sliver when the target grows forwards", () => {
    expect(newlyOccupied(t(9, 12), t(9, 10))).toEqual([t(10, 12)]);
  });

  it("returns both slivers when the target grows at each end", () => {
    expect(newlyOccupied(t(8, 12), t(9, 10))).toEqual([t(8, 9), t(10, 12)]);
  });

  it("returns nothing when the target is inside the origin — a shrink", () => {
    expect(newlyOccupied(t(9, 10), t(8, 12))).toEqual([]);
    expect(newlyOccupied(t(9, 10), t(9, 10))).toEqual([]);
  });

  it("treats a change of all-day-ness as entirely new territory", () => {
    const target = allDay(at(2026, 8, 11), at(2026, 8, 12));
    expect(newlyOccupied(target, t(9, 10))).toEqual([target]);
  });

  it("treats another row as entirely new territory", () => {
    // same hours, different lane: nothing the event covered on its own row carries over
    const target = { ...t(9, 10), laneId: "room-b" };
    expect(newlyOccupied(target, { ...t(9, 10), laneId: "room-a" })).toEqual([target]);
  });

  it("keeps the row on the pieces it returns", () => {
    const row = (h1: number, h2: number) => ({ ...t(h1, h2), laneId: "room-a" });
    expect(newlyOccupied(row(8, 12), row(9, 10))).toEqual([row(8, 9), row(10, 12)]);
  });
});

/* ── the per-gesture rules ─────────────────────────────────────────── */

describe("per-gesture rules", () => {
  /* Lunch — noon to 1pm — is blocked, every day. Any timed slot that
     OVERLAPS it is refused, which is the shape a real host rule takes. */
  const lunch = createConstraints({
    isSlotDisabled: (s) => {
      if (s.allDay) return false;
      const noon = new Date(s.start).setHours(12, 0, 0, 0);
      return s.start.getTime() < noon + 3_600_000 && s.end.getTime() > noon;
    },
  });
  const t = (h1: number, h2: number) => timed(at(2026, 8, 11, h1), at(2026, 8, 11, h2));

  it("checks a create's WHOLE body — there is nothing it already had", () => {
    expect(allows(lunch, { gesture: "create", target: t(9, 10) })).toBe(true);
    expect(allows(lunch, { gesture: "create", target: t(11, 13) })).toBe(false);
  });

  it("checks a move's whole body when it relocates clear of itself", () => {
    const origin = t(9, 10);
    expect(
      allows(lunch, { gesture: "move", target: t(12, 13), origin, event: anEvent }),
    ).toBe(false);
    expect(
      allows(lunch, { gesture: "move", target: t(14, 15), origin, event: anEvent }),
    ).toBe(true);
  });

  it("lets a move slide an already-blocked event OUT, but not deeper", () => {
    const stuck = t(12, 13); // sitting in the blocked hour already
    // one hour earlier: the only sliver it newly enters is 11–12, which is
    // clear, even though the RESULTING body would fail a whole-body check
    expect(
      allows(lunch, { gesture: "move", target: t(11, 12), origin: stuck, event: anEvent }),
    ).toBe(true);
    // …and pushing an 11–12 event down into 11–13 newly enters 12–13, so no
    expect(
      allows(lunch, {
        gesture: "move",
        target: t(11, 13),
        origin: t(11, 12),
        event: anEvent,
      }),
    ).toBe(false);
  });

  it("judges a resize on the SWEPT delta, so growing into lunch is refused", () => {
    const origin = t(10, 11);
    expect(
      allows(lunch, { gesture: "resize", target: t(10, 12), origin, event: anEvent }),
    ).toBe(true); // 11–12 is clear
    expect(
      allows(lunch, { gesture: "resize", target: t(10, 14), origin, event: anEvent }),
    ).toBe(false); // sweeps 11–14, which contains the blocked hour
  });

  it("always lets a resize SHRINK, even out of a blocked region", () => {
    const stuck = t(11, 14); // already overlaps lunch
    expect(
      allows(lunch, { gesture: "resize", target: t(11, 12), origin: stuck, event: anEvent }),
    ).toBe(true);
    // and the same body as a MOVE-style whole-body check would have refused it
    expect(allows(lunch, { gesture: "create", target: t(11, 12) })).toBe(true);
    expect(
      allows(lunch, { gesture: "resize", target: t(13, 14), origin: stuck, event: anEvent }),
    ).toBe(true);
  });

  it("gives a duplicate NO exemption — the copy occupies the slot on its own", () => {
    const stuck = t(12, 13);
    // a move of the same event over the same pixels is a no-op and allowed…
    expect(
      allows(lunch, { gesture: "move", target: t(12, 13), origin: stuck, event: anEvent }),
    ).toBe(true);
    // …but leaving a second copy there is not
    expect(
      allows(lunch, {
        gesture: "duplicate",
        target: t(12, 13),
        origin: stuck,
        event: anEvent,
      }),
    ).toBe(false);
  });

  it("treats a paste exactly like a duplicate", () => {
    expect(
      allows(lunch, {
        gesture: "paste",
        target: t(12, 13),
        origin: t(12, 13),
        event: anEvent,
      }),
    ).toBe(false);
  });

  it("keeps the exemption table honest", () => {
    expect(EXEMPTS_ORIGIN).toEqual({
      create: false,
      move: true,
      resize: true,
      "lane-move": true,
      "lane-resize": true,
      duplicate: false,
      paste: false,
    });
  });
});

describe("the lane's two gestures", () => {
  // weekends refuse all-day events
  const weekdaysOnly = createConstraints({
    isSlotDisabled: (s) => s.allDay && [0, 6].includes(s.start.getDay()),
  });
  // 2026-08-10 is a Monday, so days[] runs Mon–Thu; add the weekend
  const wk: DayColumns = {
    days: [at(2026, 8, 14), at(2026, 8, 15), at(2026, 8, 16), at(2026, 8, 17)],
  }; // Fri, Sat, Sun, Mon

  it("refuses a lane-move onto a refused day", () => {
    const origin = allDaySlot(wk, 0, 0);
    expect(
      allows(weekdaysOnly, {
        gesture: "lane-move",
        target: allDaySlot(wk, 1, 1),
        origin,
        event: anEvent,
      }),
    ).toBe(false);
    expect(
      allows(weekdaysOnly, {
        gesture: "lane-move",
        target: allDaySlot(wk, 3, 3),
        origin,
        event: anEvent,
      }),
    ).toBe(true);
  });

  it("refuses a lane-resize that grows onto a refused day, but not one that shrinks off it", () => {
    const origin = allDaySlot(wk, 0, 0); // Fri
    expect(
      allows(weekdaysOnly, {
        gesture: "lane-resize",
        target: allDaySlot(wk, 0, 2), // Fri–Sun
        origin,
        event: anEvent,
      }),
    ).toBe(false);
    // an existing Fri–Sun span pulling back to Fri–Sat sweeps nothing new
    expect(
      allows(weekdaysOnly, {
        gesture: "lane-resize",
        target: allDaySlot(wk, 0, 1),
        origin: allDaySlot(wk, 0, 2),
        event: anEvent,
      }),
    ).toBe(true);
  });
});

/* ── canDrop ───────────────────────────────────────────────────────── */

describe("canDrop", () => {
  it("depends on the event being moved, not just the time", () => {
    // "nothing over an hour in this slot" — a rule about the event
    const c = createConstraints({
      canDrop: (event, target) =>
        target.end.getTime() - target.start.getTime() <= 60 * 60 * 1000 ||
        event.title === "Workshop",
    });
    const short = timed(at(2026, 8, 11, 9), at(2026, 8, 11, 10));
    const long = timed(at(2026, 8, 11, 9), at(2026, 8, 11, 12));
    expect(allows(c, { gesture: "move", target: short, event: anEvent })).toBe(true);
    expect(allows(c, { gesture: "move", target: long, event: anEvent })).toBe(false);
    expect(
      allows(c, { gesture: "move", target: long, event: { ...anEvent, title: "Workshop" } }),
    ).toBe(true);
  });

  it("is never called for a create — there is no event to hand it", () => {
    const canDrop = vi.fn(() => false);
    const c = createConstraints({ canDrop });
    expect(
      allows(c, {
        gesture: "create",
        target: timed(at(2026, 8, 11, 9), at(2026, 8, 11, 10)),
      }),
    ).toBe(true);
    expect(canDrop).not.toHaveBeenCalled();
  });

  it("is called once, with the COMPLETE target, never a sliver", () => {
    // typed so `mock.calls[0][1]` is the target rather than `never`
    const canDrop = vi.fn((e: CalEvent, t: Slot) => Boolean(e) && Boolean(t));
    const c = createConstraints({ canDrop });
    const target = timed(at(2026, 8, 11, 8), at(2026, 8, 11, 12));
    allows(c, {
      gesture: "resize",
      target,
      origin: timed(at(2026, 8, 11, 9), at(2026, 8, 11, 10)),
      event: anEvent,
    });
    expect(canDrop).toHaveBeenCalledTimes(1);
    expect(canDrop.mock.calls[0][1]).toEqual(target);
  });

  it("reports itself as the reason, and only after the cheap rules pass", () => {
    const c = createConstraints({
      minDate: at(2026, 8, 11, 9),
      canDrop: () => false,
    });
    const early = refusalOf(c, {
      gesture: "move",
      target: timed(at(2026, 8, 11, 7), at(2026, 8, 11, 8)),
      event: anEvent,
    });
    expect(early?.reason).toBe("bounds");
    const late = refusalOf(c, {
      gesture: "move",
      target: timed(at(2026, 8, 11, 10), at(2026, 8, 11, 11)),
      event: anEvent,
    });
    expect(late?.reason).toBe("canDrop");
  });
});

describe("refusalOf", () => {
  it("lets a slot rule refuse one row and leave the others open", () => {
    const c = createConstraints({ isSlotDisabled: (slot) => slot.laneId === "room-b" });
    const slot = (laneId: string) => ({ ...timed(at(2026, 8, 11, 9), at(2026, 8, 11, 10)), laneId });
    expect(refusalOf(c, { gesture: "create", target: slot("room-a") })).toBeNull();
    expect(refusalOf(c, { gesture: "create", target: slot("room-b") })?.reason).toBe("disabled");
    // a bar already at 9-10 in room A gets no exemption for the same hour in room B
    expect(
      refusalOf(c, { gesture: "lane-move", target: slot("room-b"), origin: slot("room-a"), event: anEvent })?.reason,
    ).toBe("disabled");
  });

  it("returns null — not a reason — when nothing is constrained", () => {
    expect(
      refusalOf(NO_CONSTRAINTS, {
        gesture: "move",
        target: timed(at(2026, 8, 11, 9), at(2026, 8, 11, 10)),
        event: anEvent,
      }),
    ).toBeNull();
  });

  it("names the offending piece, not the whole target", () => {
    const c = createConstraints({
      isSlotDisabled: (s) => s.start.getHours() === 12,
    });
    const r = refusalOf(c, {
      gesture: "resize",
      target: timed(at(2026, 8, 11, 9), at(2026, 8, 11, 13)),
      origin: timed(at(2026, 8, 11, 9), at(2026, 8, 11, 12)),
      event: anEvent,
    });
    expect(r?.reason).toBe("disabled");
    expect(r?.slot.start.getHours()).toBe(12);
    expect(r?.gesture).toBe("resize");
  });
});

describe("slotAllowed", () => {
  it("short-circuits before touching a Date when inert", () => {
    const isSlotDisabled = vi.fn(() => true);
    expect(slotAllowed(NO_CONSTRAINTS, timed(at(2026, 8, 11), at(2026, 8, 12)))).toBe(
      true,
    );
    expect(isSlotDisabled).not.toHaveBeenCalled();
  });
  it("is bounds AND the slot rule, and never consults canDrop", () => {
    const c = createConstraints({ canDrop: () => false });
    expect(slotAllowed(c, timed(at(2026, 8, 11, 9), at(2026, 8, 11, 10)))).toBe(true);
  });
});

/* ── column space ──────────────────────────────────────────────────── */

describe("timedSlot / allDaySlot", () => {
  it("maps a column and minutes onto real instants", () => {
    const s = timedSlot(view, 1, 9 * 60, 10 * 60);
    expect(s.allDay).toBe(false);
    expect(s.start).toEqual(at(2026, 8, 11, 9));
    expect(s.end).toEqual(at(2026, 8, 11, 10));
  });

  it("clamps an out-of-range column rather than producing an invalid date", () => {
    expect(timedSlot(view, -3, 0, 60).start).toEqual(at(2026, 8, 10, 0));
    expect(timedSlot(view, 99, 0, 60).start).toEqual(at(2026, 8, 13, 0));
  });

  it("runs minutes through the injected zone conversion", () => {
    const seen: Date[] = [];
    timedSlot(view, 0, 60, 120, (d) => {
      seen.push(d);
      return d.getTime() + 3_600_000; // "+1h zone"
    });
    expect(seen).toHaveLength(2);
    expect(timedSlot(view, 0, 60, 120, (d) => d.getTime() + 3_600_000).start).toEqual(
      at(2026, 8, 10, 2),
    );
  });

  it("builds an all-day slot with an EXCLUSIVE end from an INCLUSIVE span", () => {
    const s = allDaySlot(view, 1, 2);
    expect(s.allDay).toBe(true);
    expect(s.start).toEqual(at(2026, 8, 11));
    expect(s.end).toEqual(at(2026, 8, 13));
    // a single day is one day long, not zero
    expect(allDaySlot(view, 0, 0).end).toEqual(at(2026, 8, 11));
  });

  it("orders and clamps a reversed or out-of-range span", () => {
    expect(allDaySlot(view, 2, 1)).toEqual(allDaySlot(view, 1, 2));
    expect(allDaySlot(view, -1, 99)).toEqual(allDaySlot(view, 0, 3));
  });
});

/* ── painting ──────────────────────────────────────────────────────── */

describe("disabledBands", () => {
  it("is empty when nothing is constrained", () => {
    expect(disabledBands(view, NO_CONSTRAINTS)).toEqual([]);
  });

  it("is empty when the only rule is canDrop — there is nothing to paint", () => {
    // canDrop is about an event, and the grid has no event to ask about
    expect(disabledBands(view, createConstraints({ canDrop: () => false }))).toEqual([]);
  });

  it("merges contiguous refused samples into one band per column", () => {
    const c = createConstraints({
      isSlotDisabled: (s) => s.start.getHours() >= 12 && s.start.getHours() < 14,
    });
    const bands = disabledBands(view, c, { stepMinutes: 30 });
    expect(bands).toHaveLength(view.days.length);
    expect(bands[0]).toEqual({ dayIndex: 0, startMin: 720, endMin: 840 });
    expect(bands[3].dayIndex).toBe(3);
  });

  it("respects the drawn window and closes a band at its bottom edge", () => {
    const c = createConstraints({ isSlotDisabled: (s) => s.start.getHours() >= 18 });
    const bands = disabledBands(view, c, {
      dayStartMin: 7 * 60,
      dayEndMin: 20 * 60,
      stepMinutes: 60,
    });
    expect(bands[0]).toEqual({ dayIndex: 0, startMin: 18 * 60, endMin: 20 * 60 });
  });

  it("paints the out-of-bounds region from minDate/maxDate too", () => {
    const c = createConstraints({ minDate: at(2026, 8, 10, 12) });
    const bands = disabledBands(view, c, { stepMinutes: 60 });
    // the whole of the first column up to noon, and nothing after
    expect(bands[0]).toEqual({ dayIndex: 0, startMin: 0, endMin: 720 });
    expect(bands.filter((b) => b.dayIndex === 0)).toHaveLength(1);
    expect(bands.filter((b) => b.dayIndex > 0)).toHaveLength(0);
  });

  it("produces two bands in a column with a gap between them", () => {
    const c = createConstraints({
      isSlotDisabled: (s) => {
        const h = s.start.getHours();
        return h < 9 || h >= 17;
      },
    });
    const first = disabledBands(view, c, { stepMinutes: 60 }).filter(
      (b) => b.dayIndex === 0,
    );
    expect(first).toEqual([
      { dayIndex: 0, startMin: 0, endMin: 540 },
      { dayIndex: 0, startMin: 1020, endMin: 1440 },
    ]);
  });
});

describe("disabledAllDayColumns", () => {
  it("lists the columns that refuse an all-day event", () => {
    const wk: DayColumns = {
      days: [at(2026, 8, 14), at(2026, 8, 15), at(2026, 8, 16), at(2026, 8, 17)],
    }; // Fri, Sat, Sun, Mon
    const c = createConstraints({
      isSlotDisabled: (s) => s.allDay && [0, 6].includes(s.start.getDay()),
    });
    expect(disabledAllDayColumns(wk, c)).toEqual([1, 2]);
  });
  it("is empty when nothing is constrained", () => {
    expect(disabledAllDayColumns(view, NO_CONSTRAINTS)).toEqual([]);
  });
});
