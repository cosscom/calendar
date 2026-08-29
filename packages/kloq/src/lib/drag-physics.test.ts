import { describe, expect, it } from "vitest";
import {
  createJiggle,
  jiggleTargets,
  jiggleTransform,
  kickJiggle,
  LIFT_SCALE,
  liftOf,
  stepJiggle,
} from "./drag-physics";

const DT = 1 / 60;
const run = (vx: number, vy: number, frames: number, s = createJiggle()) => {
  for (let i = 0; i < frames; i++) stepJiggle(s, { vx, vy, dt: DT });
  return s;
};

describe("jiggleTargets", () => {
  it("rests at the lift when the pointer is still", () => {
    expect(jiggleTargets({ vx: 0, vy: 0 })).toEqual({
      scale: LIFT_SCALE,
      rotate: 0,
    });
  });

  it("tilts with horizontal direction and swells with speed", () => {
    const right = jiggleTargets({ vx: 700, vy: 0 });
    const left = jiggleTargets({ vx: -700, vy: 0 });
    expect(right.rotate).toBeGreaterThan(0);
    expect(left.rotate).toBeCloseTo(-right.rotate);
    expect(right.scale).toBeGreaterThan(LIFT_SCALE);
  });

  it("vertical motion swells but never tilts", () => {
    const down = jiggleTargets({ vx: 0, vy: 2000 });
    expect(down.rotate).toBe(0);
    expect(down.scale).toBeGreaterThan(LIFT_SCALE);
  });

  it("clamps a fling", () => {
    const fling = jiggleTargets({ vx: 50_000, vy: 50_000 });
    expect(fling.rotate).toBeLessThanOrEqual(8);
    expect(fling.scale).toBeLessThanOrEqual(LIFT_SCALE + 0.03 + 1e-9);
  });

  it("tilt: false lifts without rotating", () => {
    const t = jiggleTargets({ vx: 1400, vy: 0, tilt: false });
    expect(t.rotate).toBe(0);
    expect(t.scale).toBeGreaterThan(LIFT_SCALE);
  });
});

describe("kickJiggle / liftOf", () => {
  it("a kick bumps the scale briefly and settles back", () => {
    const s = run(0, 0, 120);
    const rest = s.scale;
    kickJiggle(s);
    let peak = rest;
    for (let i = 0; i < 30; i++) {
      stepJiggle(s, { vx: 0, vy: 0, dt: DT });
      peak = Math.max(peak, s.scale);
    }
    expect(peak).toBeGreaterThan(rest + 0.01);
    expect(run(0, 0, 120, s).scale).toBeCloseTo(rest, 3);
  });

  it("liftOf maps rest→0 and the held lift→1", () => {
    expect(liftOf(createJiggle())).toBe(0);
    expect(liftOf(run(0, 0, 120))).toBeCloseTo(1, 2);
  });
});

describe("stepJiggle", () => {
  it("settles to the lift scale from rest", () => {
    const s = run(0, 0, 120);
    expect(s.scale).toBeCloseTo(LIFT_SCALE, 3);
    expect(s.rotate).toBeCloseTo(0, 3);
  });

  it("follows a sustained fling toward its target", () => {
    const s = run(1400, 0, 90);
    const t = jiggleTargets({ vx: 1400, vy: 0 });
    expect(s.rotate).toBeCloseTo(t.rotate, 1);
    expect(s.scale).toBeCloseTo(t.scale, 2);
  });

  it("overshoots on a hard stop — the wobble", () => {
    const s = run(1400, 0, 60);
    expect(s.rotate).toBeGreaterThan(0);
    let crossed = false;
    for (let i = 0; i < 60; i++) {
      stepJiggle(s, { vx: 0, vy: 0, dt: DT });
      if (s.rotate < -0.2) crossed = true;
    }
    expect(crossed).toBe(true);
    expect(run(0, 0, 120, s).rotate).toBeCloseTo(0, 2);
  });

  it("survives a stalled frame without exploding", () => {
    const s = run(1400, 0, 30);
    stepJiggle(s, { vx: 0, vy: 0, dt: 2 });
    expect(Math.abs(s.rotate)).toBeLessThan(10);
    expect(s.scale).toBeGreaterThan(0.9);
    expect(s.scale).toBeLessThan(1.2);
  });
});

describe("jiggleTransform", () => {
  it("emits a rotate/scale suffix the engine can append", () => {
    const s = createJiggle();
    s.rotate = 2.5;
    s.scale = 1.04;
    expect(jiggleTransform(s)).toBe(" rotate(2.500deg) scale(1.0400)");
  });
});
