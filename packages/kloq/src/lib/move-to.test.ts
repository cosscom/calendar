import { describe, expect, it } from "vitest";
import { parseMoveTarget } from "./move-to";

/**
 * Local `Date(y, m, d, h, min)` throughout, like the rest of the suite — both
 * sides of every assertion are anchored to the same zone, so nothing here
 * depends on where the machine is.
 */
const local = (y: number, m: number, d: number, h = 0, min = 0) =>
  new Date(y, m - 1, d, h, min, 0, 0);

/** Friday 7 Aug 2026, 10:12. */
const NOW = local(2026, 8, 7, 10, 12);
/** A 90-minute event on Wednesday 5 Aug, 13:00–14:30. */
const EVENT = { start: local(2026, 8, 5, 13, 0), end: local(2026, 8, 5, 14, 30) };

const move = (input: string, event = EVENT, now = NOW) =>
  parseMoveTarget(input, event, now);

describe("nothing understood", () => {
  it.each(["", "   ", "lunch", "with sam", "!!!"])(
    "returns null for %o rather than moving somewhere arbitrary",
    (input) => {
      expect(move(input)).toBeNull();
    },
  );
});

describe("absolute targets inherit what you didn't say", () => {
  it("a date alone keeps the time of day", () => {
    const r = move("next tuesday")!;
    expect(r.start.getHours()).toBe(13);
    expect(r.start.getMinutes()).toBe(0);
    expect(r.changed).toEqual({ date: true, time: false });
  });

  it("a time alone keeps the date", () => {
    const r = move("3pm")!;
    expect(r.start).toEqual(local(2026, 8, 5, 15, 0));
    expect(r.changed).toEqual({ date: false, time: true });
  });

  it("both replaces both", () => {
    const r = move("tomorrow 9am")!;
    expect(r.start).toEqual(local(2026, 8, 8, 9, 0));
    expect(r.changed).toEqual({ date: true, time: true });
  });

  it("preserves duration — a move is not a resize", () => {
    for (const input of ["next tuesday", "3pm", "tomorrow 9am"]) {
      const r = move(input)!;
      expect(r.end.getTime() - r.start.getTime()).toBe(90 * 60_000);
    }
  });

  it("preserves a zero-length event's zero length", () => {
    const instant = { start: local(2026, 8, 5, 9, 0), end: local(2026, 8, 5, 9, 0) };
    const r = move("3pm", instant)!;
    expect(r.end).toEqual(r.start);
  });
});

describe("relative shifts", () => {
  it.each([
    ["+2h", local(2026, 8, 5, 15, 0)],
    ["2 hours later", local(2026, 8, 5, 15, 0)],
    ["-30m", local(2026, 8, 5, 12, 30)],
    ["30 minutes earlier", local(2026, 8, 5, 12, 30)],
    ["a day later", local(2026, 8, 6, 13, 0)],
    ["1 week later", local(2026, 8, 12, 13, 0)],
    ["an hour earlier", local(2026, 8, 5, 12, 0)],
  ])("%s", (input, expected) => {
    const r = move(input)!;
    expect(r.start).toEqual(expected);
    expect(r.relative).toBe(true);
  });

  it("keeps duration across a shift", () => {
    const r = move("+2h")!;
    expect(r.end.getTime() - r.start.getTime()).toBe(90 * 60_000);
  });

  it("treats a sign and a direction word as one intent, not a double negative", () => {
    // "-30m earlier" is a typo, and the safe reading is the one both halves agree on
    expect(move("-30m earlier")!.start).toEqual(local(2026, 8, 5, 12, 30));
  });

  it("classifies a day-or-more shift as a date change", () => {
    expect(move("a day later")!.changed).toEqual({ date: true, time: false });
    expect(move("+2h")!.changed).toEqual({ date: false, time: true });
  });

  it("rejects a zero or negative quantity", () => {
    expect(move("0 hours later")).toBeNull();
  });
});

describe("token spans", () => {
  it("reports only the temporal spans, indexing the input", () => {
    const input = "next tuesday 3pm";
    const r = parseMoveTarget(input, EVENT, NOW)!;
    expect(r.tokens.length).toBeGreaterThan(0);
    for (const t of r.tokens) {
      expect(input.slice(t.start, t.end)).toBe(t.text);
      expect(["date", "time"]).toContain(t.kind);
    }
  });

  it("covers the whole input for a relative shift", () => {
    const r = move("+2h")!;
    expect(r.tokens).toEqual([
      { text: "+2h", start: 0, end: 3, kind: "duration" },
    ]);
  });
});

describe("all-day and edge cases", () => {
  it("moves a multi-day span by its start, keeping the span", () => {
    const span = {
      start: local(2026, 8, 5, 0, 0),
      end: local(2026, 8, 8, 0, 0), // 3 days
    };
    const r = move("next monday", span)!;
    expect(r.end.getTime() - r.start.getTime()).toBe(3 * 24 * 60 * 60_000);
  });

  it("resolves relative days against NOW, not against the event", () => {
    // the event is on Wed 5th; "yesterday" is Thu 6th because today is Fri
    // 7th. Anchoring to the event instead would make "tomorrow" mean
    // something different for every event you selected.
    const r = move("yesterday", EVENT)!;
    expect(r.start).toEqual(local(2026, 8, 6, 13, 0));
  });

  it("moves into the past without complaint — that is a legitimate edit", () => {
    const future = {
      start: local(2026, 8, 20, 13, 0),
      end: local(2026, 8, 20, 14, 0),
    };
    const r = move("yesterday", future)!;
    expect(r.start.getTime()).toBeLessThan(future.start.getTime());
  });
});
