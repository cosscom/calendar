import { describe, expect, it } from "vitest";
import { randomId, validateEventIds } from "./ids";

describe("randomId", () => {
  it("never repeats and carries the prefix", () => {
    const ids = new Set(Array.from({ length: 5000 }, () => randomId()));
    expect(ids.size).toBe(5000);
    for (const id of ids) expect(id.startsWith("ev-")).toBe(true);
  });

  it("does not depend on the clock", () => {
    const a = randomId();
    const b = randomId();
    expect(a).not.toBe(b);
    expect(a).not.toMatch(/^ev-[0-9a-z]{6,9}-\d+$/); // the old Date.now()+counter shape
  });
});

describe("validateEventIds", () => {
  const ev = (id: string) => ({ id });

  it("is silent for ordinary ids", () => {
    expect(validateEventIds([ev("a"), ev("b-2"), ev("weird#id"), ev("sean@cal.com")])).toEqual([]);
  });

  it("flags empties and duplicates", () => {
    const out = validateEventIds([ev(""), ev("x"), ev("x")]);
    expect(out.some((m) => m.includes("empty id"))).toBe(true);
    expect(out.some((m) => m.includes('duplicate event id "x"'))).toBe(true);
  });

  it("flags ids that look like placement suffixes", () => {
    const out = validateEventIds([ev("room@2"), ev("m1#2026-02-11"), ev("m1#2026-02-11T09:00:00Z")]);
    expect(out).toHaveLength(3);
    expect(out[0]).toContain("@<digits>");
    expect(out[1]).toContain("#<date>");
  });

  it("does not flag the old hazards that are now safe", () => {
    // `#` followed by something Date.parse accepted but the strict grammar rejects
    expect(validateEventIds([ev("evt#5"), ev("sprint#2024"), ev("task#12/25")])).toEqual([]);
  });
});
