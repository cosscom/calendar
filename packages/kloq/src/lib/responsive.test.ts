import { describe, expect, it } from "vitest";
import type { KloqView } from "./calendar-types";
import {
  effectiveView,
  isMultiColumn,
  isNarrow,
  isNarrowSafe,
  MEDIUM_BREAKPOINT,
  NARROW_BREAKPOINT,
  reconcileIntent,
  resolveResponsive,
  RESPONSIVE_DEFAULT,
  RESPONSIVE_OFF,
} from "./responsive";

const on = RESPONSIVE_DEFAULT;

describe("resolveResponsive", () => {
  it("is on by default", () => {
    expect(resolveResponsive(undefined)).toEqual(RESPONSIVE_DEFAULT);
    expect(resolveResponsive(true)).toEqual(RESPONSIVE_DEFAULT);
  });

  it("can be opted out of", () => {
    expect(resolveResponsive(false).enabled).toBe(false);
  });

  it("defaults to a day view under 640px and three days under 900px", () => {
    expect(RESPONSIVE_DEFAULT.breakpoint).toBe(640);
    expect(RESPONSIVE_DEFAULT.collapseTo).toBe("day");
    expect(RESPONSIVE_DEFAULT.mediumBreakpoint).toBe(900);
    expect(RESPONSIVE_DEFAULT.mediumDays).toBe(3);
  });

  it("accepts a tuned config", () => {
    const cfg = resolveResponsive({ breakpoint: 500, collapseTo: "agenda", mediumBreakpoint: 800, mediumDays: 4 });
    expect(cfg).toMatchObject({ enabled: true, breakpoint: 500, collapseTo: "agenda", mediumBreakpoint: 800, mediumDays: 4 });
  });

  it("refuses a collapse target that isn't narrow-safe", () => {
    expect(resolveResponsive({ collapseTo: "week" }).collapseTo).toBe("day");
  });

  it("refuses a nonsense breakpoint", () => {
    expect(resolveResponsive({ breakpoint: NaN }).breakpoint).toBe(NARROW_BREAKPOINT);
    expect(resolveResponsive({ breakpoint: -5 }).breakpoint).toBe(1);
  });

  it("keeps the medium tier above the narrow one", () => {
    expect(resolveResponsive({ breakpoint: 950 }).mediumBreakpoint).toBe(950);
  });

  it("lets the medium tier be switched off", () => {
    expect(effectiveView(700, "week", resolveResponsive({ mediumBreakpoint: 0 })).effective).toBe("week");
  });
});

describe("isNarrowSafe", () => {
  it("is the day, the agenda and the month", () => {
    expect(isNarrowSafe("day")).toBe(true);
    expect(isNarrowSafe("agenda")).toBe(true);
    expect(isNarrowSafe("month")).toBe(true);
    expect(isNarrowSafe(1)).toBe(true);
  });

  it("is not a multi-column view", () => {
    expect(isNarrowSafe("week")).toBe(false);
    expect(isNarrowSafe("year")).toBe(false);
    expect(isNarrowSafe(3)).toBe(false);
    expect(isNarrowSafe(undefined)).toBe(false);
  });
});

describe("isMultiColumn", () => {
  it("separates the grids from the lists", () => {
    expect(isMultiColumn("week")).toBe(true);
    expect(isMultiColumn("month")).toBe(true);
    expect(isMultiColumn("year")).toBe(true);
    expect(isMultiColumn(5)).toBe(true);
    expect(isMultiColumn("day")).toBe(false);
    expect(isMultiColumn("agenda")).toBe(false);
  });
});

describe("effectiveView", () => {
  it("renders the intent when opted out", () => {
    const r = effectiveView(320, "week", RESPONSIVE_OFF);
    expect(r.effective).toBe("week");
    expect(r.collapsed).toBe(false);
  });

  it("renders the intent at or above the medium breakpoint", () => {
    expect(effectiveView(MEDIUM_BREAKPOINT, "week", on).effective).toBe("week");
    expect(effectiveView(1200, "week", on).effective).toBe("week");
  });

  it("forces a day view when narrow", () => {
    for (const intent of ["week", 5] as const) {
      const r = effectiveView(360, intent, on);
      expect(r.effective).toBe("day");
      expect(r.collapsed).toBe(true);
      // the consumer's intent is never rewritten
      expect(r.intent).toBe(intent);
    }
  });

  it("keeps a month narrow and folds a year into one", () => {
    expect(effectiveView(360, "month", on).collapsed).toBe(false);
    const year = effectiveView(360, "year", on);
    expect(year.effective).toBe("month");
    expect(year.collapsed).toBe(true);
  });

  it("squeezes a week to three days at medium widths", () => {
    for (const intent of ["week", 7, 5] as const) {
      const r = effectiveView(700, intent, on);
      expect(r.effective).toBe(3);
      expect(r.collapsed).toBe(true);
    }
    expect(effectiveView(NARROW_BREAKPOINT, "week", on).effective).toBe(3);
  });

  it("leaves narrow-safe and short views alone at medium widths", () => {
    for (const intent of ["day", "agenda", "month", "year", 2, 3] as const) {
      expect(effectiveView(700, intent, on).collapsed).toBe(false);
    }
  });

  it("honours an explicit collapse target", () => {
    const cfg = resolveResponsive({ collapseTo: "agenda" });
    expect(effectiveView(360, "week", cfg).effective).toBe("agenda");
  });

  it("leaves an already-narrow view alone", () => {
    expect(effectiveView(360, "day", on).collapsed).toBe(false);
    expect(effectiveView(360, "agenda", on).collapsed).toBe(false);
  });

  /* 0 is SSR, a `display: none` tab panel, and the frame before the first
     ResizeObserver callback. Collapsing on it would flip the view of a
     calendar inside a closed panel and make the server disagree with the
     client on every render. */
  it("treats an unmeasured box as no opinion, not narrow", () => {
    expect(effectiveView(0, "week", on).effective).toBe("week");
    expect(effectiveView(NaN, "week", on).effective).toBe("week");
  });

  it("is correct without any callback ever landing", () => {
    const intent: "week" = "week"; // host never adopts our report
    expect(effectiveView(360, intent, on).effective).toBe("day");
    expect(effectiveView(700, intent, on).effective).toBe(3);
    expect(effectiveView(1200, intent, on).effective).toBe("week");
    expect(intent).toBe("week");
  });

  it("is idempotent — collapsing an already-collapsed view is a no-op", () => {
    const once = effectiveView(360, "week", on);
    const twice = effectiveView(360, once.effective, on);
    expect(twice.effective).toBe("day");
    expect(twice.collapsed).toBe(false);
    const medium = effectiveView(700, "week", on);
    expect(effectiveView(700, medium.effective, on).collapsed).toBe(false);
  });
});

describe("reconcileIntent", () => {
  it("says nothing if we never collapsed", () => {
    expect(reconcileIntent(1200, "day", null, null, on)).toBeNull();
  });

  it("hands back the pre-collapse view to a host that adopted the report", () => {
    expect(reconcileIntent(1200, "day", "week", "day", on)).toBe("week");
  });

  it("says nothing to a host that ignored the report", () => {
    expect(reconcileIntent(1200, "week", "week", "day", on)).toBeNull();
  });

  it("waits until the box actually fits", () => {
    expect(reconcileIntent(400, "day", "week", "day", on)).toBeNull();
  });

  it("moves between tiers without going through the intent", () => {
    // narrow → medium: day becomes three days
    expect(reconcileIntent(700, "day", "week", "day", on)).toBe(3);
    // medium → narrow: three days become day
    expect(reconcileIntent(400, 3, "week", 3, on)).toBe("day");
    // medium → wide: the week is back
    expect(reconcileIntent(1200, 3, "week", 3, on)).toBe("week");
  });

  it("stands down once the user has picked something else", () => {
    expect(reconcileIntent(1200, "agenda", "week", "day", on)).toBeNull();
  });

  it("says nothing when opted out", () => {
    expect(reconcileIntent(1200, "day", "week", "day", RESPONSIVE_OFF)).toBeNull();
  });
});

describe("the round trip", () => {
  it("returns an echoing host to its original view through every tier", () => {
    let intent: KloqView = "week";
    const report = (v: KloqView) => {
      intent = v;
    };

    const narrowed = effectiveView(360, intent, on);
    expect(narrowed.effective).toBe("day");
    const memo = { from: intent, to: narrowed.effective as KloqView };
    report(narrowed.effective);

    expect(effectiveView(360, intent, on).collapsed).toBe(false);
    expect(reconcileIntent(360, intent, memo.from, memo.to, on)).toBeNull();

    const medium = reconcileIntent(700, intent, memo.from, memo.to, on);
    expect(medium).toBe(3);
    report(medium!);
    memo.to = medium!;

    const back = reconcileIntent(1200, intent, memo.from, memo.to, on);
    expect(back).toBe("week");
    report(back!);
    expect(effectiveView(1200, intent, on).effective).toBe("week");
  });
});

describe("isNarrow", () => {
  it("brackets the breakpoint", () => {
    expect(isNarrow(639, on)).toBe(true);
    expect(isNarrow(640, on)).toBe(false);
    expect(isNarrow(0, on)).toBe(false);
  });
});
