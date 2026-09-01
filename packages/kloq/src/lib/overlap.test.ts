import { describe, expect, it } from "vitest";
import {
  bucketByDay,
  layoutDay,
  type OverlapInput,
  type OverlapLayout,
} from "./overlap";

/** Terse event factory — only the three fields the layout reads. */
const ev = (id: string, startMin: number, endMin: number): OverlapInput => ({
  id,
  startMin,
  endMin,
});

/** Plain object view of the result, so assertions read as a table. */
const layout = (events: OverlapInput[]): Record<string, OverlapLayout> =>
  Object.fromEntries(layoutDay(events));

/** Just the column index per id — for tests that only care about placement. */
const cols = (events: OverlapInput[]): Record<string, number> =>
  Object.fromEntries([...layoutDay(events)].map(([id, l]) => [id, l.col]));

/** Every event's reported cluster width, as a set. */
const widths = (events: OverlapInput[]): number[] => [
  ...new Set([...layoutDay(events).values()].map((l) => l.cols)),
];

/** Two half-open intervals genuinely overlap iff they share a positive slice. */
const overlaps = (a: OverlapInput, b: OverlapInput) =>
  a.startMin < b.endMin && b.startMin < a.endMin;

describe("layoutDay — trivial inputs", () => {
  it("returns an empty map for no events", () => {
    expect(layoutDay([]).size).toBe(0);
  });

  it("gives a lone event the whole width", () => {
    expect(layout([ev("a", 60, 120)])).toEqual({ a: { col: 0, cols: 1 } });
  });

  it("does not mutate or reorder the input array", () => {
    const input = [ev("a", 120, 180), ev("b", 0, 60)];
    const snapshot = structuredClone(input);
    layoutDay(input);
    expect(input).toEqual(snapshot);
  });
});

describe("layoutDay — non-overlapping events", () => {
  it("gives every disjoint event a full-width column of its own", () => {
    expect(
      layout([ev("a", 0, 60), ev("b", 90, 150), ev("c", 200, 260)]),
    ).toEqual({
      a: { col: 0, cols: 1 },
      b: { col: 0, cols: 1 },
      c: { col: 0, cols: 1 },
    });
  });

  it("treats events that merely touch (end === start) as NOT overlapping", () => {
    // Intervals are half-open: a 09:00–10:00 and a 10:00–11:00 meeting each
    // get the full column width, they are not stacked side by side.
    expect(layout([ev("a", 540, 600), ev("b", 600, 660)])).toEqual({
      a: { col: 0, cols: 1 },
      b: { col: 0, cols: 1 },
    });
  });

  it("splits the cluster the moment an event starts exactly at the running end", () => {
    // a and b overlap; c starts exactly when the cluster's max end falls, so
    // it opens a fresh cluster rather than joining at full width.
    expect(layout([ev("a", 0, 60), ev("b", 30, 90), ev("c", 90, 120)])).toEqual({
      a: { col: 0, cols: 2 },
      b: { col: 1, cols: 2 },
      c: { col: 0, cols: 1 },
    });
  });

  it("stacks side by side for a one-minute overlap", () => {
    expect(widths([ev("a", 0, 60), ev("b", 59, 120)])).toEqual([2]);
  });
});

describe("layoutDay — overlapping events", () => {
  it("splits two overlapping events into two columns", () => {
    expect(layout([ev("a", 0, 60), ev("b", 30, 90)])).toEqual({
      a: { col: 0, cols: 2 },
      b: { col: 1, cols: 2 },
    });
  });

  it("splits a three-way overlap into three columns", () => {
    expect(layout([ev("a", 0, 90), ev("b", 30, 90), ev("c", 60, 90)])).toEqual({
      a: { col: 0, cols: 3 },
      b: { col: 1, cols: 3 },
      c: { col: 2, cols: 3 },
    });
  });

  it("side-by-side events in one cluster never share a column", () => {
    const events = [
      ev("a", 0, 120),
      ev("b", 30, 60),
      ev("c", 45, 200),
      ev("d", 150, 260),
      ev("e", 190, 300),
    ];
    const placed = layoutDay(events);
    for (const a of events) {
      for (const b of events) {
        if (a.id >= b.id) continue;
        if (overlaps(a, b)) {
          expect(placed.get(a.id)!.col).not.toBe(placed.get(b.id)!.col);
        }
      }
    }
  });
});

describe("layoutDay — transitive clustering (A–B–C chains)", () => {
  it("keeps A, B and C in one cluster when A overlaps B and B overlaps C", () => {
    // A and C are disjoint (60 <= 70) — a naive pairwise grouping would put
    // them in separate clusters at different widths. Connected components of
    // the interval graph keep all three at the same width…
    const result = layout([ev("a", 0, 60), ev("b", 30, 90), ev("c", 70, 120)]);
    expect(widths([ev("a", 0, 60), ev("b", 30, 90), ev("c", 70, 120)])).toEqual([
      2,
    ]);
    // …and C, being disjoint from A, reuses A's freed column.
    expect(result).toEqual({
      a: { col: 0, cols: 2 },
      b: { col: 1, cols: 2 },
      c: { col: 0, cols: 2 },
    });
  });

  it("chains an arbitrarily long daisy chain into a single cluster", () => {
    // 6 events, each overlapping only its neighbour: one cluster, 2 columns,
    // alternating. First and last share a column despite being hours apart.
    const chain = Array.from({ length: 6 }, (_, i) =>
      ev(`e${i}`, i * 50, i * 50 + 60),
    );
    expect(cols(chain)).toEqual({
      e0: 0,
      e1: 1,
      e2: 0,
      e3: 1,
      e4: 0,
      e5: 1,
    });
    expect(widths(chain)).toEqual([2]);
  });

  it("reports the CLUSTER-wide column count, not the local overlap count", () => {
    // DOCUMENTED APPROXIMATION: `cols` is the whole cluster's column count,
    // so `a` and `b` render at 1/3 width even though nothing else is on
    // screen while they run (the third column is only needed after minute 110).
    const events = [
      ev("a", 0, 60),
      ev("b", 30, 90),
      ev("c", 85, 200),
      ev("d", 100, 300),
      ev("e", 110, 400),
    ];
    expect(layout(events)).toEqual({
      a: { col: 0, cols: 3 },
      b: { col: 1, cols: 3 },
      c: { col: 0, cols: 3 },
      d: { col: 1, cols: 3 },
      e: { col: 2, cols: 3 },
    });
  });

  it("keeps unrelated clusters independent", () => {
    expect(
      layout([
        ev("a", 0, 60),
        ev("b", 30, 90),
        ev("solo", 200, 260),
        ev("c", 300, 400),
        ev("d", 310, 320),
        ev("e", 315, 330),
      ]),
    ).toEqual({
      a: { col: 0, cols: 2 },
      b: { col: 1, cols: 2 },
      solo: { col: 0, cols: 1 },
      c: { col: 0, cols: 3 },
      d: { col: 1, cols: 3 },
      e: { col: 2, cols: 3 },
    });
  });
});

describe("layoutDay — identical and nested ranges", () => {
  it("splits identical time ranges into one column each", () => {
    expect(layout([ev("a", 540, 600), ev("b", 540, 600)])).toEqual({
      a: { col: 0, cols: 2 },
      b: { col: 1, cols: 2 },
    });
  });

  it("splits three identical ranges into three columns", () => {
    expect(widths([ev("a", 0, 60), ev("b", 0, 60), ev("c", 0, 60)])).toEqual([
      3,
    ]);
  });

  it("places a fully contained event beside its container, not inside it", () => {
    expect(layout([ev("outer", 0, 180), ev("inner", 60, 90)])).toEqual({
      outer: { col: 0, cols: 2 },
      inner: { col: 1, cols: 2 },
    });
  });

  it("puts the longer event first when two events share a start", () => {
    // Secondary sort is endMin DESC, so the container always takes col 0.
    expect(layout([ev("short", 0, 30), ev("long", 0, 120)])).toEqual({
      long: { col: 0, cols: 2 },
      short: { col: 1, cols: 2 },
    });
  });

  it("lets a later event reuse the column freed by a contained event", () => {
    expect(
      layout([ev("outer", 0, 300), ev("inner", 10, 40), ev("after", 50, 80)]),
    ).toEqual({
      outer: { col: 0, cols: 2 },
      inner: { col: 1, cols: 2 },
      after: { col: 1, cols: 2 },
    });
  });
});

describe("layoutDay — degenerate durations", () => {
  it("lays out a zero-duration event alone at full width", () => {
    expect(layout([ev("z", 600, 600)])).toEqual({ z: { col: 0, cols: 1 } });
  });

  it("gives a zero-duration event a full column inside a cluster", () => {
    // SURPRISE (documented, not fixed): a zero-length event occupies a whole
    // column, halving the width of the real event it sits inside.
    expect(layout([ev("a", 0, 60), ev("z", 30, 30)])).toEqual({
      a: { col: 0, cols: 2 },
      z: { col: 1, cols: 2 },
    });
  });

  it("does NOT cluster a zero-duration event sitting on another event's end", () => {
    // `z.startMin >= clusterEnd` breaks the cluster, so z renders full width
    // on top of nothing — consistent with half-open intervals.
    expect(layout([ev("a", 0, 60), ev("z", 60, 60)])).toEqual({
      a: { col: 0, cols: 1 },
      z: { col: 0, cols: 1 },
    });
  });

  it("does NOT cluster two zero-duration events at the same instant", () => {
    // SURPRISE (documented, not fixed): both are full width at col 0, so they
    // render exactly on top of each other instead of side by side. The cluster
    // break test is `start >= clusterEnd`, and 600 >= 600.
    expect(layout([ev("z1", 600, 600), ev("z2", 600, 600)])).toEqual({
      z1: { col: 0, cols: 1 },
      z2: { col: 0, cols: 1 },
    });
  });

  it("lays out a negative-duration event alone at full width", () => {
    expect(layout([ev("n", 120, 60)])).toEqual({ n: { col: 0, cols: 1 } });
  });

  it("never lets a negative-duration event extend a cluster", () => {
    // SURPRISE (documented, not fixed): `n` ends before it starts, so it can
    // never hold a cluster open — `b` starts a fresh cluster even though it
    // starts inside n's nominal span.
    expect(layout([ev("n", 50, 10), ev("b", 60, 120)])).toEqual({
      n: { col: 0, cols: 1 },
      b: { col: 0, cols: 1 },
    });
  });

  it("still gives a negative-duration event its own column inside a cluster", () => {
    expect(layout([ev("a", 0, 180), ev("n", 120, 60)])).toEqual({
      a: { col: 0, cols: 2 },
      n: { col: 1, cols: 2 },
    });
  });

  it("handles negative start times (before midnight) like any other interval", () => {
    expect(layout([ev("a", -30, 30), ev("b", 0, 60)])).toEqual({
      a: { col: 0, cols: 2 },
      b: { col: 1, cols: 2 },
    });
  });
});

describe("layoutDay — ordering", () => {
  it("is independent of input order when no two events are exactly tied", () => {
    const events = [
      ev("a", 0, 60),
      ev("b", 30, 90),
      ev("c", 70, 120),
      ev("d", 300, 360),
      ev("e", 310, 400),
      ev("f", 315, 320),
    ];
    const expected = layout(events);
    // every rotation and the full reversal agree with the canonical order
    for (let i = 0; i < events.length; i++) {
      const rotated = [...events.slice(i), ...events.slice(0, i)];
      expect(layout(rotated)).toEqual(expected);
      expect(layout([...rotated].reverse())).toEqual(expected);
    }
  });

  it("DOES depend on input order for exactly tied ranges", () => {
    // DOCUMENTED: Array#sort is stable, so events with an identical
    // (startMin, endMin) keep their input order and take columns in that
    // order. Swapping them in the input swaps their columns — the caller's
    // array order is load-bearing for ties.
    expect(cols([ev("a", 0, 60), ev("b", 0, 60)])).toEqual({ a: 0, b: 1 });
    expect(cols([ev("b", 0, 60), ev("a", 0, 60)])).toEqual({ a: 1, b: 0 });
  });

  it("keeps the column count stable regardless of order, even with ties", () => {
    const events = [ev("a", 0, 60), ev("b", 0, 60), ev("c", 20, 80)];
    expect(widths(events)).toEqual([3]);
    expect(widths([...events].reverse())).toEqual([3]);
  });
});

describe("layoutDay — duplicate ids", () => {
  it("collapses duplicate ids onto the LAST assigned column", () => {
    // DOCUMENTED BUG: the layout is keyed by id, so two events sharing an id
    // both resolve to whichever column was assigned last — they stack on top
    // of each other while still inflating `cols`. Callers are responsible for
    // unique ids (the store guarantees them today).
    expect(layout([ev("dupe", 0, 60), ev("dupe", 30, 90)])).toEqual({
      dupe: { col: 1, cols: 2 },
    });
  });
});

describe("layoutDay — realistic day", () => {
  it("lays out a plausible working day", () => {
    const day = [
      ev("standup", 540, 555), // 09:00–09:15
      ev("focus", 555, 675), // 09:15–11:15
      ev("1:1", 600, 630), // 10:00–10:30 (inside focus)
      ev("lunch", 720, 780), // 12:00–13:00
      ev("review", 840, 900), // 14:00–15:00
      ev("retro", 870, 930), // 14:30–15:30
      ev("demo", 890, 960), // 14:50–16:00
    ];
    expect(layout(day)).toEqual({
      standup: { col: 0, cols: 1 },
      focus: { col: 0, cols: 2 },
      "1:1": { col: 1, cols: 2 },
      lunch: { col: 0, cols: 1 },
      review: { col: 0, cols: 3 },
      retro: { col: 1, cols: 3 },
      demo: { col: 2, cols: 3 },
    });
  });
});

describe("bucketByDay", () => {
  const at = (id: string, laneIndex: number) => ({ id, laneIndex });

  it("splits into one array per column, preserving input order", () => {
    const out = bucketByDay(
      [at("a", 1), at("b", 0), at("c", 1), at("d", 2)],
      3,
    );
    expect(out.map((b) => b.map((e) => e.id))).toEqual([
      ["b"],
      ["a", "c"],
      ["d"],
    ]);
  });

  it("returns an empty array per column when nothing lands there", () => {
    expect(bucketByDay([], 4)).toEqual([[], [], [], []]);
  });

  it("drops out-of-range columns rather than clamping them onto column 0", () => {
    // clamping would pile every off-screen event onto the first day, which is
    // exactly the bug the old per-column `filter` could not have
    const out = bucketByDay([at("before", -1), at("in", 0), at("after", 9)], 2);
    expect(out.map((b) => b.map((e) => e.id))).toEqual([["in"], []]);
  });

  it("is agnostic about dayCount 0", () => {
    expect(bucketByDay([at("a", 0)], 0)).toEqual([]);
  });

  it("agrees with the per-column filter it replaced", () => {
    const events = Array.from({ length: 200 }, (_, i) => at(`e${i}`, i % 7));
    const bucketed = bucketByDay(events, 7);
    for (let d = 0; d < 7; d++)
      expect(bucketed[d]).toEqual(events.filter((e) => e.laneIndex === d));
  });
});

/* ────────────────────────────────────────────────────────────────────
   Cross-midnight segments.

   `layoutDay` needs no special case for them, and that is the claim
   worth pinning: a segment arrives already clipped to its own day, so
   the overlap layout sees an ordinary interval and lays it out against
   the other events on THAT day — not against the event's real span.
   ──────────────────────────────────────────────────────────────────── */

describe("layoutDay — split events", () => {
  it("treats a segment as its CLIPPED interval, not the whole event", () => {
    // 23:00→01:30 split into `n@0` (1380–1440 on day 2) and `n@1`
    // (0–90 on day 3). On day 3 the segment overlaps a 00:30 event and
    // must share a column with it; it must NOT overlap a 09:00 one.
    const day3 = layoutDay([
      { id: "n@1", startMin: 0, endMin: 90 },
      { id: "early", startMin: 30, endMin: 120 },
      { id: "morning", startMin: 540, endMin: 600 },
    ]);
    expect(day3.get("n@1")).toEqual({ col: 0, cols: 2 });
    expect(day3.get("early")).toEqual({ col: 1, cols: 2 });
    // a separate cluster — the split segment doesn't drag it wide
    expect(day3.get("morning")).toEqual({ col: 0, cols: 1 });
  });

  it("lays the evening half out against the EVENING, in its own column", () => {
    const day2 = layoutDay([
      { id: "n@0", startMin: 1380, endMin: 1440 },
      { id: "dinner", startMin: 1140, endMin: 1260 },
    ]);
    // 19:00–21:00 and 23:00–24:00 don't overlap: two clusters, full width
    expect(day2.get("n@0")).toEqual({ col: 0, cols: 1 });
    expect(day2.get("dinner")).toEqual({ col: 0, cols: 1 });
  });

  it("keeps the two segments apart — distinct ids, distinct layouts", () => {
    const a = layoutDay([{ id: "n@0", startMin: 1380, endMin: 1440 }]);
    const b = layoutDay([{ id: "n@1", startMin: 0, endMin: 90 }]);
    expect(a.has("n@1")).toBe(false);
    expect(b.has("n@0")).toBe(false);
  });
});
