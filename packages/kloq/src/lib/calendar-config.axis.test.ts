import { describe, expect, it } from "vitest";
import { createSettings } from "./calendar-config";

/**
 * These numbers were produced by the pre-extraction implementation. They are
 * the contract: the axis refactor must not move a single pixel.
 */
describe("settings geometry is unchanged by the axis extraction", () => {
  it("keeps default-geometry values", () => {
    const g = createSettings();
    expect(g.minutesToPx(0)).toBe(0);
    expect(g.minutesToPx(60)).toBe(64);
    expect(g.minutesToPx(1440)).toBe(1536);
    expect(g.durationToPx(30)).toBe(32);
    expect(g.pxToMinutes(64)).toBe(60);
    expect(g.pxToDuration(32)).toBe(30);
    expect(g.clampMinutes(-10)).toBe(0);
    expect(g.clampMinutes(9999)).toBe(1440);
    expect(g.canvasHeight).toBe(1536);
  });

  it("keeps clipped-day values, where the origin offset matters", () => {
    const g = createSettings({ dayStartHour: 8, dayEndHour: 18, hourHeight: 60 });
    expect(g.minutesToPx(480)).toBe(0);
    expect(g.minutesToPx(540)).toBe(60);
    expect(g.durationToPx(60)).toBe(60);
    expect(g.pxToMinutes(0)).toBe(480);
    expect(g.clampMinutes(0)).toBe(480);
    expect(g.clampMinutes(9999)).toBe(1080);
    expect(g.canvasHeight).toBe(600);
  });

  it("exposes an axis whose numbers agree with the delegating methods", () => {
    const g = createSettings({ dayStartHour: 8, dayEndHour: 18, hourHeight: 60 });
    expect(g.axis.orientation).toBe("y");
    expect(g.axis.toPx(540)).toBe(g.minutesToPx(540));
    expect(g.axis.durationToPx(45)).toBe(g.durationToPx(45));
    expect(g.axis.pxToMinutes(120)).toBe(g.pxToMinutes(120));
    expect(g.axis.pxToDuration(120)).toBe(g.pxToDuration(120));
    expect(g.axis.clamp(0)).toBe(g.clampMinutes(0));
    expect(g.axis.extentPx).toBe(g.canvasHeight);
  });
});
