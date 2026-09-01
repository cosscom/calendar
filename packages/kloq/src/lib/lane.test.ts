import { describe, expect, it } from "vitest";
import { bucketByLane, byResourceId, laneIndexOf, type Lane } from "./lane";
import type { CalEvent } from "./event-types";

/** Three rooms, in display order. */
const LANES: Lane[] = [
  { id: "room-a", label: "Room A" },
  { id: "room-b", label: "Room B" },
  { id: "room-c", label: "Room C" },
];

/** Terse event factory — only the fields the adapter reads. */
const ev = (id: string, extra: Record<string, unknown> = {}): CalEvent =>
  ({
    id,
    title: id,
    start: "2026-09-01T09:00:00",
    end: "2026-09-01T10:00:00",
    allDay: false,
    ...extra,
  }) as CalEvent;

describe("byResourceId", () => {
  it("reads the default resourceId field", () => {
    expect(byResourceId().laneOf(ev("e1", { resourceId: "room-b" }))).toBe("room-b");
  });

  it("reads a custom field", () => {
    const adapter = byResourceId("staffId");
    expect(adapter.laneOf(ev("e1", { staffId: "sam" }))).toBe("sam");
  });

  it("returns an empty list when the field is missing, which hides the event", () => {
    expect(byResourceId().laneOf(ev("e1"))).toEqual([]);
  });

  it("treats an empty-string field the same as a missing one", () => {
    expect(byResourceId().laneOf(ev("e1", { resourceId: "" }))).toEqual([]);
  });

  it("produces the patch a cross-row drop needs", () => {
    expect(byResourceId().assign(ev("e1"), "room-c")).toEqual({ resourceId: "room-c" });
    expect(byResourceId("staffId").assign(ev("e1"), "sam")).toEqual({ staffId: "sam" });
  });
});

describe("laneIndexOf", () => {
  const adapter = byResourceId();

  it("resolves an id to its display position", () => {
    expect(laneIndexOf(adapter, LANES, ev("e1", { resourceId: "room-c" }))).toBe(2);
  });

  it("returns -1 for a lane the host did not list", () => {
    expect(laneIndexOf(adapter, LANES, ev("e1", { resourceId: "room-z" }))).toBe(-1);
  });

  it("returns -1 when the event has no lane", () => {
    expect(laneIndexOf(adapter, LANES, ev("e1"))).toBe(-1);
  });

  it("collapses an array result to its first known lane", () => {
    const multi = {
      laneOf: () => ["room-z", "room-b"],
      assign: () => ({}),
    };
    expect(laneIndexOf(multi, LANES, ev("e1"))).toBe(1);
  });
});

describe("bucketByLane", () => {
  it("keeps one bucket per lane, preserving order", () => {
    const rows = bucketByLane(
      [
        { id: "a", laneIndex: 0 },
        { id: "b", laneIndex: 2 },
        { id: "c", laneIndex: 0 },
      ],
      3,
    );
    expect(rows.map((r) => r.map((e) => e.id))).toEqual([["a", "c"], [], ["b"]]);
  });

  it("drops out-of-range lanes rather than clamping them", () => {
    const rows = bucketByLane([{ id: "a", laneIndex: 7 }], 3);
    expect(rows).toEqual([[], [], []]);
  });
});
