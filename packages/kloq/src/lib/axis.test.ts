import { describe, expect, it } from "vitest";
import { createVerticalAxis } from "./axis";

/** The default calendar geometry: 64px per hour, a full midnight-to-midnight day. */
const defaultAxis = () =>
  createVerticalAxis({ hourHeight: 64, dayStartMin: 0, dayEndMin: 1440 });

/** A clipped working day, 8am to 6pm, to prove the origin offset is applied. */
const clippedAxis = () =>
  createVerticalAxis({ hourHeight: 60, dayStartMin: 480, dayEndMin: 1080 });

describe("createVerticalAxis", () => {
  it("is oriented along y", () => {
    expect(defaultAxis().orientation).toBe("y");
  });

  it("maps minutes from the origin to px", () => {
    expect(defaultAxis().toPx(0)).toBe(0);
    expect(defaultAxis().toPx(60)).toBe(64);
    expect(defaultAxis().toPx(90)).toBe(96);
  });

  it("offsets by the window origin, so the first visible minute is 0px", () => {
    expect(clippedAxis().toPx(480)).toBe(0);
    expect(clippedAxis().toPx(540)).toBe(60);
  });

  it("converts a duration without applying the origin offset", () => {
    expect(clippedAxis().durationToPx(60)).toBe(60);
    expect(clippedAxis().durationToPx(30)).toBe(30);
  });

  it("round-trips px and minutes", () => {
    const axis = clippedAxis();
    for (const min of [480, 512, 725, 1080]) {
      expect(axis.pxToMinutes(axis.toPx(min))).toBeCloseTo(min, 10);
    }
  });

  it("round-trips px and durations", () => {
    const axis = clippedAxis();
    for (const min of [0, 15, 90, 600]) {
      expect(axis.pxToDuration(axis.durationToPx(min))).toBeCloseTo(min, 10);
    }
  });

  it("clamps to the window", () => {
    expect(clippedAxis().clamp(0)).toBe(480);
    expect(clippedAxis().clamp(9000)).toBe(1080);
    expect(clippedAxis().clamp(600)).toBe(600);
  });

  it("reports the window and its px extent", () => {
    const axis = clippedAxis();
    expect(axis.startMin).toBe(480);
    expect(axis.endMin).toBe(1080);
    expect(axis.extentPx).toBe(600);
  });
});
