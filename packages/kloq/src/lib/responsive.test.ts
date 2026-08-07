import { describe, expect, it } from "vitest";
import {
  effectiveView,
  isMultiColumn,
  isNarrow,
  isNarrowSafe,
  NARROW_BREAKPOINT,
  resolveResponsive,
  RESPONSIVE_DEFAULT,
  RESPONSIVE_OFF,
  restoreIntent,
} from "./responsive";

const on = RESPONSIVE_DEFAULT;

describe("resolveResponsive", () => {
  /* The collapse is FORCED: a host opts out, it does not opt in. */
  it("is on by default", () => {
    expect(resolveResponsive(undefined)).toBe(RESPONSIVE_DEFAULT);
    expect(resolveResponsive(true)).toBe(RESPONSIVE_DEFAULT);
    expect(resolveResponsive(undefined).enabled).toBe(true);
  });

  it("can be opted out of", () => {
    expect(resolveResponsive(false)).toBe(RESPONSIVE_OFF);
    expect(resolveResponsive(false).enabled).toBe(false);
  });

  it("defaults to a day view under 640px", () => {
    expect(on.breakpoint).toBe(NARROW_BREAKPOINT);
    expect(on.collapseTo).toBe("day");
  });

  it("accepts a tuned config", () => {
    const cfg = resolveResponsive({ breakpoint: 420, collapseTo: "agenda" });
    expect(cfg.enabled).toBe(true);
    expect(cfg.breakpoint).toBe(420);
    expect(cfg.collapseTo).toBe("agenda");
  });

  it("refuses a collapse target that isn't narrow-safe", () => {
    expect(resolveResponsive({ collapseTo: "week" }).collapseTo).toBe("day");
    expect(resolveResponsive({ collapseTo: 5 }).collapseTo).toBe("day");
  });

  it("refuses a nonsense breakpoint", () => {
    expect(resolveResponsive({ breakpoint: NaN }).breakpoint).toBe(NARROW_BREAKPOINT);
    expect(resolveResponsive({ breakpoint: -10 }).breakpoint).toBe(1);
  });
});

describe("isNarrowSafe", () => {
  it("is the day and the agenda", () => {
    expect(isNarrowSafe("day")).toBe(true);
    expect(isNarrowSafe("agenda")).toBe(true);
    expect(isNarrowSafe(1)).toBe(true);
  });
  it("is not a multi-column view", () => {
    expect(isNarrowSafe("week")).toBe(false);
    expect(isNarrowSafe("month")).toBe(false);
    expect(isNarrowSafe(3)).toBe(false);
  });
});

describe("isMultiColumn", () => {
  it("separates the grids from the lists", () => {
    expect(isMultiColumn("week")).toBe(true);
    expect(isMultiColumn(4)).toBe(true);
    expect(isMultiColumn("month")).toBe(true);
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

  it("renders the intent at or above the breakpoint", () => {
    expect(effectiveView(NARROW_BREAKPOINT, "week", on).effective).toBe("week");
    expect(effectiveView(1200, "week", on).effective).toBe("week");
  });

  it("forces a day view when narrow", () => {
    for (const intent of ["week", "month", 5] as const) {
      const r = effectiveView(360, intent, on);
      expect(r.effective).toBe("day");
      expect(r.collapsed).toBe(true);
      // the consumer's intent is never rewritten
      expect(r.intent).toBe(intent);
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

  /* The whole reason this is a pure function: rendering must be correct for a
     host that ignores every callback we fire. */
  it("is correct without any callback ever landing", () => {
    let intent: "week" = "week"; // host never adopts our report
    expect(effectiveView(360, intent, on).effective).toBe("day");
    expect(effectiveView(900, intent, on).effective).toBe("week");
    expect(intent).toBe("week");
  });

  it("is idempotent — collapsing an already-collapsed view is a no-op", () => {
    const once = effectiveView(360, "week", on);
    const twice = effectiveView(360, once.effective, on);
    expect(twice.effective).toBe("day");
    expect(twice.collapsed).toBe(false);
  });
});

describe("restoreIntent", () => {
  it("says nothing if we never collapsed", () => {
    expect(restoreIntent(1200, "day", null, null, on)).toBeNull();
  });

  /* The host adopted our report, so their intent IS "day" — without this they
     are stranded in day view forever once the sidebar reopens. */
  it("hands back the pre-collapse view to a host that adopted the report", () => {
    expect(restoreIntent(1200, "day", "week", "day", on)).toBe("week");
  });

  /* A host that ignored the report still has intent "week"; `effectiveView`
     already returns them to a week the moment the box is wide, so there is
     nothing to hand back and firing would be noise. */
  it("says nothing to a host that ignored the report", () => {
    expect(restoreIntent(1200, "week", "week", "day", on)).toBeNull();
  });

  it("waits until the box is actually wide", () => {
    expect(restoreIntent(400, "day", "week", "day", on)).toBeNull();
  });

  it("stands down once the user has picked something else", () => {
    expect(restoreIntent(1200, "agenda", "week", "day", on)).toBeNull();
  });

  it("says nothing when opted out", () => {
    expect(restoreIntent(1200, "day", "week", "day", RESPONSIVE_OFF)).toBeNull();
  });
});

describe("the round trip", () => {
  /* Narrow → collapse → host adopts → widen → restore, with the host echoing
     every report into its own state. It must land back exactly where it
     started. */
  it("returns an echoing host to its original view", () => {
    let intent: import("./calendar-types").KloqView = "week";
    const report = (v: import("./calendar-types").KloqView) => {
      intent = v;
    };

    // narrow
    const narrowed = effectiveView(360, intent, on);
    expect(narrowed.effective).toBe("day");
    const memo = { from: intent, to: narrowed.effective };
    report(narrowed.effective);
    expect(intent).toBe("day");

    // still narrow — no further reports, and nothing changes
    expect(effectiveView(360, intent, on).collapsed).toBe(false);
    expect(restoreIntent(360, intent, memo.from, memo.to, on)).toBeNull();

    // wide again
    const back = restoreIntent(1200, intent, memo.from, memo.to, on);
    expect(back).toBe("week");
    report(back!);
    expect(intent).toBe("week");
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
