import { describe, expect, it } from "vitest";
import type { PlacedEvent } from "../lib/calendar-types";
import { samePlacement } from "./event-block";

const placed = (extra: Record<string, unknown> = {}) =>
  ({
    id: "a",
    title: "Sync",
    startMin: 540,
    endMin: 600,
    dayIndex: 1,
    segment: { index: 0, n: 1 },
    attendees: [{ email: "ada@example.com", name: "Ada" }],
    source: { id: "a", attendees: [{ email: "ada@example.com", name: "Ada" }] },
    ...extra,
  }) as unknown as PlacedEvent;

describe("samePlacement", () => {
  it("is true for a new object with equal attendees, a new array of new objects each time", () => {
    expect(samePlacement(placed(), placed())).toBe(true);
  });

  it("sees a changed, added or removed attendee", () => {
    const ada = { email: "ada@example.com", name: "Ada" };
    const bob = { email: "bob@example.com" };
    expect(samePlacement(placed(), placed({ attendees: [{ ...ada, name: "Ada L" }] }))).toBe(false);
    expect(samePlacement(placed(), placed({ attendees: [ada, bob] }))).toBe(false);
    expect(samePlacement(placed(), placed({ attendees: [] }))).toBe(false);
  });

  it("sees a change to the attendees on the source event", () => {
    const source = { id: "a", attendees: [{ email: "bob@example.com" }] };
    expect(samePlacement(placed(), placed({ source }))).toBe(false);
  });

  it("sees a change in any other field, nested or not", () => {
    expect(samePlacement(placed(), placed({ title: "Renamed" }))).toBe(false);
    expect(samePlacement(placed(), placed({ segment: { index: 1, n: 2 } }))).toBe(false);
  });

  it("doesn't take a list for an object with the same keys", () => {
    expect(samePlacement(placed({ attendees: ["x"] }), placed({ attendees: { 0: "x" } }))).toBe(false);
  });
});
