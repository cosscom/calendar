// @vitest-environment jsdom
import type React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { TimelineApp } from "./timeline-app";
import { GUTTER_WIDTH } from "./timeline-grid";
import { SettingsProvider } from "../calendar/settings-context";
import { StoreProvider } from "../calendar/store-context";
import { RecurrenceScopeProvider } from "../calendar/use-recurrence-scope";
import { CORE_COMPONENTS, SlotsProvider } from "../calendar/slots";
import { InternalStore } from "../lib/calendar-store";
import { createSettings, type KloqConfig } from "../lib/calendar-config";
import { byResourceId, type Lane } from "../lib/lane";
import { parseInstant } from "../lib/instant";
import { resolveWindow } from "../lib/timeline-window";
import type { CalEvent } from "../lib/event-types";

function rect(partial: Partial<DOMRect>): DOMRect {
  return { x: 0, y: 0, width: 0, height: 0, top: 0, right: 0, bottom: 0, left: 0, toJSON: () => ({}), ...partial };
}

const LANES: Lane[] = [{ id: "room-a", label: "Room A" }];
const WINDOW = resolveWindow({
  start: new Date(2026, 8, 1, 8, 0),
  end: new Date(2026, 8, 1, 18, 0),
  slotMinutes: 30,
  pxPerSlot: 40,
});

/** A fresh registry per mount, standing in for the shell's own `registry`/`registerNode` (`calendar-app.tsx:639,733`). */
function makeRegistry() {
  const registry = new Map<string, HTMLElement>();
  const registerNode = (id: string, node: HTMLElement | null) => {
    if (node) registry.set(id, node);
    else registry.delete(id);
  };
  return { registry, registerNode };
}

function mount(
  onSelect = vi.fn(),
  events: CalEvent[] = [],
  overrides: Partial<React.ComponentProps<typeof TimelineApp>> = {},
  withScope = false,
  config: KloqConfig = {},
) {
  const store = new InternalStore(events, false);
  const g = createSettings(config);
  const { registry, registerNode } = makeRegistry();
  const timeline = (
    <TimelineApp
      lanes={LANES}
      adapter={byResourceId()}
      window={WINDOW}
      selectedId={null}
      onSelect={onSelect}
      registerNode={registerNode}
      {...overrides}
    />
  );
  const utils = render(
    <SettingsProvider value={g}>
      <StoreProvider value={store}>
        {withScope ? <RecurrenceScopeProvider>{timeline}</RecurrenceScopeProvider> : timeline}
      </StoreProvider>
    </SettingsProvider>,
  );
  return { store, onSelect, registry, ...utils };
}

describe("TimelineApp — recurring drag scope", () => {
  afterEach(cleanup);

  it("asks before changing a recurring bar, then detaches only the chosen occurrence", async () => {
    const master = {
      id: "repeat",
      title: "Repeat",
      rrule: "FREQ=DAILY;COUNT=3",
      start: new Date(2026, 7, 31, 9).toISOString(),
      end: new Date(2026, 7, 31, 9, 30).toISOString(),
      resourceId: "room-a",
    } as CalEvent;
    const { container, store } = mount(vi.fn(), [master], {}, true);
    const canvas = container.querySelector('[data-slot="timeline-canvas"]') as HTMLElement;
    const row = container.querySelector('[data-slot="timeline-row"]') as HTMLElement;
    const bar = container.querySelector('[data-cal-event^="repeat#"]') as HTMLElement;
    expect(bar).toBeTruthy();
    canvas.getBoundingClientRect = () => rect({ top: 0, bottom: 48, left: 0, right: 960, width: 960, height: 48 });
    row.getBoundingClientRect = () => rect({ top: 0, bottom: 48, left: GUTTER_WIDTH, right: 960, width: 800, height: 48 });
    bar.getBoundingClientRect = () => rect({ top: 0, bottom: 30, left: GUTTER_WIDTH + 80, right: GUTTER_WIDTH + 120, width: 40, height: 30 });

    const downX = GUTTER_WIDTH + 100;
    act(() => bar.dispatchEvent(Object.assign(new Event("pointerdown", { bubbles: true }), {
      button: 0, ctrlKey: false, clientX: downX, clientY: 10, pointerId: 7, pointerType: "mouse",
    })));
    act(() => window.dispatchEvent(Object.assign(new Event("pointermove"), {
      pointerId: 7, clientX: downX + 80, clientY: 10,
    })));
    act(() => window.dispatchEvent(Object.assign(new Event("pointerup"), { pointerId: 7 })));

    expect(screen.getByText("Edit recurring event")).toBeTruthy();
    expect(store.getSnapshot()).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Change this event" }));
    await vi.waitFor(() => expect(store.getSnapshot()).toHaveLength(2));
    expect(store.get("repeat")?.exdates?.map(parseInstant)).toContain(new Date(2026, 8, 1, 9).getTime());
    const detached = store.getSnapshot().find((event) => event.id !== "repeat")!;
    expect(detached.rrule).toBeUndefined();
    expect(parseInstant(detached.start)).toBe(new Date(2026, 8, 1, 10).getTime());
  });
});

describe("TimelineApp — create commits through the store", () => {
  afterEach(cleanup);

  it("commits a new event on the right lane with the right instants", () => {
    const { container, store } = mount();

    const canvasEl = container.querySelector('[data-slot="timeline-canvas"]') as HTMLElement;
    const rowEl = container.querySelector('[data-slot="timeline-row"]') as HTMLElement;
    expect(canvasEl).toBeTruthy();
    expect(rowEl).toBeTruthy();

    // one lane; the exact row height doesn't matter here (this test drives
    // the horizontal/time math only, and a single lane resolves to laneIndex
    // 0 regardless of its bounds) — ROW_HEIGHT itself now derives from
    // densityTokens rather than being a fixed 48px. The row starts
    // GUTTER_WIDTH (160px) into the canvas, same as the real layout (gutter +
    // row as flex siblings).
    canvasEl.getBoundingClientRect = () => rect({ top: 0, bottom: 48, left: 0, right: 960 });
    rowEl.getBoundingClientRect = () => rect({ top: 0, bottom: 48, left: GUTTER_WIDTH, right: 960 });

    // window starts 8:00; 40px per 30-min slot = 80px/hour.
    // clientX 240 = trackLeft(160) + 80px = 60 min in = 9:00.
    // clientX 320 = trackLeft(160) + 160px = 120 min in = 10:00.
    act(() => {
      canvasEl.dispatchEvent(
        Object.assign(new Event("pointerdown", { bubbles: true }), {
          button: 0,
          ctrlKey: false,
          clientX: GUTTER_WIDTH + 80,
          clientY: 10,
          pointerId: 1,
        }),
      );
    });
    act(() => {
      window.dispatchEvent(
        Object.assign(new Event("pointermove"), { pointerId: 1, clientX: GUTTER_WIDTH + 160, clientY: 10 }),
      );
    });
    act(() => {
      window.dispatchEvent(Object.assign(new Event("pointerup"), { pointerId: 1 }));
    });

    const events = store.getSnapshot();
    expect(events).toHaveLength(1);
    const ev = events[0] as unknown as { resourceId?: string; start: string; end: string };
    expect(ev.resourceId).toBe("room-a");
    expect(parseInstant(ev.start)).toBe(new Date(2026, 8, 1, 9, 0).getTime());
    expect(parseInstant(ev.end)).toBe(new Date(2026, 8, 1, 10, 0).getTime());
  });
});

describe("TimelineApp — slot overrides are honoured", () => {
  afterEach(cleanup);

  it("reads TimelineHeader through the slots context", () => {
    render(
      <SlotsProvider
        value={{ ...CORE_COMPONENTS, TimelineHeader: () => <div data-testid="custom-header" /> }}
      >
        <SettingsProvider value={createSettings({})}>
          <StoreProvider value={new InternalStore([], false)}>
            <TimelineApp
              lanes={LANES}
              adapter={byResourceId()}
              window={WINDOW}
              selectedId={null}
              registerNode={() => {}}
            />
          </StoreProvider>
        </SettingsProvider>
      </SlotsProvider>,
    );
    expect(screen.getByTestId("custom-header")).toBeTruthy();
    expect(document.querySelector('[data-slot="timeline-header"]')).toBeNull();
  });

  it("reads TimelineRow through the slots context", () => {
    render(
      <SlotsProvider
        value={{
          ...CORE_COMPONENTS,
          TimelineRow: ({ lane }) => <div data-testid="custom-row">{lane.label}</div>,
        }}
      >
        <SettingsProvider value={createSettings({})}>
          <StoreProvider value={new InternalStore([], false)}>
            <TimelineApp
              lanes={LANES}
              adapter={byResourceId()}
              window={WINDOW}
              selectedId={null}
              registerNode={() => {}}
            />
          </StoreProvider>
        </SettingsProvider>
      </SlotsProvider>,
    );
    expect(screen.getByTestId("custom-row")).toBeTruthy();
    expect(document.querySelector('[data-slot="timeline-row"]')).toBeNull();
  });
});

describe("TimelineApp — shares the caller's node registry (not a private one)", () => {
  afterEach(cleanup);

  /**
   * Regression guard: a private `Map` inside `TimelineApp` left the shell's
   * own registry blind to timeline bars, so `getAnchor` (`calendar-app.tsx:1227`,
   * `nodeFor(registry, id)`) always resolved to `null` and the event panel
   * opened pinned at (0, 0) instead of beside the clicked bar. Asserting the
   * bar's node lands in the CALLER-supplied registry — the same one
   * `getAnchor` reads — is the precise thing that broke.
   */
  it("registers a rendered bar's node into the registry passed in via registerNode", () => {
    const event = {
      id: "e1",
      title: "Standup",
      start: "2026-09-01T09:00:00",
      end: "2026-09-01T09:30:00",
      resourceId: "room-a",
    } as unknown as CalEvent;

    const { registry, container } = mount(vi.fn(), [event]);

    const barEl = container.querySelector('[data-cal-event="e1"]') as HTMLElement | null;
    expect(barEl).toBeTruthy();

    // this is exactly what `getAnchor(id) => nodeFor(registry, id) ?? null` reads
    expect(registry.get("e1")).toBe(barEl);
  });
});

describe("TimelineApp — workingHours reaches the row (task 15B)", () => {
  afterEach(cleanup);

  /**
   * Regression guard: `calendar-app.tsx` never passed `workingHours` to
   * `TimelineApp`, so the prop always fell back to the 9–17 default —
   * `<Kloq workingHours={false}>` still tinted the timeline. Before this
   * fix, `workingHours` had no effect on what `TimelineApp` rendered from
   * the outside in; this asserts the shell's value actually lands.
   */
  it("workingHours={false} renders no off-hours tint", () => {
    const { container } = mount(vi.fn(), [], { workingHours: false });
    expect(container.querySelectorAll(".cal-offhours")).toHaveLength(0);
  });

  it("the default 9–17 window shades before 9am and after 5pm", () => {
    const { container } = mount(vi.fn(), []); // WINDOW is 8:00–18:00
    expect(container.querySelectorAll(".cal-offhours").length).toBeGreaterThan(0);
  });

  it("a custom range is honoured: hours matching the window exactly shade nothing", () => {
    const { container } = mount(vi.fn(), [], { workingHours: { start: 8, end: 18 } });
    expect(container.querySelectorAll(".cal-offhours")).toHaveLength(0);
  });
});

describe("TimelineApp — rovingId reaches the bar (task 15B)", () => {
  afterEach(cleanup);

  const EVENTS: CalEvent[] = [
    {
      id: "e1",
      title: "Standup",
      start: "2026-09-01T09:00:00",
      end: "2026-09-01T09:30:00",
      resourceId: "room-a",
    } as unknown as CalEvent,
    {
      id: "e2",
      title: "Sync",
      start: "2026-09-01T11:00:00",
      end: "2026-09-01T11:30:00",
      resourceId: "room-a",
    } as unknown as CalEvent,
  ];

  /**
   * Regression guard: `TimelineGrid`/`TimelineRow`/`TimelineBlock` already
   * accepted `rovingId` and called `rovingTab()`, but `TimelineApp` never
   * received the shell's own value (`calendar-app.tsx:705`) — it computed
   * its own local fallback instead. Passing the shell's `rovingId` in must
   * actually change which bar gets `tabIndex={0}`.
   */
  it("the shell's rovingId — not the local first-bar fallback — gets tabIndex={0}", () => {
    const { container } = mount(vi.fn(), EVENTS, { rovingId: "e2" });
    const e1 = container.querySelector('[data-cal-event="e1"]') as HTMLElement;
    const e2 = container.querySelector('[data-cal-event="e2"]') as HTMLElement;
    expect(e2.tabIndex).toBe(0);
    expect(e1.tabIndex).toBe(-1);
  });
});

describe("TimelineApp — double-click creates a booking (task 15B)", () => {
  afterEach(cleanup);

  function rect(partial: Partial<DOMRect>): DOMRect {
    return { x: 0, y: 0, width: 0, height: 0, top: 0, right: 0, bottom: 0, left: 0, toJSON: () => ({}), ...partial };
  }

  /**
   * Regression guard: the calendar passes `onCanvasDoubleClick` to
   * `WeekGrid`; nothing wired an equivalent for the timeline, so
   * double-clicking empty track did nothing. This is the lane-appropriate
   * version: resolve the lane via `[data-slot="timeline-row"]`, the minute
   * via the horizontal axis, and commit through the SAME `commitCreate`
   * the drag engine uses.
   */
  it("creates a default-duration booking on the lane and slot double-clicked", () => {
    const { container, store } = mount();
    const rowEl = container.querySelector('[data-slot="timeline-row"]') as HTMLElement;
    rowEl.getBoundingClientRect = () => rect({ top: 0, bottom: 48, left: GUTTER_WIDTH, right: 960 });

    // window starts 8:00; 40px per 30-min slot = 80px/hour. clientX 240 =
    // trackLeft(160) + 80px = 60 min in = 9:00.
    fireEvent.doubleClick(rowEl, { clientX: GUTTER_WIDTH + 80, clientY: 10 });

    const events = store.getSnapshot();
    expect(events).toHaveLength(1);
    const ev = events[0] as unknown as { resourceId?: string; start: string; end: string };
    expect(ev.resourceId).toBe("room-a");
    expect(parseInstant(ev.start)).toBe(new Date(2026, 8, 1, 9, 0).getTime());
    // default duration is 30 minutes, same as the calendar's own quick-create
    expect(parseInstant(ev.end)).toBe(new Date(2026, 8, 1, 9, 30).getTime());
  });

  it("is as long as `defaultEventMinutes`", () => {
    const { container, store } = mount(vi.fn(), [], {}, false, { defaultEventMinutes: 60 });
    const rowEl = container.querySelector('[data-slot="timeline-row"]') as HTMLElement;
    rowEl.getBoundingClientRect = () => rect({ top: 0, bottom: 48, left: GUTTER_WIDTH, right: 960 });

    fireEvent.doubleClick(rowEl, { clientX: GUTTER_WIDTH + 80, clientY: 10 });

    const ev = store.getSnapshot()[0] as unknown as { start: string; end: string };
    expect(parseInstant(ev.end) - parseInstant(ev.start)).toBe(60 * 60_000);
  });

  it("creates nothing when the calendar is not `creatable`", () => {
    const { container, store } = mount(vi.fn(), [], {}, false, { creatable: false });
    const rowEl = container.querySelector('[data-slot="timeline-row"]') as HTMLElement;
    rowEl.getBoundingClientRect = () => rect({ top: 0, bottom: 48, left: GUTTER_WIDTH, right: 960 });

    fireEvent.doubleClick(rowEl, { clientX: GUTTER_WIDTH + 80, clientY: 10 });

    expect(store.getSnapshot()).toHaveLength(0);
  });

  it("a created booking carries the shell's default calendarId", () => {
    const { container, store } = mount(vi.fn(), [], {
      onDefaultCalendar: { calendarId: "work" },
    });
    const rowEl = container.querySelector('[data-slot="timeline-row"]') as HTMLElement;
    rowEl.getBoundingClientRect = () => rect({ top: 0, bottom: 48, left: GUTTER_WIDTH, right: 960 });

    fireEvent.doubleClick(rowEl, { clientX: GUTTER_WIDTH + 80, clientY: 10 });

    const ev = store.getSnapshot()[0] as unknown as { calendarId?: string };
    expect(ev.calendarId).toBe("work");
  });

  it("does nothing when double-clicking an existing bar", () => {
    const event = {
      id: "e1",
      title: "Standup",
      start: "2026-09-01T09:00:00",
      end: "2026-09-01T09:30:00",
      resourceId: "room-a",
    } as unknown as CalEvent;
    const { container, store } = mount(vi.fn(), [event]);
    const barEl = container.querySelector('[data-cal-event="e1"]') as HTMLElement;
    fireEvent.doubleClick(barEl, { clientX: GUTTER_WIDTH + 80, clientY: 10 });
    expect(store.getSnapshot()).toHaveLength(1);
  });

  /**
   * The actual regression (task 15B round 1 review, I3): a real double-click's
   * FIRST press already ran a pointerdown through the drag engine, which sets
   * pointer capture on the canvas immediately — redirecting `e.target` of
   * every subsequent event in the gesture, including this `dblclick`, to the
   * canvas root rather than the row under the pointer. `fireEvent.doubleClick(rowEl, ...)`
   * above dispatches ON the row, so `e.target` is already correct and never
   * exercises the `elementFromPoint` fallback at all. This test reproduces
   * the capture-redirected shape directly: target is the CANVAS, and
   * `document.elementFromPoint` (stubbed, as it would be unaffected by real
   * capture) is the only way back to the row.
   */
  it("still resolves the lane when the target is the canvas root (pointer-capture redirect)", () => {
    const { container, store } = mount();
    const canvasEl = container.querySelector('[data-slot="timeline-canvas"]') as HTMLElement;
    const rowEl = container.querySelector('[data-slot="timeline-row"]') as HTMLElement;
    rowEl.getBoundingClientRect = () => rect({ top: 0, bottom: 48, left: GUTTER_WIDTH, right: 960 });

    const originalEFP = document.elementFromPoint;
    document.elementFromPoint = (() => rowEl) as typeof document.elementFromPoint;
    try {
      fireEvent.doubleClick(canvasEl, { clientX: GUTTER_WIDTH + 80, clientY: 10, target: canvasEl });
    } finally {
      document.elementFromPoint = originalEFP;
    }

    const events = store.getSnapshot();
    expect(events).toHaveLength(1);
    const ev = events[0] as unknown as { resourceId?: string };
    expect(ev.resourceId).toBe("room-a");
  });
});

describe("TimelineApp — context menu (task 15B)", () => {
  afterEach(cleanup);

  function rect(partial: Partial<DOMRect>): DOMRect {
    return { x: 0, y: 0, width: 0, height: 0, top: 0, right: 0, bottom: 0, left: 0, toJSON: () => ({}), ...partial };
  }

  /**
   * Regression guard: right-clicking a timeline bar or empty track did
   * nothing at all — no `ContextMenu`/`ContextMenuTrigger` wrapped the
   * canvas. Opening over a bar must expose the event actions that make
   * sense on a resource timeline (day-column items — Paste, view-switch —
   * are omitted, not stubbed).
   */
  it("opens the event menu over a bar with Edit/Duplicate/Copy/Cut/Delete", () => {
    const event = {
      id: "e1",
      title: "Standup",
      start: "2026-09-01T09:00:00",
      end: "2026-09-01T09:30:00",
      resourceId: "room-a",
    } as unknown as CalEvent;
    mount(vi.fn(), [event]);

    const barEl = document.querySelector('[data-cal-event="e1"]') as HTMLElement;
    fireEvent.contextMenu(barEl, { clientX: 10, clientY: 10 });

    expect(screen.getByText("Edit")).toBeTruthy();
    expect(screen.getByText("Duplicate")).toBeTruthy();
    expect(screen.getByText("Copy")).toBeTruthy();
    expect(screen.getByText("Cut")).toBeTruthy();
    expect(screen.getByText("Copy as ICS")).toBeTruthy();
    expect(screen.getByText("Delete")).toBeTruthy();
    // day-column concepts have no lane equivalent wired: never present
    expect(screen.queryByText("Paste")).toBeNull();
  });

  it("opens the slot menu over empty track with New booking here, and it creates", () => {
    const { container, store } = mount();
    const rowEl = container.querySelector('[data-slot="timeline-row"]') as HTMLElement;
    rowEl.getBoundingClientRect = () => rect({ top: 0, bottom: 48, left: GUTTER_WIDTH, right: 960 });

    fireEvent.contextMenu(rowEl, { clientX: GUTTER_WIDTH + 80, clientY: 10 });

    const item = screen.getByText("New booking here");
    expect(item).toBeTruthy();
    expect(screen.queryByText("Paste")).toBeNull();
    expect(screen.queryByText("View")).toBeNull();

    fireEvent.click(item);
    expect(store.getSnapshot()).toHaveLength(1);
  });

  it("does not arm a drag on right-click (no pointer capture, no draft)", () => {
    const { container } = mount();
    const canvasEl = container.querySelector('[data-slot="timeline-canvas"]') as HTMLElement;
    const draftEl = container.querySelector("[data-cal-draft]") as HTMLElement;

    act(() => {
      canvasEl.dispatchEvent(
        Object.assign(new Event("pointerdown", { bubbles: true }), {
          button: 2,
          ctrlKey: false,
          clientX: GUTTER_WIDTH + 80,
          clientY: 10,
          pointerId: 1,
        }),
      );
    });

    expect(draftEl.hidden).toBe(true);
  });

  /**
   * I1 (task 15B round 1 review): `projectTimeline` places all-day events on
   * lanes too (`allDay` is carried through, never excluded), so an all-day
   * room block is reachable on a timeline. `duplicate()` had no `allDay`
   * branch — `parseInstant` on a date-only value returns local midnight, and
   * `formatInstant` would then write a full timed instant, silently turning
   * an all-day booking into a timed one.
   */
  it("duplicating an all-day booking stays all-day", () => {
    const event = {
      id: "allday1",
      title: "Room block",
      allDay: true,
      start: "2026-09-01",
      end: "2026-09-02",
      resourceId: "room-a",
    } as unknown as CalEvent;
    const { store } = mount(vi.fn(), [event]);

    const barEl = document.querySelector('[data-cal-event="allday1"]') as HTMLElement;
    expect(barEl).toBeTruthy();
    fireEvent.contextMenu(barEl, { clientX: 10, clientY: 10 });
    fireEvent.click(screen.getByText("Duplicate"));

    const events = store.getSnapshot();
    expect(events).toHaveLength(2);
    const copy = events.find((e) => e.id !== "allday1") as unknown as {
      allDay?: boolean;
      start: string;
      end: string;
    };
    expect(copy.allDay).toBe(true);
    expect(copy.start).toBe("2026-09-01");
    expect(copy.end).toBe("2026-09-02");
  });

  /**
   * I2 (task 15B round 1 review): the copy used to land unconditionally at
   * `[event.end, event.end + duration)` with no window bound.
   * `projectTimeline` hard-drops anything starting at or past the window's
   * end, so duplicating a booking flush with the window's end used to create
   * an event nobody could ever see (and then select it into a panel with no
   * anchor). The lane equivalent of the calendar's "directly under, or on
   * top if there's no room" is: land on top of the original when there's no
   * room past it.
   */
  it("duplicating a booking flush with the window's end lands on top of it, not off-window", () => {
    const event = {
      id: "late1",
      title: "Wrap-up",
      start: "2026-09-01T17:30:00",
      end: "2026-09-01T18:00:00",
      resourceId: "room-a",
    } as unknown as CalEvent;
    const { store } = mount(vi.fn(), [event]);

    const barEl = document.querySelector('[data-cal-event="late1"]') as HTMLElement;
    expect(barEl).toBeTruthy();
    fireEvent.contextMenu(barEl, { clientX: 10, clientY: 10 });
    fireEvent.click(screen.getByText("Duplicate"));

    const events = store.getSnapshot();
    expect(events).toHaveLength(2);
    const copy = events.find((e) => e.id !== "late1") as unknown as { start: string; end: string };
    // NOT 18:00–18:30 (past the window's 18:00 end, invisible) — on top instead
    expect(parseInstant(copy.start)).toBe(new Date(2026, 8, 1, 17, 30).getTime());
    expect(parseInstant(copy.end)).toBe(new Date(2026, 8, 1, 18, 0).getTime());
  });
});

describe("TimelineApp — sub-row cap and overflow control (task 15B follow-up)", () => {
  afterEach(cleanup);

  /** Four fully-overlapping bookings on one lane — well past any cap in play. */
  function overlapping(n: number, resourceId: string): CalEvent[] {
    return Array.from({ length: n }, (_, i) => ({
      id: `${resourceId}-ov-${i}`,
      title: `Booking ${i + 1}`,
      start: "2026-09-01T09:00:00",
      end: "2026-09-01T10:00:00",
      resourceId,
    })) as unknown as CalEvent[];
  }

  /**
   * Regression guard: `ROW_HEIGHT` used to be `BAR_HEIGHT * 2 + 6`, an
   * unexplained literal that capped every lane at two visible bookings —
   * stricter than the calendar's own all-day lane (`MAX_ROWS = 3`). The
   * default should show three before anything overflows.
   */
  it("the default row height shows 3 overlapping bookings before overflowing", () => {
    const { container } = mount(vi.fn(), overlapping(4, "room-a"));
    const bars = container.querySelectorAll('[data-slot="timeline-row"] [data-cal-event]');
    expect(bars).toHaveLength(3);
    expect(screen.getByText("+1 more")).toBeTruthy();
  });

  /**
   * `Lane.height` is the one lever a host has for a different cap
   * (`maxSubRows` derives it from the height); a lane declaring a height for
   * only one bar's worth of space must cap at 1, independent of the default.
   */
  it("a lane with a custom height gets a correspondingly different cap", () => {
    const g = createSettings({});
    const barHeight = g.densityTokens.chipHeight + 8;
    const shortLane: Lane[] = [{ id: "room-a", label: "Room A", height: barHeight }];
    const { registry, registerNode } = makeRegistry();
    const { container } = render(
      <SettingsProvider value={g}>
        <StoreProvider value={new InternalStore(overlapping(3, "room-a"), false)}>
          <TimelineApp
            lanes={shortLane}
            adapter={byResourceId()}
            window={WINDOW}
            selectedId={null}
            registerNode={registerNode}
          />
        </StoreProvider>
      </SettingsProvider>,
    );
    void registry;
    const bars = container.querySelectorAll('[data-slot="timeline-row"] [data-cal-event]');
    expect(bars).toHaveLength(1);
    expect(screen.getByText("+2 more")).toBeTruthy();
  });

  /**
   * Regression guard: the overflow affordance used to be a bare `+N more`
   * span — no accessible name, no way to reach the hidden bookings at all.
   * It must now be a real control (`data-cal-more`, an accessible name, and
   * a popover that actually opens the hidden items).
   */
  it("the overflow control has an accessible name and reveals + selects a hidden booking", () => {
    const onSelect = vi.fn();
    mount(onSelect, overlapping(4, "room-a"));

    const trigger = document.querySelector('[data-cal-more]') as HTMLElement;
    expect(trigger).toBeTruthy();
    expect(trigger.getAttribute("aria-label")).toBe("Show 1 more booking on Room A");

    fireEvent.click(trigger);
    const hiddenItem = screen.getByText("Booking 4");
    expect(hiddenItem).toBeTruthy();

    fireEvent.click(hiddenItem);
    expect(onSelect).toHaveBeenCalledWith("room-a-ov-3", { click: true });
  });

  /**
   * The actual regression (task 15B round 1 review, I3): `fireEvent.click(trigger)`
   * above dispatches a bare "click" with no preceding "pointerdown" at all, so
   * it never exercises `use-timeline-drag.ts`'s `onCanvasPointerDown` — the
   * `[data-cal-more]` exclusion added there never runs. This test dispatches
   * the REAL pointerdown a mouse click produces (bubbling to the canvas,
   * exactly as a click on the trigger does in a browser), then a move+up, and
   * asserts no drag committed a spurious booking — proving the pointerdown
   * that opens the popover is excluded from arming a create-drag at all.
   */
  it("a pointerdown on the overflow trigger does not arm a create-drag", () => {
    const { store } = mount(vi.fn(), overlapping(4, "room-a"));
    const trigger = document.querySelector('[data-cal-more]') as HTMLElement;
    const before = store.getSnapshot().length;

    act(() => {
      trigger.dispatchEvent(
        Object.assign(new Event("pointerdown", { bubbles: true }), {
          button: 0,
          ctrlKey: false,
          clientX: 10,
          clientY: 10,
          pointerId: 99,
        }),
      );
    });
    act(() => {
      window.dispatchEvent(
        Object.assign(new Event("pointermove"), { pointerId: 99, clientX: 200, clientY: 60 }),
      );
    });
    act(() => {
      window.dispatchEvent(Object.assign(new Event("pointerup"), { pointerId: 99 }));
    });

    // if the exclusion were missing, this move+up would have committed a
    // drag-create through the same engine the canvas otherwise uses
    expect(store.getSnapshot()).toHaveLength(before);
  });
});
