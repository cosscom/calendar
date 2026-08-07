import { describe, expect, it } from "vitest";
import { DRAG_THRESHOLD_PX } from "./calendar-types";
import {
  beginLongPress,
  cancelLongPress,
  isArmed,
  isPending,
  longPressMove,
  longPressProgress,
  longPressTick,
  LONG_PRESS_MS,
  wantsLongPress,
} from "./long-press";

const T0 = 1000;
const press = (opts = {}) => beginLongPress(100, 200, T0, opts);

describe("wantsLongPress", () => {
  it("covers touch and pen, not mouse", () => {
    expect(wantsLongPress("touch")).toBe(true);
    expect(wantsLongPress("pen")).toBe(true);
    expect(wantsLongPress("mouse")).toBe(false);
    expect(wantsLongPress(undefined)).toBe(false);
  });
});

describe("the pending → armed path", () => {
  it("starts pending", () => {
    const s = press();
    expect(s.phase).toBe("pending");
    expect(isPending(s)).toBe(true);
    expect(s.delayMs).toBe(LONG_PRESS_MS);
    expect(s.movePx).toBe(DRAG_THRESHOLD_PX);
  });

  it("stays pending until the delay is up", () => {
    const s = press();
    expect(longPressTick(s, T0 + LONG_PRESS_MS - 1)).toBe(s);
    expect(longPressTick(s, T0 + LONG_PRESS_MS).phase).toBe("armed");
  });

  it("arms exactly once", () => {
    const armed = longPressTick(press(), T0 + LONG_PRESS_MS);
    expect(longPressTick(armed, T0 + 10_000)).toBe(armed);
    expect(isArmed(armed)).toBe(true);
  });
});

describe("movement before the timer", () => {
  it("tolerates sub-threshold wobble", () => {
    const s = press();
    expect(longPressMove(s, 102, 201)).toBe(s);
    expect(longPressMove(s, 100, 200)).toBe(s);
  });

  /* The threshold is the engine's own 4px on purpose: a radius smaller than
     the drag threshold would kill the hold on a wobble that is not yet enough
     to start a drag either, and the gesture would die with nothing to show. */
  it("cancels at exactly the drag threshold", () => {
    const s = press();
    expect(longPressMove(s, 100 + DRAG_THRESHOLD_PX - 0.01, 200)).toBe(s);
    expect(longPressMove(s, 100 + DRAG_THRESHOLD_PX, 200).phase).toBe("cancelled");
  });

  it("measures distance, not per-axis delta", () => {
    // 3,3 is under 4 on each axis but 4.24 away
    expect(longPressMove(press(), 103, 203).phase).toBe("cancelled");
  });

  it("honours a custom radius (the yield mode's 10px)", () => {
    const s = press({ movePx: 10 });
    expect(longPressMove(s, 108, 200)).toBe(s);
    expect(longPressMove(s, 111, 200).phase).toBe("cancelled");
  });
});

describe("movement after the timer", () => {
  /* Once armed, movement IS the drag — you long-press then drag to size the
     event without lifting. Re-cancelling here would make the gesture
     impossible to complete. */
  it("cannot un-arm a press", () => {
    const armed = longPressTick(press(), T0 + LONG_PRESS_MS);
    expect(longPressMove(armed, 400, 900)).toBe(armed);
  });

  it("cannot arm a cancelled press", () => {
    const dead = longPressMove(press(), 300, 400);
    expect(longPressTick(dead, T0 + 10_000)).toBe(dead);
  });
});

describe("progress — what the affordance reads", () => {
  it("ramps 0 → 1 over the delay", () => {
    const s = press();
    expect(longPressProgress(s, T0)).toBe(0);
    expect(longPressProgress(s, T0 + LONG_PRESS_MS / 2)).toBeCloseTo(0.5);
    expect(longPressProgress(s, T0 + LONG_PRESS_MS)).toBe(1);
  });

  it("never exceeds 1 or drops below 0", () => {
    const s = press();
    expect(longPressProgress(s, T0 + 10_000)).toBe(1);
    expect(longPressProgress(s, T0 - 500)).toBe(0);
  });

  it("is 1 once armed and 0 once cancelled", () => {
    const armed = longPressTick(press(), T0 + LONG_PRESS_MS);
    expect(longPressProgress(armed, T0)).toBe(1);
    // a cancelled press collapses its ring rather than freezing it part-drawn
    const dead = cancelLongPress(press());
    expect(longPressProgress(dead, T0 + LONG_PRESS_MS / 2)).toBe(0);
  });

  it("treats a zero delay as instantly full", () => {
    expect(longPressProgress(press({ delayMs: 0 }), T0)).toBe(1);
  });
});

describe("explicit cancel", () => {
  it("is idempotent and identity-stable", () => {
    const dead = cancelLongPress(press());
    expect(dead.phase).toBe("cancelled");
    expect(cancelLongPress(dead)).toBe(dead);
  });
});
