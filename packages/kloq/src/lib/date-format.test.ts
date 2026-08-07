import { afterEach, describe, expect, it } from "vitest";
import {
  clearDateFormatterCache,
  dateFormatter,
  formatDate,
} from "./date-format";

const FULL: Intl.DateTimeFormatOptions = {
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
};

afterEach(clearDateFormatterCache);

describe("date-format", () => {
  it("is byte-identical to the toLocaleDateString call it replaces", () => {
    const d = new Date(2026, 7, 12);
    for (const locale of ["en-US", "en-GB", "de-DE", "ja-JP", undefined]) {
      expect(formatDate(d, locale, FULL)).toBe(d.toLocaleDateString(locale, FULL));
    }
  });

  it("returns the same formatter instance for the same locale and options", () => {
    expect(dateFormatter("en-GB", FULL)).toBe(dateFormatter("en-GB", FULL));
  });

  it("keys on the option bag, not just the locale", () => {
    const a = dateFormatter("en-GB", FULL);
    const b = dateFormatter("en-GB", { weekday: "long" });
    expect(a).not.toBe(b);
    expect(dateFormatter("en-GB", { weekday: "long" })).toBe(b);
  });

  it("treats an absent locale as its own key, not as en-US", () => {
    const implicit = dateFormatter(undefined, FULL);
    expect(dateFormatter(undefined, FULL)).toBe(implicit);
    // and it really is the runtime's own resolution, whatever that is
    expect(implicit.resolvedOptions().locale).toBe(
      new Intl.DateTimeFormat(undefined, FULL).resolvedOptions().locale,
    );
  });

  it("caches across different dates — nothing holds a Date", () => {
    const first = dateFormatter("en-GB", FULL);
    formatDate(new Date(2020, 0, 1), "en-GB", FULL);
    formatDate(new Date(2030, 11, 31), "en-GB", FULL);
    expect(dateFormatter("en-GB", FULL)).toBe(first);
  });

  it("is measurably cheaper than constructing per call", () => {
    const d = new Date(2026, 7, 12);
    const N = 5_000;

    const t0 = performance.now();
    for (let i = 0; i < N; i++) d.toLocaleDateString("en-GB", FULL);
    const uncached = performance.now() - t0;

    const t1 = performance.now();
    for (let i = 0; i < N; i++) formatDate(d, "en-GB", FULL);
    const cached = performance.now() - t1;

    // The real gap is one to two orders of magnitude; asserted loosely so it
    // is a regression guard rather than a benchmark that fails on a busy CI.
    expect(cached).toBeLessThan(uncached);
  });
});
