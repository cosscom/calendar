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

  it("the cutoff is a hardcoded 40px, not zone-relative -- proven with the real production constants", () => {
    // EDGE_ZONE = 56, EDGE_MAX_V = 14 in src/lib/drag-engine/constants.ts.
    // zone (56) is deliberately NOT 40 here, so a guard reading `> -zone`
    // instead of `> -OVERSHOOT_CUTOFF_PX` would diverge from these numbers.
    // Exactly -40 disengages (strict `>`); one px inside it (-39) is still
    // full-speed plateau.
    expect(edgeVelocity({ pointer: -40, near: 0, far: 1000, zone: 56, max: 14 })).toBe(0);
    expect(edgeVelocity({ pointer: -39, near: 0, far: 1000, zone: 56, max: 14 })).toBe(-14);
  });

  it("is exactly zero at the zone's inner edge and the disengage edge (boundary exactness)", () => {
    // nearD === zone: t = 1 - zone/zone = 0 -> velocity 0, not a hair negative.
    expect(edgeVelocity({ pointer: 40, near: 0, far: 600, zone: 40, max: 12 })).toBe(0);
    // nearD === -40 (the cutoff boundary itself) is already covered above,
    // repeated here with the same zone/max as the rest of the suite.
    expect(edgeVelocity({ pointer: -40, near: 0, far: 600, zone: 40, max: 12 })).toBe(0);
  });

  it("else-if precedence: in a container shorter than 2x zone, the near edge wins even though far also qualifies", () => {
    // near=0, far=60, zone=40: at pointer=30, both nearD=30 and farD=30
    // qualify for their respective branches. Shipped code checks near first
    // (`if` then `else if`), so the result must be negative (near/top), not
    // positive (far/bottom).
    expect(edgeVelocity({ pointer: 30, near: 0, far: 60, zone: 40, max: 12 })).toBe(-0.75);
  });
});

describe("autoScrollDelta", () => {
  const rect = { left: 100, right: 700, top: 0, bottom: 600 } as DOMRect;

  it("reads the x edges for a horizontal axis, near edge", () => {
    expect(autoScrollDelta(rect, { x: 120, y: 300 }, "x", 40, 12)).toBe(-3);
  });

  it("reads the x edges for a horizontal axis, far edge (rect.right, not rect.bottom)", () => {
    // rect.right = 700; if the far edge were mis-mapped to rect.bottom (600),
    // farD would be 600 - 680 = -80, which falls outside the trigger zone
    // entirely and would wrongly return 0 instead of a positive ramp value.
    expect(autoScrollDelta(rect, { x: 680, y: 300 }, "x", 40, 12)).toBe(3);
  });

  it("reads the y edges for a vertical axis", () => {
    expect(autoScrollDelta(rect, { x: 400, y: 20 }, "y", 40, 12)).toBe(-3);
  });

  it("is zero at the centre on both axes", () => {
    expect(autoScrollDelta(rect, { x: 400, y: 300 }, "x", 40, 12)).toBe(0);
    expect(autoScrollDelta(rect, { x: 400, y: 300 }, "y", 40, 12)).toBe(0);
  });
});
