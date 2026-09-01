import { describe, expect, it } from "vitest";
import { projectTimeline } from "./timeline-projection";
import { byResourceId, type Lane } from "./lane";
import { resolveWindow } from "./timeline-window";
import type { CalEvent } from "./event-types";

const LANES: Lane[] = [
  { id: "room-a", label: "Room A" },
  { id: "room-b", label: "Room B" },
];

/** 1 Sept 2026, 08:00 to 18:00, half-hour slots. */
const WINDOW = resolveWindow({
  start: new Date(2026, 8, 1, 8, 0),
  end: new Date(2026, 8, 1, 18, 0),
  slotMinutes: 30,
  pxPerSlot: 40,
});

const ev = (
  id: string,
  start: string,
  end: string,
  resourceId?: string,
): CalEvent => ({ id, title: id, start, end, resourceId }) as unknown as CalEvent;

const project = (events: CalEvent[], window = WINDOW) =>
  projectTimeline(events, LANES, window, byResourceId(), { expand: false });

describe("projectTimeline", () => {
  it("places an event on its lane, in minutes from the window start", () => {
    const { all } = project([
      ev("e1", "2026-09-01T09:00:00", "2026-09-01T10:00:00", "room-b"),
    ]);
    expect(all).toHaveLength(1);
    expect(all[0].laneIndex).toBe(1);
    expect(all[0].startMin).toBe(60);
    expect(all[0].endMin).toBe(120);
  });

  it("keeps endLaneIndex equal to laneIndex — a bar lives on one row", () => {
    const { all } = project([
      ev("e1", "2026-09-01T09:00:00", "2026-09-01T10:00:00", "room-a"),
    ]);
    expect(all[0].endLaneIndex).toBe(all[0].laneIndex);
  });

  it("drops an event whose lane the host did not list", () => {
    expect(
      project([ev("e1", "2026-09-01T09:00:00", "2026-09-01T10:00:00", "room-z")]).all,
    ).toHaveLength(0);
  });

  it("drops an event with no lane at all", () => {
    expect(
      project([ev("e1", "2026-09-01T09:00:00", "2026-09-01T10:00:00")]).all,
    ).toHaveLength(0);
  });

  it("clips an event that starts before the window", () => {
    const { all } = project([
      ev("e1", "2026-09-01T07:00:00", "2026-09-01T09:00:00", "room-a"),
    ]);
    expect(all[0].startMin).toBe(0);
    expect(all[0].endMin).toBe(60);
  });

  it("clips an event that ends after the window", () => {
    const { all } = project([
      ev("e1", "2026-09-01T17:00:00", "2026-09-01T20:00:00", "room-a"),
    ]);
    expect(all[0].startMin).toBe(540);
    expect(all[0].endMin).toBe(600);
  });

  it("drops an event entirely outside the window", () => {
    expect(
      project([ev("e1", "2026-09-01T19:00:00", "2026-09-01T20:00:00", "room-a")]).all,
    ).toHaveLength(0);
  });

  it("does NOT segment across midnight — a crossing booking is one bar", () => {
    const overnight = resolveWindow({
      start: new Date(2026, 8, 1, 0, 0),
      end: new Date(2026, 8, 3, 0, 0),
      slotMinutes: 60,
      pxPerSlot: 20,
    });
    const { all } = project(
      [ev("e1", "2026-09-01T22:00:00", "2026-09-02T06:00:00", "room-a")],
      overnight,
    );
    expect(all).toHaveLength(1);
    expect(all[0].segment).toEqual({ i: 0, n: 1 });
    expect(all[0].endMin - all[0].startMin).toBe(480);
  });
});
