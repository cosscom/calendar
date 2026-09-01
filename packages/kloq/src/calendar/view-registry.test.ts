import { describe, expect, it } from "vitest";
import { capabilitiesOf, VIEW_CAPABILITIES } from "./view-registry";
import { isTimeGridView } from "../lib/view";

const KINDS = ["day", "days", "week", "month", "agenda", "year"] as const;

describe("view capabilities", () => {
  it("covers every view kind", () => {
    for (const kind of KINDS) expect(VIEW_CAPABILITIES[kind]).toBeDefined();
  });

  it("agrees with isTimeGridView, which it replaces", () => {
    for (const kind of KINDS) {
      expect(capabilitiesOf(kind).timeGrid).toBe(isTimeGridView(kind));
    }
  });

  it("marks year as the range-projecting view", () => {
    expect(capabilitiesOf("year").projects).toBe("range");
    expect(capabilitiesOf("week").projects).toBe("day-columns");
  });

  it("falls back to a safe non-grid shape for an unknown kind", () => {
    const caps = capabilitiesOf("nonsense" as never);
    expect(caps.timeGrid).toBe(false);
    expect(caps.projects).toBe("day-columns");
  });
});

describe("timeline capabilities", () => {
  it("projects into lanes and owns a scrollable canvas", () => {
    expect(capabilitiesOf("timeline").projects).toBe("lanes");
    expect(capabilitiesOf("timeline").timeGrid).toBe(true);
  });
});
