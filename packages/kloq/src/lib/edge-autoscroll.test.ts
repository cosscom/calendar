import { describe, expect, it } from "vitest";
import { autoScrollDelta, edgeVelocity } from "./edge-autoscroll";

// This pins the arithmetic actually shipped in use-drag-engine.ts's autoScroll(),
// not the linear ramp originally guessed at when this extraction was planned.
// Shipped shape, verbatim (near edge; far edge is the mirror):
//   const topD = y - r.top;
//   if (topD < EDGE_ZONE && topD > -40) {
//     const t = 1 - Math.max(0, topD) / EDGE_ZONE;
//     scroll.scrollTop -= EDGE_MAX_V * t * t;
//   }
// That is: a quadratic (t*t) ease from 0 at the zone's inner edge to `max` at
// the boundary and beyond, up to a hardcoded 40px overshoot past the boundary
// -- beyond which the pointer disengages auto-scroll entirely (velocity 0),
// it does not stay saturated at max.

describe("edgeVelocity", () => {
  it("is zero well inside the container", () => {
    expect(edgeVelocity({ pointer: 300, near: 0, far: 600, zone: 40, max: 12 })).toBe(0);
  });

  it("ramps negative approaching the near edge, quadratically", () => {
    // depth 0.5 into the zone -> t = 0.5 -> -max * 0.25
    expect(edgeVelocity({ pointer: 20, near: 0, far: 600, zone: 40, max: 12 })).toBe(-3);
    // at the boundary itself, t = 1 -> full -max
    expect(edgeVelocity({ pointer: 0, near: 0, far: 600, zone: 40, max: 12 })).toBe(-12);
  });

  it("ramps positive approaching the far edge, quadratically", () => {
    expect(edgeVelocity({ pointer: 580, near: 0, far: 600, zone: 40, max: 12 })).toBe(3);
    expect(edgeVelocity({ pointer: 600, near: 0, far: 600, zone: 40, max: 12 })).toBe(12);
  });

  it("stays at max for any overshoot within the 40px cutoff band", () => {
    expect(edgeVelocity({ pointer: -30, near: 0, far: 600, zone: 40, max: 12 })).toBe(-12);
    expect(edgeVelocity({ pointer: 630, near: 0, far: 600, zone: 40, max: 12 })).toBe(12);
  });

  it("disengages entirely once the pointer clears the 40px cutoff band", () => {
    // Shipped code does NOT saturate indefinitely: past the hardcoded -40
    // overshoot it drops the branch altogether and returns 0.
    expect(edgeVelocity({ pointer: -41, near: 0, far: 600, zone: 40, max: 12 })).toBe(0);
    expect(edgeVelocity({ pointer: -200, near: 0, far: 600, zone: 40, max: 12 })).toBe(0);
    expect(edgeVelocity({ pointer: 641, near: 0, far: 600, zone: 40, max: 12 })).toBe(0);
    expect(edgeVelocity({ pointer: 900, near: 0, far: 600, zone: 40, max: 12 })).toBe(0);
  });
});

describe("autoScrollDelta", () => {
  const rect = { left: 100, right: 700, top: 0, bottom: 600 } as DOMRect;

  it("reads the x edges for a horizontal axis", () => {
    expect(autoScrollDelta(rect, { x: 120, y: 300 }, "x", 40, 12)).toBe(-3);
  });

  it("reads the y edges for a vertical axis", () => {
    expect(autoScrollDelta(rect, { x: 400, y: 20 }, "y", 40, 12)).toBe(-3);
  });

  it("is zero at the centre on both axes", () => {
    expect(autoScrollDelta(rect, { x: 400, y: 300 }, "x", 40, 12)).toBe(0);
    expect(autoScrollDelta(rect, { x: 400, y: 300 }, "y", 40, 12)).toBe(0);
  });
});
