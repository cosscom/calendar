// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useConflicts } from "./use-conflicts";
import { controlledStore, InternalStore } from "../lib/calendar-store";
import type { CalEvent } from "../lib/calendar-types";
import * as conflicts from "../lib/conflicts";

const at = (id: string, from: string, to: string, extra: Partial<CalEvent> = {}): CalEvent =>
  ({
    id,
    title: id,
    start: `2026-02-09T${from}:00Z`,
    end: `2026-02-09T${to}:00Z`,
    color: "blue",
    attendees: [{ email: "sam@example.com" }],
    ...extra,
  }) as CalEvent;

const seeds = [at("a", "09:00", "10:00"), at("b", "09:30", "10:30"), at("c", "13:00", "14:00")];

describe("useConflicts", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const mount = () => {
    const store = new InternalStore(seeds, false);
    const renders = { n: 0 };
    const hook = renderHook(() => {
      renders.n++;
      return useConflicts(store, "a", "sam@example.com");
    });
    return { store, hook, renders };
  };

  it("finds the overlapping event", () => {
    const { hook } = mount();
    expect(hook.result.current.map((e) => e.id)).toEqual(["b"]);
  });

  it("does not rescan or re-render while the event's text is typed", () => {
    const { store, hook, renders } = mount();
    const scan = vi.spyOn(conflicts, "conflictsFor");
    const before = hook.result.current;
    const rendersBefore = renders.n;
    act(() => {
      for (const title of ["S", "St", "Sta", "Stan"]) store.update("a", { title });
      store.update("a", { description: "notes", location: "Room 4" });
    });
    expect(scan).not.toHaveBeenCalled();
    expect(hook.result.current).toBe(before);
    expect(renders.n).toBe(rendersBefore);
    // the spy does see scans: one that matters is counted
    act(() => store.update("a", { end: "2026-02-09T10:15:00Z" }));
    expect(scan).toHaveBeenCalledTimes(1);
  });

  it("keeps its memory across a controlled calendar's new facade for each list", () => {
    const facade = (events: CalEvent[]) => controlledStore(events, () => {});
    const hook = renderHook(({ store }) => useConflicts(store, "a", "sam@example.com"), {
      initialProps: { store: facade(seeds) },
    });
    const before = hook.result.current;
    const scan = vi.spyOn(conflicts, "conflictsFor");
    const typed = seeds.map((e) => (e.id === "a" ? { ...e, title: "Stand-up" } : e));
    hook.rerender({ store: facade(typed) });
    expect(scan).not.toHaveBeenCalled();
    expect(hook.result.current).toBe(before);
    const moved = typed.map((e) => (e.id === "b" ? { ...e, start: "2026-02-09T15:00:00Z", end: "2026-02-09T16:00:00Z" } : e));
    hook.rerender({ store: facade(moved) });
    expect(scan).toHaveBeenCalledTimes(1);
    expect(hook.result.current).toEqual([]);
  });

  it("rescans when the event moves, and when another event changes", () => {
    const { store, hook } = mount();
    act(() => store.update("a", { start: "2026-02-09T13:30:00Z", end: "2026-02-09T14:30:00Z" }));
    expect(hook.result.current.map((e) => e.id)).toEqual(["c"]);
    act(() => store.update("c", { start: "2026-02-09T16:00:00Z", end: "2026-02-09T17:00:00Z" }));
    expect(hook.result.current).toEqual([]);
  });

  it("rescans when guests change, since a conflict needs a shared guest", () => {
    const { store, hook } = mount();
    act(() => store.update("a", { attendees: [{ email: "someone-else@example.com" }] }));
    expect(hook.result.current).toEqual([]);
  });

  it("is empty once the event is gone", () => {
    const { store, hook } = mount();
    act(() => store.remove("a"));
    expect(hook.result.current).toEqual([]);
  });
  it("honors the lane scope of its own store and no other", () => {
    const room = (e: CalEvent) => (e as unknown as { resourceId?: string }).resourceId;
    const sameRoom = (x: CalEvent, y: CalEvent) => room(x) === room(y);
    const booked = [
      at("a", "09:00", "10:00", { resourceId: "sunroom" } as Partial<CalEvent>),
      at("b", "09:30", "10:30", { resourceId: "boardroom" } as Partial<CalEvent>),
      at("c", "09:15", "09:45", { resourceId: "sunroom" } as Partial<CalEvent>),
    ];
    const timeline = new InternalStore(booked, false);
    const calendar = new InternalStore(booked, false);
    const off = conflicts.registerConflictScope(timeline, sameRoom);
    const onTimeline = renderHook(() => useConflicts(timeline, "a", "sam@example.com"));
    const onCalendar = renderHook(() => useConflicts(calendar, "a", "sam@example.com"));
    expect(onTimeline.result.current.map((e) => e.id)).toEqual(["c"]);
    expect(onCalendar.result.current.map((e) => e.id)).toEqual(["c", "b"]);

    // the timeline unmounts: its store goes back to plain overlap, the calendar never moved
    off();
    onTimeline.rerender();
    onCalendar.rerender();
    expect(onTimeline.result.current.map((e) => e.id)).toEqual(["c", "b"]);
    expect(onCalendar.result.current.map((e) => e.id)).toEqual(["c", "b"]);
  });
});
