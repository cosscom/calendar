// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, cleanup } from "@testing-library/react";
import type { ReactNode } from "react";
import { useCalendarKeys } from "./use-calendar-keys";
import { SettingsProvider } from "./settings-context";
import { createSettings, type KloqConfig } from "../lib/calendar-config";
import { getDensityState, resetDensityStore } from "../lib/density";
import { keydown, place, timed, week } from "../test/fixtures";
import type { CalEvent } from "../lib/calendar-types";

function mount(
  events: CalEvent[],
  selectedId: string | null,
  config: KloqConfig = {},
  bounds?: { dayStartMin?: number; dayEndMin?: number },
  globalShortcuts = false,
  commandPalette?: boolean,
) {
  const root = document.createElement("div");
  const focusable = document.createElement("button");
  root.appendChild(focusable);
  document.body.appendChild(root);
  focusable.focus();

  const view = week();
  const projected = place(events, bounds).all;
  const opts = {
    rootRef: { current: root },
    globalShortcuts,
    commandPalette,
    projected,
    view,
    selectedId,
    registry: new Map<string, HTMLElement>(),
    select: vi.fn(),
    panelOpen: false,
    openPanel: vi.fn(),
    clearSelection: vi.fn(),
    updateEvent: vi.fn(),
    quickCreate: vi.fn(),
    undo: vi.fn(),
    redo: vi.fn(),
    openCommand: vi.fn(),
    openShortcuts: vi.fn(),
    stepRange: vi.fn(),
    goToday: vi.fn(),
    switchView: vi.fn(),
  };
  const g = createSettings(config);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <SettingsProvider value={g}>{children}</SettingsProvider>
  );
  renderHook(() => useCalendarKeys(opts), { wrapper });
  return { opts, focusable, root, projected };
}

const patchOf = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.at(-1)?.[1];

describe("useCalendarKeys — ⌥ nudges", () => {
  beforeEach(() => resetDensityStore());
  afterEach(() => {
    cleanup();
    document.body.innerHTML = "";
  });

  it("⌥↓ moves the block by one snap step, keeping its duration", () => {
    const { opts, focusable } = mount([timed("a", 2, 9, 10)], "a");
    keydown(focusable, "ArrowDown", { altKey: true });
    expect(patchOf(opts.updateEvent)).toEqual({ startMin: 555, endMin: 615 });
  });

  it("⌥⇧↓ grows from the end; ⌥⇧⌘↓ shrinks from the start", () => {
    const { opts, focusable } = mount([timed("a", 2, 9, 10)], "a");
    keydown(focusable, "ArrowDown", { altKey: true, shiftKey: true });
    expect(patchOf(opts.updateEvent)).toEqual({ endMin: 615 });
    keydown(focusable, "ArrowDown", { altKey: true, shiftKey: true, metaKey: true });
    expect(patchOf(opts.updateEvent)).toEqual({ startMin: 555 });
  });

  it("an edge never crosses the other edge closer than minEventMinutes", () => {
    const short = { id: "s", title: "s", start: "2026-08-12T09:00:00", end: "2026-08-12T09:15:00" } as CalEvent;
    const m = mount([short], "s", { minEventMinutes: 15 });
    keydown(m.focusable, "ArrowUp", { altKey: true, shiftKey: true });
    expect(patchOf(m.opts.updateEvent)).toEqual({ endMin: 555 });
    keydown(m.focusable, "ArrowDown", { altKey: true, shiftKey: true, metaKey: true });
    expect(patchOf(m.opts.updateEvent)).toEqual({ startMin: 540 });
  });

  it("a windowed grid clamps at its edges; a full-day grid lets a nudge cross midnight", () => {
    const windowed = mount([timed("a", 2, 9, 10)], "a", { dayStartHour: 9, dayEndHour: 20 }, { dayStartMin: 540, dayEndMin: 1200 });
    keydown(windowed.focusable, "ArrowUp", { altKey: true });
    expect(patchOf(windowed.opts.updateEvent)).toEqual({ startMin: 540, endMin: 600 });

    cleanup();
    document.body.innerHTML = "";
    const full = mount([timed("a", 2, 0, 1)], "a");
    keydown(full.focusable, "ArrowUp", { altKey: true });
    expect(patchOf(full.opts.updateEvent)).toEqual({ startMin: -15, endMin: 45 });
  });

  it("⌥→ moves a column and clamps at the last one", () => {
    const { opts, focusable } = mount([timed("a", 6, 9, 10)], "a");
    keydown(focusable, "ArrowRight", { altKey: true });
    expect(patchOf(opts.updateEvent)).toEqual({ dayIndex: 6 });
    keydown(focusable, "ArrowLeft", { altKey: true });
    expect(patchOf(opts.updateEvent)).toEqual({ dayIndex: 5 });
  });

  it("a cross-midnight segment has no day edges at all", () => {
    const e: CalEvent = { id: "x", title: "x", start: "2026-08-12T23:00:00", end: "2026-08-13T01:00:00" } as CalEvent;
    const { opts, focusable, projected } = mount([e], projected0(e));
    expect(projected.some((p) => p.segment.n > 1)).toBe(true);
    keydown(focusable, "ArrowDown", { altKey: true, shiftKey: true });
    // the first segment ends at 1440; growing it must not clamp
    expect(patchOf(opts.updateEvent)).toEqual({ endMin: 1455 });
  });
});

function projected0(e: CalEvent): string {
  return place([e]).all[0].id;
}

describe("useCalendarKeys — everything else", () => {
  afterEach(() => {
    cleanup();
    document.body.innerHTML = "";
    resetDensityStore();
  });

  it("digits 1–5 recolour the selection", () => {
    const { opts, focusable } = mount([timed("a", 2, 9, 10)], "a");
    keydown(focusable, "3");
    expect(patchOf(opts.updateEvent)).toEqual({ color: expect.any(String) });
  });

  it("Enter opens the panel; Escape clears when no panel is open", () => {
    const { opts, focusable } = mount([timed("a", 2, 9, 10)], "a");
    keydown(focusable, "Enter");
    expect(opts.openPanel).toHaveBeenCalledWith("a");
    keydown(focusable, "Escape");
    expect(opts.clearSelection).toHaveBeenCalledTimes(1);
  });

  it("⌘Z / ⇧⌘Z undo and redo", () => {
    const { opts, focusable } = mount([], null);
    keydown(focusable, "z", { metaKey: true });
    keydown(focusable, "z", { metaKey: true, shiftKey: true });
    expect(opts.undo).toHaveBeenCalledTimes(1);
    expect(opts.redo).toHaveBeenCalledTimes(1);
  });

  it("plain ↓ with nothing selected picks the first timed event of today, else the first overall", () => {
    const { opts, focusable } = mount([timed("late", 4, 15, 16), timed("early", 1, 8, 9)], null);
    keydown(focusable, "ArrowDown");
    expect(opts.select).toHaveBeenCalledWith("early");
  });

  it("plain ←/→ with nothing selected step the range", () => {
    const { opts, focusable } = mount([], null);
    keydown(focusable, "ArrowRight");
    expect(opts.stepRange).toHaveBeenCalledWith(1);
  });

  it("↓ from a selected event walks to the next one in the column", () => {
    const { opts, focusable } = mount([timed("a", 2, 9, 10), timed("b", 2, 11, 12)], "a");
    keydown(focusable, "ArrowDown");
    expect(opts.select).toHaveBeenCalledWith("b");
  });

  it("does nothing when focus is outside the root and no pointer landed inside", () => {
    const { opts } = mount([timed("a", 2, 9, 10)], "a");
    const outside = document.createElement("button");
    document.body.appendChild(outside);
    outside.focus();
    keydown(outside, "ArrowDown", { altKey: true });
    keydown(outside, "z", { metaKey: true });
    expect(opts.updateEvent).not.toHaveBeenCalled();
    expect(opts.undo).not.toHaveBeenCalled();
  });

  it("⌘K toggles the palette and claims the key", () => {
    const { opts, focusable } = mount([], null);
    const e = keydown(focusable, "k", { metaKey: true });
    expect(opts.openCommand).toHaveBeenCalledTimes(1);
    expect(e.defaultPrevented).toBe(true);
  });

  it("commandPalette: false leaves ⌘K entirely alone", () => {
    const { opts, focusable } = mount([], null, {}, undefined, false, false);
    const e = keydown(focusable, "k", { metaKey: true });
    expect(opts.openCommand).not.toHaveBeenCalled();
    expect(e.defaultPrevented).toBe(false);
  });

  it("⌘Z still fires from outside with globalShortcuts", () => {
    const m = mount([], null, {}, undefined, true);
    const outside = document.createElement("button");
    document.body.appendChild(outside);
    outside.focus();
    keydown(outside, "z", { metaKey: true });
    expect(m.opts.undo).toHaveBeenCalledTimes(1);
  });

  it("⇧⌘. / ⇧⌘, / ⇧⌘0 drive the zoom store", () => {
    const { focusable } = mount([], null);
    const base = getDensityState().zoom;
    keydown(focusable, ".", { metaKey: true, shiftKey: true });
    expect(getDensityState().zoom).toBe(base + 1);
    keydown(focusable, ",", { metaKey: true, shiftKey: true });
    keydown(focusable, ",", { metaKey: true, shiftKey: true });
    expect(getDensityState().zoom).toBe(base - 1);
    keydown(focusable, "0", { metaKey: true, shiftKey: true });
    expect(getDensityState().zoom).toBe(base);
  });

  it("ignores keys while typing in an input", () => {
    const { opts, root } = mount([timed("a", 2, 9, 10)], "a");
    const input = document.createElement("input");
    root.appendChild(input);
    input.focus();
    keydown(input, "ArrowDown", { altKey: true });
    keydown(input, "3");
    expect(opts.updateEvent).not.toHaveBeenCalled();
  });
});
