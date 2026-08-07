import { describe, expect, it } from "vitest";
import {
  focusAfterRemoval,
  rovingTabIndex,
  rovingTarget,
  shouldFollowFocus,
} from "./roving";

const order = ["a", "b", "c", "d"];

describe("rovingTarget", () => {
  it("is the selection lead when there is one", () => {
    expect(rovingTarget(order, "c")).toBe("c");
  });
  it("falls back to the first event so Tab can reach the grid", () => {
    expect(rovingTarget(order, null)).toBe("a");
  });
  it("ignores a lead that is no longer on screen", () => {
    // stepping the range keeps the lead id but drops its placement
    expect(rovingTarget(order, "zzz")).toBe("a");
  });
  it("is null when there is nothing to focus", () => {
    expect(rovingTarget([], null)).toBe(null);
    expect(rovingTarget([], "a")).toBe(null);
  });
});

describe("rovingTabIndex", () => {
  it("puts exactly one event in the tab order", () => {
    const tabbable = order.filter((id) => rovingTabIndex(order, "c", id) === 0);
    expect(tabbable).toEqual(["c"]);
  });
  it("still puts exactly one in with no selection", () => {
    const tabbable = order.filter((id) => rovingTabIndex(order, null, id) === 0);
    expect(tabbable).toEqual(["a"]);
  });
});

describe("focusAfterRemoval", () => {
  it("lands on the next event down", () => {
    expect(focusAfterRemoval(order, ["b"])).toBe("c");
  });
  it("walks backwards off the end", () => {
    expect(focusAfterRemoval(order, ["d"])).toBe("c");
  });
  it("skips the rest of a multi-delete", () => {
    expect(focusAfterRemoval(order, ["b", "c"])).toBe("d");
    // non-contiguous: the search starts after the LAST removed one
    expect(focusAfterRemoval(order, ["a", "c"])).toBe("d");
  });
  it("returns null when nothing survives", () => {
    expect(focusAfterRemoval(order, order)).toBe(null);
    expect(focusAfterRemoval([], ["a"])).toBe(null);
  });
  it("returns null when nothing was actually removed", () => {
    expect(focusAfterRemoval(order, ["zzz"])).toBe(null);
  });
});

describe("shouldFollowFocus", () => {
  const base = { ownsFocus: true, widgetHasFocus: false, dragging: false };
  it("follows when the calendar has the keyboard and nothing else wants it", () => {
    expect(shouldFollowFocus(base)).toBe(true);
  });
  it("never steals focus from the host page", () => {
    expect(shouldFollowFocus({ ...base, ownsFocus: false })).toBe(false);
  });
  it("leaves the panel's title field alone after a create", () => {
    expect(shouldFollowFocus({ ...base, widgetHasFocus: true })).toBe(false);
  });
  it("stays out of the way mid-drag", () => {
    expect(shouldFollowFocus({ ...base, dragging: true })).toBe(false);
  });
});
