import { describe, expect, it } from "vitest";
import { groupAgenda } from "./agenda";
import { resolveView, type CalEvent, type PlacedEvent } from "./calendar-types";

function placed(
  id: string,
  dayIndex: number,
  opts: {
    endDayIndex?: number;
    allDay?: boolean;
    startMin?: number;
    title?: string;
  } = {},
): PlacedEvent {
  const source = {
    id,
    title: opts.title ?? id,
    color: "blue",
    start: "2026-02-11T09:00:00Z",
    end: "2026-02-11T10:00:00Z",
  } as CalEvent;
  return {
    id,
    title: opts.title ?? id,
    color: "blue",
    allDay: opts.allDay ?? false,
    dayIndex,
    endDayIndex: opts.endDayIndex ?? dayIndex,
    startMin: opts.startMin ?? 540,
    endMin: (opts.startMin ?? 540) + 60,
    segment: { i: 0, n: 1 },
    source,
  };
}

const view = (anchor = new Date(2026, 1, 11)) =>
  resolveView("agenda", 1, anchor);

describe("groupAgenda", () => {
  it("groups events under the day they fall on", () => {
    const out = groupAgenda([placed("a", 0), placed("b", 2)], view());
    expect(out.days.map((d) => d.dayIndex)).toEqual([0, 2]);
    expect(out.days[0].entries.map((e) => e.event.id)).toEqual(["a"]);
    expect(out.days[1].entries.map((e) => e.event.id)).toEqual(["b"]);
  });

  it("drops empty days and says how many it dropped", () => {
    const v = view();
    const out = groupAgenda([placed("a", 0), placed("b", 5)], v);
    expect(out.days).toHaveLength(2);
    expect(out.emptyDays).toBe(v.dayCount - 2);
  });

  it("orders a day all-day first, then chronologically", () => {
    const out = groupAgenda(
      [
        placed("late", 0, { startMin: 900 }),
        placed("banner", 0, { allDay: true }),
        placed("early", 0, { startMin: 540 }),
      ],
      view(),
    );
    expect(out.days[0].entries.map((e) => e.event.id)).toEqual([
      "banner",
      "early",
      "late",
    ]);
  });

  it("repeats a multi-day event on every day it covers, flagged", () => {
    const out = groupAgenda(
      [placed("trip", 1, { endDayIndex: 3, allDay: true })],
      view(),
    );
    expect(out.days.map((d) => d.dayIndex)).toEqual([1, 2, 3]);
    expect(out.days.map((d) => d.entries[0].continuesBefore)).toEqual([
      false,
      true,
      true,
    ]);
    expect(out.days.map((d) => d.entries[0].continuesAfter)).toEqual([
      true,
      true,
      false,
    ]);
  });

  it("clips a span that runs off either end of the range", () => {
    const v = view();
    const out = groupAgenda(
      [
        placed("before", -2, { endDayIndex: 1, allDay: true }),
        placed("after", v.dayCount - 1, {
          endDayIndex: v.dayCount + 9,
          allDay: true,
        }),
      ],
      v,
    );
    expect(out.days[0].dayIndex).toBe(0);
    expect(out.days[0].entries[0].continuesBefore).toBe(true);
    const last = out.days[out.days.length - 1];
    expect(last.dayIndex).toBe(v.dayCount - 1);
    expect(last.entries[0].continuesAfter).toBe(true);
  });

  it("ignores an event with no overlap at all", () => {
    const out = groupAgenda(
      [placed("gone", -5, { endDayIndex: -3, allDay: true })],
      view(),
    );
    expect(out.days).toEqual([]);
  });

  it("labels each day from the view's own dates, never a canonical weekday", () => {
    const v = view(new Date(2026, 1, 11)); // a Wednesday
    const out = groupAgenda([placed("a", 0)], v);
    expect(out.days[0].nameLong).toBe(v.namesLong[0]);
    expect(out.days[0].date.getTime()).toBe(v.days[0].getTime());
  });

  it("marks the today row", () => {
    const v = { ...view(), todayIndex: 2 };
    const out = groupAgenda([placed("a", 2), placed("b", 3)], v);
    expect(out.days.map((d) => d.isToday)).toEqual([true, false]);
  });

  it("reports the searched range even when everything is empty", () => {
    const v = view();
    const out = groupAgenda([], v);
    expect(out.days).toEqual([]);
    expect(out.emptyDays).toBe(v.dayCount);
    expect(out.firstDay?.getTime()).toBe(v.days[0].getTime());
    expect(out.lastDay?.getTime()).toBe(v.days[v.dayCount - 1].getTime());
  });

  it("survives a view with no days", () => {
    const out = groupAgenda([placed("a", 0)], {
      days: [],
      dayCount: 0,
      namesLong: [],
      todayIndex: -1,
    });
    expect(out).toEqual({ days: [], emptyDays: 0 });
  });

  it("does not mutate the events array it was given", () => {
    const events = [placed("b", 0, { startMin: 900 }), placed("a", 0)];
    groupAgenda(events, view());
    expect(events.map((e) => e.id)).toEqual(["b", "a"]);
  });
});
