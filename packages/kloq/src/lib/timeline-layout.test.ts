import { describe, expect, it } from "vitest";
import { layoutLane, maxSubRows, overflowCount } from "./timeline-layout";

const ev = (id: string, startMin: number, endMin: number) => ({ id, startMin, endMin });

describe("layoutLane", () => {
  it("puts non-overlapping bars on one sub-row", () => {
    const out = layoutLane([ev("a", 0, 60), ev("b", 60, 120)], 3);
    expect(out.get("a")!.row).toBe(0);
    expect(out.get("b")!.row).toBe(0);
    expect(out.get("a")!.rows).toBe(1);
  });

  it("stacks overlapping bars onto separate sub-rows", () => {
    const out = layoutLane([ev("a", 0, 90), ev("b", 60, 120)], 3);
    expect(out.get("a")!.row).toBe(0);
    expect(out.get("b")!.row).toBe(1);
    expect(out.get("b")!.rows).toBe(2);
  });

  it("hides bars past the declared cap rather than growing the row", () => {
    const out = layoutLane(
      [ev("a", 0, 90), ev("b", 10, 90), ev("c", 20, 90), ev("d", 30, 90)],
      2,
    );
    expect(out.get("a")!.hidden).toBe(false);
    expect(out.get("b")!.hidden).toBe(false);
    expect(out.get("c")!.hidden).toBe(true);
    expect(out.get("d")!.hidden).toBe(true);
  });

  it("counts what it hid, for the overflow affordance", () => {
    const out = layoutLane(
      [ev("a", 0, 90), ev("b", 10, 90), ev("c", 20, 90)],
      2,
    );
    expect(overflowCount(out)).toBe(1);
  });

  it("never reports more rows than the cap", () => {
    const out = layoutLane([ev("a", 0, 90), ev("b", 10, 90), ev("c", 20, 90)], 2);
    for (const l of out.values()) expect(l.rows).toBeLessThanOrEqual(2);
  });
});

describe("maxSubRows", () => {
  it("divides the declared height by the bar height", () => {
    expect(maxSubRows({ id: "a", label: "A", height: 72 }, 48, 24)).toBe(3);
  });

  it("falls back to the settings default when a lane declares none", () => {
    expect(maxSubRows({ id: "a", label: "A" }, 48, 24)).toBe(2);
  });

  it("always allows at least one sub-row", () => {
    expect(maxSubRows({ id: "a", label: "A", height: 4 }, 48, 24)).toBe(1);
  });
});
