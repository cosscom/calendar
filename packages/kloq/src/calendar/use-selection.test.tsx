// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useMemo, useSyncExternalStore, type ReactNode } from "react";
import { useSelectionController } from "./use-selection";
import { SettingsProvider } from "./settings-context";
import { InternalStore } from "../lib/calendar-store";
import { createSettings, type KloqConfig } from "../lib/calendar-config";
import { parseInstant, type CalEvent } from "../lib/calendar-types";
import { place, timed, week } from "../test/fixtures";

function mount(events: CalEvent[], config: KloqConfig = {}) {
  const store = new InternalStore(events, false);
  const view = week();
  const g = createSettings(config);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <SettingsProvider value={g}>{children}</SettingsProvider>
  );
  const registry = new Map<string, HTMLElement>();
  // projection derives from the store inside the render, exactly as the app does
  const hook = renderHook(
    () => {
      const live = useSyncExternalStore(store.subscribe.bind(store), store.getSnapshot.bind(store));
      const projected = useMemo(() => place(live).all, [live]);
      return useSelectionController({ store, view, projected, registry });
    },
    { wrapper },
  );
  return { store, hook, sel: () => hook.result.current };
}

const startMs = (store: InternalStore, id: string) =>
  parseInstant(store.get(id as never)!.start);

describe("useSelectionController", () => {
  afterEach(cleanup);

  it("click replaces, ⌘-click toggles, ⇧-click extends by visual order", () => {
    const { sel } = mount([timed("a", 0, 9, 10), timed("b", 1, 9, 10), timed("c", 2, 9, 10)]);
    act(() => sel().click("a", {}));
    expect(sel().ids).toEqual(["a"]);
    expect(sel().lead).toBe("a");
    act(() => sel().click("c", { range: true }));
    expect(sel().ids).toEqual(["a", "b", "c"]);
    act(() => sel().click("b", { toggle: true }));
    expect(sel().ids).toEqual(["a", "c"]);
    expect(sel().has("b")).toBe(false);
    act(() => sel().clear());
    expect(sel().count).toBe(0);
  });

  it("selectAll takes every visible placement; indexOf is 1-based", () => {
    const { sel } = mount([timed("a", 0, 9, 10), timed("b", 1, 9, 10)]);
    act(() => sel().selectAll());
    expect(sel().count).toBe(2);
    expect(sel().indexOf("b")).toBe(2);
    expect(sel().indexOf("zzz")).toBe(0);
  });

  it("nudge shifts every selected event as one batch, in calendar days", () => {
    const { store, sel } = mount([timed("a", 0, 9, 10), timed("b", 1, 9, 10)]);
    const a0 = startMs(store, "a");
    const b0 = startMs(store, "b");
    act(() => sel().selectAll());
    act(() => sel().nudge({ minutes: 15 }));
    expect(startMs(store, "a") - a0).toBe(15 * 60_000);
    expect(startMs(store, "b") - b0).toBe(15 * 60_000);
    act(() => sel().nudge({ days: 1 }));
    expect(new Date(startMs(store, "a")).getDate()).toBe(11);
    expect(new Date(startMs(store, "a")).getHours()).toBe(9);
  });

  it("nudge refuses (rather than clamps) when any member would leave the day window", () => {
    const { store, sel } = mount(
      [timed("a", 0, 9, 10), timed("b", 1, 19, 20)],
      { dayStartHour: 9, dayEndHour: 20 },
    );
    const a0 = startMs(store, "a");
    act(() => sel().selectAll());
    act(() => sel().nudge({ minutes: 15 }));
    expect(startMs(store, "a")).toBe(a0);
  });

  it("readOnly events are selectable but never edited", () => {
    const { store, sel } = mount([timed("ro", 0, 9, 10, { readOnly: true }), timed("rw", 1, 9, 10)]);
    const ro0 = startMs(store, "ro");
    act(() => sel().selectAll());
    act(() => sel().nudge({ minutes: 15 }));
    expect(startMs(store, "ro")).toBe(ro0);
    expect(startMs(store, "rw")).not.toBe(parseInstant(timed("rw", 1, 9, 10).start));
  });

  it("recolor and remove act on the selection", () => {
    const { store, sel } = mount([timed("a", 0, 9, 10), timed("b", 1, 9, 10)]);
    act(() => sel().click("a", {}));
    act(() => sel().recolor("rose"));
    expect(store.get("a" as never)?.color).toBe("rose");
    act(() => sel().remove());
    expect(store.get("a" as never)).toBeUndefined();
    expect(store.get("b" as never)).toBeDefined();
  });

  it("duplicate adds copies and selects them", () => {
    const { store, sel } = mount([timed("a", 0, 9, 10)]);
    act(() => sel().click("a", {}));
    act(() => sel().duplicate());
    expect(store.getSnapshot()).toHaveLength(2);
    expect(sel().count).toBe(1);
    expect(sel().lead).not.toBe("a");
  });

  it("a selection is pruned to what is still visible after a store change", () => {
    const { store, sel } = mount([timed("a", 0, 9, 10), timed("b", 1, 9, 10)]);
    act(() => sel().selectAll());
    act(() => store.remove("a" as never));
    expect(sel().ids).toEqual(["b"]);
  });
});
