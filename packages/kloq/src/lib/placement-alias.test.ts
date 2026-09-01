import { describe, expect, it } from "vitest";
import { projectEvents } from "./projection";
import type { CalEvent } from "./event-types";

const days = [new Date(2026, 8, 1), new Date(2026, 8, 2), new Date(2026, 8, 3)];

const events: CalEvent[] = [
  {
    id: "timed",
    title: "Timed",
    start: "2026-09-02T09:00:00",
    end: "2026-09-02T10:00:00",
  } as CalEvent,
  {
    id: "span",
    title: "Span",
    start: "2026-09-01",
    end: "2026-09-03",
    allDay: true,
  } as CalEvent,
];

describe("placement lane naming", () => {
  const { timed, allDay } = projectEvents(events, { days, dayCount: 3 });

  it("exposes the canonical lane names", () => {
    expect(timed[0].laneIndex).toBe(1);
    expect(timed[0].endLaneIndex).toBe(1);
    expect(allDay[0].laneIndex).toBe(0);
    expect(allDay[0].endLaneIndex).toBe(1);
  });

  it("keeps the deprecated day aliases populated with identical values", () => {
    for (const p of [...timed, ...allDay]) {
      expect(p.dayIndex).toBe(p.laneIndex);
      expect(p.endDayIndex).toBe(p.endLaneIndex);
    }
  });
});
