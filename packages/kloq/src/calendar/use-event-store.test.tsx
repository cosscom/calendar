// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useEventStore } from "./use-event-store";
import { STORAGE_KEY } from "../lib/calendar-store";
import type { CalEvent } from "../lib/calendar-types";

const seeds: CalEvent[] = [
  {
    id: "a",
    title: "A",
    start: "2026-02-09T09:00:00Z",
    end: "2026-02-09T10:00:00Z",
    color: "blue",
  },
];

const stored = () => {
  const raw = localStorage.getItem(STORAGE_KEY);
  return raw ? (JSON.parse(raw).events[0].title as string) : null;
};

describe("useEventStore — the built-in adapter on unmount", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.runAllTimers();
    vi.useRealTimers();
    localStorage.clear();
  });

  it("writes what is still queued when the calendar unmounts", () => {
    const hook = renderHook(() => useEventStore({ defaultEvents: seeds }));
    act(() => hook.result.current.store.update("a", { title: "typed" }));
    expect(stored()).toBeNull();

    hook.unmount();
    expect(stored()).toBe("typed");
  });

  it("a remount on the same key hydrates the latest, inside the batching window", () => {
    const first = renderHook(() => useEventStore({ defaultEvents: seeds }));
    act(() => first.result.current.store.update("a", { title: "latest" }));
    first.unmount();

    const second = renderHook(() => useEventStore({ defaultEvents: seeds }));
    expect(second.result.current.events[0].title).toBe("latest");
  });

  it("a custom adapter is saved per commit and is not touched on unmount", () => {
    const save = vi.fn();
    const hook = renderHook(() =>
      useEventStore({ defaultEvents: seeds, persistence: { load: () => null, save } }),
    );
    act(() => hook.result.current.store.update("a", { title: "x" }));
    act(() => hook.result.current.store.update("a", { title: "xy" }));
    expect(save).toHaveBeenCalledTimes(2);
    hook.unmount();
    vi.runAllTimers();
    expect(save).toHaveBeenCalledTimes(2);
  });
});
