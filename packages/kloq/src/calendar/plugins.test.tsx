// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { ALL_PLUGINS, DEFAULT_COMPONENTS, Kloq } from "../kloq";
import { monthView } from "../month";
import type { CalEvent } from "../lib/calendar-types";
import { ANCHOR, keydown, timed } from "../test/fixtures";
import { CalendarApp, type KloqProps } from "./calendar-app";
import { useKloq } from "./chrome-context";
import { resolvePlugins, type KloqPlugin } from "./plugin";
import { CORE_COMPONENTS } from "./slots";

/** The core with only the plugins a test names: what a registry consumer who installed `core` gets. */
function mountCore(events: CalEvent[], extra: KloqProps = {}) {
  const r = render(
    <div style={{ height: 800 }}>
      <CalendarApp events={events} view="week" date={ANCHOR} persistence={false} {...extra} />
    </div>,
  );
  const root = r.container.querySelector<HTMLElement>("[data-kloq-root]")!;
  act(() => {
    root.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
  });
  return { ...r, root };
}

const liveHeaders = (container: HTMLElement) =>
  container.querySelectorAll("[data-kloq-live-page] [data-cal-day-header]").length;

describe("the core without plugins", () => {
  afterEach(cleanup);

  it("draws the time grid and its events", () => {
    const { container } = mountCore([timed("a", 2, 9, 10)]);
    expect(liveHeaders(container)).toBe(7);
    expect(container.querySelector('[data-cal-event="a"]')).not.toBeNull();
  });

  it("opens no panel on Enter: there is no EventPanel to mount", () => {
    const { root } = mountCore([timed("a", 2, 9, 10)]);
    act(() => void keydown(root, "ArrowDown"));
    act(() => void keydown(root, "Enter"));
    expect(document.querySelector("[data-event-panel]")).toBeNull();
  });

  it("falls back to the week when asked for a view no plugin draws", () => {
    const { container } = mountCore([timed("a", 2, 9, 10)], { view: "month" });
    expect(container.querySelector('[role="table"]')).toBeNull();
    expect(liveHeaders(container)).toBe(7);
  });

  it("draws that view once its plugin is mounted", () => {
    const { container } = mountCore([timed("a", 2, 9, 10)], { view: "month", plugins: [monthView] });
    expect(container.querySelector('[role="table"]')).not.toBeNull();
    expect(liveHeaders(container)).toBe(0);
  });

  it("tells chrome which views exist", () => {
    let has: ((view: "month" | "year" | "week") => boolean) | undefined;
    function Probe() {
      has = useKloq().hasView;
      return null;
    }
    mountCore([], { plugins: [monthView], children: <Probe /> });
    expect(has?.("week")).toBe(true);
    expect(has?.("month")).toBe(true);
    expect(has?.("year")).toBe(false);
  });

  it("mounts a plugin's overlay inside the root and its provider around the calendar", () => {
    const probe: KloqPlugin = {
      name: "probe",
      Provider: ({ children }) => <div data-probe-provider>{children}</div>,
      Overlay: () => <div data-probe-overlay />,
    };
    const { container, root } = mountCore([], { plugins: [probe] });
    expect(root.querySelector("[data-probe-overlay]")).not.toBeNull();
    expect(container.querySelector("[data-probe-provider] [data-kloq-root]")).toBe(root);
  });
});

describe("plugin resolution", () => {
  it("lets a later plugin replace an earlier one of the same name", () => {
    const a: KloqPlugin = { name: "x" };
    const b: KloqPlugin = { name: "x" };
    const other: KloqPlugin = { name: "y" };
    expect(resolvePlugins([a, other, b])).toEqual([b, other]);
    const untouched = [a, other];
    expect(resolvePlugins(untouched)).toBe(untouched);
  });
});

describe("the preset", () => {
  afterEach(cleanup);

  const mountAll = (view: KloqProps["view"]) => {
    const r = render(
      <div style={{ height: 800 }}>
        <Kloq events={[timed("a", 2, 9, 10)]} view={view} date={ANCHOR} persistence={false} />
      </div>,
    );
    const root = r.container.querySelector<HTMLElement>("[data-kloq-root]")!;
    act(() => {
      root.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    });
    return { ...r, root };
  };

  it("draws the month view", () => {
    const { container } = mountAll("month");
    expect(container.querySelector('[role="table"]')).not.toBeNull();
  });

  it("opens the event panel on Enter", () => {
    const { root } = mountAll("week");
    act(() => void keydown(root, "ArrowDown"));
    act(() => void keydown(root, "Enter"));
    expect(document.querySelector("[data-event-panel]")).not.toBeNull();
  });

  it("fills every slot, the optional ones included", () => {
    for (const key of Object.keys(CORE_COMPONENTS)) expect(DEFAULT_COMPONENTS).toHaveProperty(key);
    expect(DEFAULT_COMPONENTS.EventPanel).toBeTypeOf("function");
    expect(DEFAULT_COMPONENTS.TimelineBlock).toBeDefined();
    // the coss pill and the menu-opening host replace the core's plain ones
    expect(DEFAULT_COMPONENTS.JumpToNow).not.toBe(CORE_COMPONENTS.JumpToNow);
    expect(DEFAULT_COMPONENTS.MenuHost).not.toBe(CORE_COMPONENTS.MenuHost);
  });

  it("has a unique name per plugin", () => {
    const names = ALL_PLUGINS.map((plugin) => plugin.name);
    expect(new Set(names).size).toBe(names.length);
  });
});
