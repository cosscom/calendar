import { describe, expect, it } from "vitest";
import {
  collapseView,
  isMultiColumn,
  isNarrow,
  isNarrowSafe,
  NARROW_BREAKPOINT,
  resolveResponsive,
  RESPONSIVE_OFF,
  restoreView,
} from "./responsive";

const on = resolveResponsive(true);

describe("resolveResponsive", () => {
  /* The default is OFF, and that is the whole design: an embedded component
     silently overriding a controlled `view` prop is a hazard, not a feature. */
  it("is off unless asked for", () => {
    expect(resolveResponsive(undefined)).toBe(RESPONSIVE_OFF);
    expect(resolveResponsive(false)).toBe(RESPONSIVE_OFF);
    expect(resolveResponsive(true).enabled).toBe(true);
  });

  it("takes sensible defaults from `true`", () => {
    expect(on.breakpoint).toBe(NARROW_BREAKPOINT);
    expect(on.collapseTo).toBe("day");
  });

  it("accepts a tuned config", () => {
    const cfg = resolveResponsive({ breakpoint: 420, collapseTo: "agenda" });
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

describe("collapseView", () => {
  it("says nothing when responsiveness is off", () => {
    expect(collapseView(320, "week", RESPONSIVE_OFF)).toBeNull();
  });

  it("says nothing at or above the breakpoint", () => {
    expect(collapseView(NARROW_BREAKPOINT, "week", on)).toBeNull();
    expect(collapseView(1200, "week", on)).toBeNull();
  });

  it("collapses a multi-column view when narrow", () => {
    expect(collapseView(360, "week", on)).toBe("day");
    expect(collapseView(360, 5, on)).toBe("day");
    expect(collapseView(360, "month", on)).toBe("day");
  });

  it("honours an explicit collapse target", () => {
    const cfg = resolveResponsive({ collapseTo: "agenda" });
    expect(collapseView(360, "week", cfg)).toBe("agenda");
  });

  it("leaves an already-narrow view alone", () => {
    expect(collapseView(360, "day", on)).toBeNull();
    expect(collapseView(360, "agenda", on)).toBeNull();
  });

  /* 0 is what a ResizeObserver reports before its first real observation and
     what a display:none box reports forever; collapsing on it would flip the
     view of a calendar inside a closed tab panel. */
  it("says nothing for an unmeasured box", () => {
    expect(collapseView(0, "week", on)).toBeNull();
    expect(collapseView(NaN, "week", on)).toBeNull();
  });
});

describe("restoreView", () => {
  it("says nothing if we never collapsed", () => {
    expect(restoreView(1200, "day", null, null, on)).toBeNull();
  });

  it("restores the pre-collapse view once wide again", () => {
    expect(restoreView(1200, "day", "week", "day", on)).toBe("week");
  });

  it("waits until the box is actually wide", () => {
    expect(restoreView(400, "day", "week", "day", on)).toBeNull();
  });

  /* A view the user picked themselves while narrow wins. Yanking them back to
     Week when the sidebar reopens is the automatic-override problem again,
     just delayed by a resize. */
  it("stands down once the user has picked something else", () => {
    expect(restoreView(1200, "agenda", "week", "day", on)).toBeNull();
  });

  it("says nothing when responsiveness is off", () => {
    expect(restoreView(1200, "day", "week", "day", RESPONSIVE_OFF)).toBeNull();
  });
});

describe("isNarrow", () => {
  it("brackets the breakpoint", () => {
    expect(isNarrow(639, on)).toBe(true);
    expect(isNarrow(640, on)).toBe(false);
    expect(isNarrow(0, on)).toBe(false);
  });
});
