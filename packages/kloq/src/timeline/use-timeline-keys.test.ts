// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { focusBar } from "./use-timeline-keys";

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

it("focuses only the latest bar when keyboard steps race across animation frames", () => {
  const frames = new Map<number, FrameRequestCallback>();
  let next = 1;
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    const id = next++;
    frames.set(id, cb);
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  const frame = () => {
    const callbacks = [...frames.values()];
    frames.clear();
    callbacks.forEach((cb) => cb(0));
  };

  const canvas = document.createElement("div");
  const first = document.createElement("div");
  const last = document.createElement("div");
  for (const [node, id] of [[first, "first"], [last, "last"]] as const) {
    node.dataset.calEvent = id;
    node.tabIndex = -1;
    node.scrollIntoView = vi.fn();
    canvas.append(node);
  }
  document.body.append(canvas);

  focusBar(canvas, "first");
  frame(); // the first bar's inner frame is pending
  focusBar(canvas, "last");
  frame();
  frame();

  expect(document.activeElement).toBe(last);
  expect(first.scrollIntoView).not.toHaveBeenCalled();
});
