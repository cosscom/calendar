import { describe, expect, it } from "vitest";
import { logicalArrow } from "./inline-direction";

describe("logicalArrow", () => {
  it("leaves every key alone left to right", () => {
    for (const key of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "a"]) {
      expect(logicalArrow(key, false)).toBe(key);
    }
  });

  it("swaps ← and → right to left, where the next day is on the left", () => {
    expect(logicalArrow("ArrowLeft", true)).toBe("ArrowRight");
    expect(logicalArrow("ArrowRight", true)).toBe("ArrowLeft");
  });

  it("leaves ↑, ↓ and every other key alone right to left", () => {
    for (const key of ["ArrowUp", "ArrowDown", "Home", "End", "PageUp", "a"]) {
      expect(logicalArrow(key, true)).toBe(key);
    }
  });
});
