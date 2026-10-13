// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useHistory } from "./use-history";
import { InternalStore } from "../lib/calendar-store";
import type { CalEvent } from "../lib/calendar-types";

const seeds: CalEvent[] = [
  {
    id: "a",
    title: "A",
    start: "2026-02-09T09:00:00Z",
    end: "2026-02-09T10:00:00Z",
    color: "blue",
  },
  {
    id: "b",
    title: "B",
    start: "2026-02-10T09:00:00Z",
    end: "2026-02-10T10:00:00Z",
    color: "blue",
  },
];

function mount() {
  const store = new InternalStore(seeds, false);
  const hook = renderHook(() => useHistory(store, new Map()));
  const type = (text: string, field: "title" | "location" = "title", id = "a") => {
    const base = String(store.get(id)![field] ?? "");
    for (let i = 1; i <= text.length; i++) {
      store.update(id, { [field]: base + text.slice(0, i) });
      vi.advanceTimersByTime(80);
    }
  };
  return {
    store,
    type,
    title: (id = "a") => store.get(id)!.title,
    undo: () => act(() => hook.result.current.undo()),
    redo: () => act(() => hook.result.current.redo()),
  };
}

describe("useHistory", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("undoes a typed run in one step and redoes it whole", () => {
    const h = mount();
    h.type("hello");
    expect(h.title()).toBe("Ahello");

    h.undo();
    expect(h.store.getSnapshot()).toBe(seeds);

    h.redo();
    expect(h.title()).toBe("Ahello");
    h.undo();
    h.undo();
    expect(h.title()).toBe("A");
  });

  it("splits a run at a pause longer than the window", () => {
    const h = mount();
    h.type("ab");
    vi.advanceTimersByTime(1001);
    h.type("cd");

    h.undo();
    expect(h.title()).toBe("Aab");
    h.undo();
    expect(h.title()).toBe("A");
  });

  it("measures the window from the last keystroke, not the first", () => {
    const h = mount();
    for (const ch of "abc") {
      h.type(ch);
      vi.advanceTimersByTime(700);
    }
    h.undo();
    expect(h.title()).toBe("A");
  });

  it("keeps different fields and different events apart", () => {
    const h = mount();
    h.type("x");
    h.type("Room 4", "location");
    h.type("y", "title", "b");

    h.undo();
    expect(h.title("b")).toBe("B");
    expect(h.store.get("a")!.location).toBe("Room 4");
    h.undo();
    expect(h.store.get("a")!.location).toBeUndefined();
    expect(h.title()).toBe("Ax");
    h.undo();
    expect(h.title()).toBe("A");
  });

  it("never merges time changes, even back to back", () => {
    const h = mount();
    h.store.update("a", { start: "2026-02-09T11:00:00Z", end: "2026-02-09T12:00:00Z" });
    h.store.update("a", { start: "2026-02-09T13:00:00Z", end: "2026-02-09T14:00:00Z" });

    h.undo();
    expect(h.store.get("a")!.start).toBe("2026-02-09T11:00:00Z");
    h.undo();
    expect(h.store.get("a")!.start).toBe("2026-02-09T09:00:00Z");
  });

  it("never merges other fields, mixed patches, adds, removes or batches", () => {
    const h = mount();
    h.store.update("a", { color: "rose" });
    h.store.update("a", { color: "amber" });
    h.store.update("a", { title: "T", color: "blue" });
    h.store.update("a", { title: "TT", color: "blue" });
    h.store.batch([{ type: "update", id: "a", patch: { title: "one" } }]);
    h.store.batch([{ type: "update", id: "a", patch: { title: "two" } }]);
    h.store.add({ ...seeds[0], id: "c" });
    h.store.remove("c");

    h.undo();
    expect(h.store.get("c")).toBeDefined();
    h.undo();
    expect(h.store.get("c")).toBeUndefined();
    h.undo();
    expect(h.title()).toBe("one");
    h.undo();
    expect(h.title()).toBe("TT");
    h.undo();
    expect(h.title()).toBe("T");
    h.undo();
    expect(h.store.get("a")!.color).toBe("amber");
    h.undo();
    expect(h.store.get("a")!.color).toBe("rose");
    h.undo();
    expect(h.store.getSnapshot()).toBe(seeds);
  });

  it("a non-text change between keystrokes breaks the run", () => {
    const h = mount();
    h.type("ab");
    h.store.update("a", { color: "rose" });
    h.type("cd");

    h.undo();
    expect(h.title()).toBe("Aab");
    expect(h.store.get("a")!.color).toBe("rose");
    h.undo();
    expect(h.store.get("a")!.color).toBe("blue");
    h.undo();
    expect(h.title()).toBe("A");
  });

  it("undo and redo break the run: the next keystroke is its own step", () => {
    const h = mount();
    h.type("abc");
    h.undo();
    h.type("x");
    expect(h.title()).toBe("Ax");
    h.redo(); // typing cleared the redo stack
    expect(h.title()).toBe("Ax");

    h.type("y");
    h.undo();
    h.redo();
    h.type("z");
    expect(h.title()).toBe("Axyz");
    h.undo();
    expect(h.title()).toBe("Axy");
    h.undo();
    expect(h.title()).toBe("A");
  });

  it("merged keystrokes don't count against the cap", () => {
    const h = mount();
    h.store.update("a", { color: "rose" });
    h.type("x".repeat(150));
    h.undo();
    h.undo();
    expect(h.store.getSnapshot()).toBe(seeds);
  });
});
