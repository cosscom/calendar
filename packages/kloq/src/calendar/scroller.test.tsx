// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { Kloq } from "../kloq";
import { ANCHOR, timed } from "../test/fixtures";
import { CalendarApp, type KloqProps } from "./calendar-app";
import { cossParts } from "./coss-parts";
import type { ScrollerProps } from "./slots";

const PARTS = [cossParts];
const EVENTS = [timed("a", 2, 9, 10)];

function mount(extra: KloqProps = {}) {
  const r = render(
    <div style={{ height: 800 }}>
      <CalendarApp events={EVENTS} view="week" date={ANCHOR} persistence={false} {...extra} />
    </div>,
  );
  return r.container.querySelectorAll<HTMLElement>("[data-cal-scroll]");
}

/** Run the pre-paint script the way a browser does while parsing: with itself as `currentScript`. */
function runInline(script: HTMLScriptElement) {
  Object.defineProperty(document, "currentScript", { configurable: true, get: () => script });
  try {
    new Function(script.textContent ?? "")();
  } finally {
    Reflect.deleteProperty(document, "currentScript");
  }
}

describe("the box the time grid scrolls in", () => {
  afterEach(cleanup);

  it("is a plain scrolling element on the bare core", () => {
    const [scroller, ...rest] = mount();
    expect(rest).toHaveLength(0);
    expect(scroller.className).toContain("overflow-y-auto");
    expect(scroller.closest("[data-slot]")).toBeNull();
    expect(scroller.querySelector('[data-cal-event="a"]')).not.toBeNull();
  });

  it("is the ScrollArea's viewport once the coss parts are mounted", () => {
    const [scroller, ...rest] = mount({ plugins: PARTS });
    expect(rest).toHaveLength(0);
    expect(scroller.getAttribute("data-slot")).toBe("scroll-area-viewport");
    expect(scroller.style.overflow).toBe("scroll");
    // what the edge-scroll and the pager's swipe read off it
    expect(scroller.getAttribute("data-craft")).toBe("edge-scroll");
    expect(scroller.className).toContain("overscroll-x-auto");
    expect(scroller.querySelector('[data-cal-event="a"]')).not.toBeNull();
  });

  it("adds no tab stop: the grid's one stop stays on an event", () => {
    const [plain] = mount();
    expect(plain.hasAttribute("tabindex")).toBe(false);
    cleanup();
    const [viewport] = mount({ plugins: PARTS });
    expect(viewport.hasAttribute("tabindex")).toBe(false);
  });

  it("opens at the same hour either way", () => {
    const [plain] = mount();
    const opened = plain.scrollTop;
    expect(opened).toBeGreaterThan(0);
    cleanup();
    const [viewport] = mount({ plugins: PARTS });
    expect(viewport.scrollTop).toBe(opened);
  });

  it("hands a host's scroller the element to scroll and the grid to put in it", () => {
    let handed: ScrollerProps["render"] | undefined;
    function Framed({ render: element, children }: ScrollerProps) {
      handed = element;
      return <section data-framed="">{children}</section>;
    }
    const scrollers = mount({ components: { Scroller: Framed } });
    // the host rendered something else, so nothing in the document scrolls for the engine
    expect(scrollers).toHaveLength(0);
    expect((handed?.props as Record<string, unknown>)["data-cal-scroll"]).toBe(true);
    expect(document.querySelector('[data-framed] [data-cal-event="a"]')).not.toBeNull();
  });

  it("scrolls the server's markup to the opening hour before it hydrates", () => {
    const host = document.createElement("div");
    document.body.append(host);
    try {
      // no date: the server draws the frame, and the script that scrolls it
      host.innerHTML = renderToString(<Kloq locale="en-US" persistence={false} />);
      const scroller = host.querySelector<HTMLElement>("[data-cal-scroll]")!;
      expect(scroller.getAttribute("data-slot")).toBe("scroll-area-viewport");
      const script = [...host.querySelectorAll("script")].find((s) => s.textContent?.includes("scrollTop"))!;
      // the viewport is no longer the script's sibling: the ScrollArea's root is
      expect(script.previousElementSibling).not.toBe(scroller);
      runInline(script);
      expect(scroller.scrollTop).toBeGreaterThan(0);
    } finally {
      host.remove();
    }
  });
});
