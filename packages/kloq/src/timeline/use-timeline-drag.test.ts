import { describe, expect, it } from "vitest";
import { createDraft } from "./use-timeline-drag";

const draft = (anchorMin: number, pointerMin: number) =>
  createDraft({ anchorMin, pointerMin, snap: 15, minDuration: 15 });

describe("createDraft", () => {
  it("grows forward from the anchor", () => {
    expect(draft(60, 120)).toEqual({ startMin: 60, endMin: 120 });
  });

  it("inverts cleanly when dragged backwards", () => {
    expect(draft(120, 60)).toEqual({ startMin: 60, endMin: 120 });
  });

  it("snaps both edges to the step", () => {
    expect(draft(63, 118)).toEqual({ startMin: 60, endMin: 120 });
  });

  it("holds a minimum duration when the pointer has barely moved", () => {
    expect(draft(60, 62)).toEqual({ startMin: 60, endMin: 75 });
  });

  it("holds the minimum duration on an inverted near-zero drag", () => {
    expect(draft(60, 58)).toEqual({ startMin: 45, endMin: 60 });
  });
});
