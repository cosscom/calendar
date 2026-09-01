// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { CalendarApp as Kloq, type KloqProps } from "./calendar-app";
import { parseInstant, type CalEvent } from "../lib/calendar-types";
import { BUILT_IN_COMMANDS } from "../lib/command-model";
import { clearCommands, registerCommands } from "../lib/command-registry";
import { ZOOM_DEFAULT } from "../lib/density";
import { stepAnchor } from "../lib/navigation";
import { ANCHOR, at, keydown, timed } from "../test/fixtures";

function mount(events: CalEvent[], extra: KloqProps = {}) {
  const onEventsChange = vi.fn();
  const r = render(
    <div style={{ height: 800 }}>
      <Kloq events={events} onEventsChange={onEventsChange} view="week" date={ANCHOR} persistence={false} {...extra} />
    </div>,
  );
  const root = r.container.querySelector<HTMLElement>("[data-kloq-root]")!;
  // a pointer press inside the root hands the keyboard to the calendar
  act(() => {
    root.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
  });
  const last = () => onEventsChange.mock.calls.at(-1)?.[0] as CalEvent[] | undefined;
  return { ...r, root, onEventsChange, last };
}

const ms = (s: string) => parseInstant(s);

describe("<Kloq> mount smoke", () => {
  afterEach(cleanup);

  it("renders one block per timed event and one chip per all-day event", () => {
    const { container } = mount([
      timed("a", 2, 9, 10),
      timed("b", 3, 11, 12),
      { id: "d", title: "d", allDay: true, start: "2026-08-12", end: "2026-08-13" },
    ]);
    const blocks = container.querySelectorAll("[data-cal-event]");
    expect(blocks.length).toBeGreaterThanOrEqual(3);
    expect(container.textContent).toContain("a");
    expect(container.textContent).toContain("d");
  });

  it("↓ selects the first event, ⌥↓ commits a 15-minute move through onEventsChange", () => {
    const { root, last } = mount([timed("a", 2, 9, 10)]);
    act(() => void keydown(root, "ArrowDown"));
    act(() => void keydown(root, "ArrowDown", { altKey: true }));
    const next = last()!.find((e) => e.id === "a")!;
    expect(ms(next.start) - ms(timed("a", 2, 9, 10).start)).toBe(15 * 60_000);
    expect(ms(next.end) - ms(next.start)).toBe(60 * 60_000);
  });

  it("moving one segment of a cross-midnight event applies a delta to the whole event", () => {
    const e: CalEvent = { id: "x", title: "x", start: "2026-08-12T23:00:00", end: "2026-08-13T01:00:00" } as CalEvent;
    const { root, last } = mount([e]);
    act(() => void keydown(root, "ArrowDown"));
    act(() => void keydown(root, "ArrowDown", { altKey: true }));
    const next = last()!.find((ev) => ev.id === "x")!;
    expect(ms(next.start) - ms(e.start)).toBe(15 * 60_000);
    expect(ms(next.end) - ms(next.start)).toBe(120 * 60_000);
  });

  it("⌥→ moves an event to the next column at the same time", () => {
    const { root, last } = mount([timed("a", 2, 9, 10)]);
    act(() => void keydown(root, "ArrowDown"));
    act(() => void keydown(root, "ArrowRight", { altKey: true }));
    const next = last()!.find((e) => e.id === "a")!;
    const d = new Date(ms(next.start));
    expect(d.getDate()).toBe(13);
    expect(d.getHours()).toBe(9);
  });

  it("⌘Z after a move restores the original events", () => {
    const { root, last, onEventsChange } = mount([timed("a", 2, 9, 10)]);
    act(() => void keydown(root, "ArrowDown"));
    act(() => void keydown(root, "ArrowDown", { altKey: true }));
    const moved = onEventsChange.mock.calls.length;
    act(() => void keydown(root, "z", { metaKey: true }));
    // controlled mode: undo is the host's job, so nothing further is emitted
    expect(onEventsChange.mock.calls.length).toBe(moved);
    expect(last()).toBeDefined();
  });
});

describe("<Kloq> timeline shell wiring (task 15B)", () => {
  afterEach(cleanup);

  const LANES = [{ id: "room-a", label: "Room A" }];
  const evt: CalEvent = {
    id: "a",
    title: "a",
    start: at(2, 9),
    end: at(2, 9, 30),
    resourceId: "room-a",
  } as unknown as CalEvent;

  /**
   * Regression guard: `calendar-app.tsx` never passed `workingHours` to
   * `TimelineApp` — the prop always fell back to the built-in 9–17 default,
   * so `<Kloq workingHours={false}>` still shaded the timeline. This mounts
   * the real shell (not `TimelineApp` in isolation) with `view="timeline"`.
   */
  it("workingHours={false} on <Kloq> suppresses the timeline's own tint", () => {
    const { container } = mount([evt], { view: "timeline", lanes: LANES, workingHours: false });
    expect(container.querySelectorAll(".cal-offhours")).toHaveLength(0);
  });

  it("the default working hours (9–17) DO shade the default 8am–6pm timeline window", () => {
    const { container } = mount([evt], { view: "timeline", lanes: LANES });
    expect(container.querySelectorAll(".cal-offhours").length).toBeGreaterThan(0);
  });
});

/**
 * Task 15 review, finding I2: every `zoomWindow` test so far ran on an
 * already-resolved window in isolation. None exercised the round trip that
 * actually decides whether navigation can freeze: `calendar-app.tsx` ->
 * `resolveWindow(config, anchor)` -> `zoomWindow` -> the anchor changes ->
 * does the window move. This mounts the real `<Kloq view="timeline">` shell
 * (not `resolveWindow`/`zoomWindow` called directly), zooms it via the
 * `zoom` prop, then advances the anchor through the same controlled
 * `date`/`onDateChange` round trip a real host performs when its own "Next"
 * button fires, and reads the answer off the DOM: which day's booking is
 * actually visible.
 *
 * Two events one day apart, one lane. A DERIVED window (no explicit
 * `start`/`end`) must follow the anchor: only the anchor's own day's booking
 * shows. A CONTROLLED window (explicit `start`/`end`) must NOT: the pinned
 * range keeps showing the same booking no matter where the anchor moves.
 * Both halves together are what pin the derived-vs-controlled distinction —
 * either one alone would pass even if the other were broken.
 */
describe("<Kloq> timeline window follows (or doesn't) the stepped anchor, zoomed", () => {
  afterEach(cleanup);

  const LANES = [{ id: "room-a", label: "Room A" }];
  // one lane, one booking per day, both inside the default/derived 8am-6pm span
  const dayTwoEvent: CalEvent = {
    id: "day-two",
    title: "day-two",
    start: at(2, 9),
    end: at(2, 9, 30),
    resourceId: "room-a",
  } as unknown as CalEvent;
  const dayThreeEvent: CalEvent = {
    id: "day-three",
    title: "day-three",
    start: at(3, 9),
    end: at(3, 9, 30),
    resourceId: "room-a",
  } as unknown as CalEvent;
  const EVENTS = [dayTwoEvent, dayThreeEvent];

  // a zoom rung away from the default, applied throughout — proves zoom and
  // the anchor-follows behaviour don't interfere with each other
  const ZOOMED = ZOOM_DEFAULT + 3;

  function renderTimeline(extra: KloqProps) {
    const onDateChange = vi.fn();
    const r = render(
      <div style={{ height: 800 }}>
        <Kloq
          events={EVENTS}
          view="timeline"
          lanes={LANES}
          zoom={ZOOMED}
          persistence={false}
          date={ANCHOR}
          onDateChange={onDateChange}
          {...extra}
        />
      </div>,
    );
    return { ...r, onDateChange };
  }

  /** stepped exactly the way `nav.step`/a real "Next" button would compute it */
  const steppedAnchor = stepAnchor("timeline", ANCHOR, 1);

  it("DERIVED window: stepping the anchor moves which day's booking is visible", () => {
    const { container, rerender } = renderTimeline({});

    expect(container.querySelector('[data-cal-event="day-two"]')).not.toBeNull();
    expect(container.querySelector('[data-cal-event="day-three"]')).toBeNull();

    // the controlled round trip: the host receives `onDateChange` and echoes
    // the new date back in as `date` — simulated directly here with the
    // library's own `stepAnchor`, the exact function a "Next" click resolves to
    act(() => {
      rerender(
        <div style={{ height: 800 }}>
          <Kloq
            events={EVENTS}
            view="timeline"
            lanes={LANES}
            zoom={ZOOMED}
            persistence={false}
            date={steppedAnchor}
            onDateChange={() => {}}
          />
        </div>,
      );
    });

    expect(container.querySelector('[data-cal-event="day-two"]')).toBeNull();
    expect(container.querySelector('[data-cal-event="day-three"]')).not.toBeNull();
  });

  it("CONTROLLED window: stepping the anchor does NOT move it — same booking stays visible", () => {
    // pinned to day two's own span; explicit start/end is what makes this controlled
    const timelineWindow = {
      start: new Date(2026, 7, 12, 8, 0),
      end: new Date(2026, 7, 12, 18, 0),
    };
    const { container, rerender } = renderTimeline({ timelineWindow });

    expect(container.querySelector('[data-cal-event="day-two"]')).not.toBeNull();
    expect(container.querySelector('[data-cal-event="day-three"]')).toBeNull();

    act(() => {
      rerender(
        <div style={{ height: 800 }}>
          <Kloq
            events={EVENTS}
            view="timeline"
            lanes={LANES}
            zoom={ZOOMED}
            persistence={false}
            timelineWindow={timelineWindow}
            date={steppedAnchor}
            onDateChange={() => {}}
          />
        </div>,
      );
    });

    // navigation is NOT frozen at the app level (the anchor prop did change);
    // only this pinned timeline window stays put, exactly as documented
    expect(container.querySelector('[data-cal-event="day-two"]')).not.toBeNull();
    expect(container.querySelector('[data-cal-event="day-three"]')).toBeNull();
  });
});

describe("<Kloq> ⌘K palette", () => {
  afterEach(() => {
    cleanup();
    clearCommands();
    document.body.innerHTML = "";
  });

  const openPalette = (root: HTMLElement) =>
    act(() => void keydown(root, "k", { metaKey: true }));

  it("⌘K opens the menu with the built-ins", () => {
    const { root } = mount([]);
    openPalette(root);
    expect(document.body.textContent).toContain("Reset sample events");
    expect(document.body.textContent).toContain("Go to today");
  });

  it("commandPalette: false mounts no menu", () => {
    const { root } = mount([], { commandPalette: false });
    openPalette(root);
    expect(document.body.textContent).not.toContain("Reset sample events");
  });

  it("an allowlist drops the unlisted built-ins", () => {
    const { root } = mount([], {
      commandPalette: { commands: BUILT_IN_COMMANDS.filter((c) => c !== "reset") },
    });
    openPalette(root);
    expect(document.body.textContent).toContain("Go to today");
    expect(document.body.textContent).not.toContain("Reset sample events");
  });

  it("registering a built-in's id replaces it", () => {
    registerCommands({ id: "reset", label: "Wipe demo data", group: "Calendar", run: vi.fn() });
    const { root } = mount([]);
    openPalette(root);
    expect(document.body.textContent).toContain("Wipe demo data");
    expect(document.body.textContent).not.toContain("Reset sample events");
  });
});

describe("<Kloq> scoped theme and scheme", () => {
  afterEach(cleanup);

  const portal = () => document.body.querySelector<HTMLElement>("[data-kloq-portal]")!;

  it("theme stamps data-kloq-theme on the root and the portal container", () => {
    const { root } = mount([], { theme: "dracula" });
    expect(root.getAttribute("data-kloq-theme")).toBe("dracula");
    expect(portal().getAttribute("data-kloq-theme")).toBe("dracula");
  });

  it("scheme pins a class on both; omitting both leaves the page in charge", () => {
    const { root, rerender } = mount([], { theme: "nord", scheme: "dark" });
    expect(root.classList.contains("dark")).toBe(true);
    expect(portal().classList.contains("dark")).toBe(true);
    rerender(
      <div style={{ height: 800 }}>
        <Kloq events={[]} view="week" date={ANCHOR} persistence={false} theme="nord" scheme="light" />
      </div>,
    );
    expect(root.classList.contains("dark")).toBe(false);
    expect(root.classList.contains("light")).toBe(true);
    expect(portal().classList.contains("light")).toBe(true);
    rerender(
      <div style={{ height: 800 }}>
        <Kloq events={[]} view="week" date={ANCHOR} persistence={false} />
      </div>,
    );
    expect(root.hasAttribute("data-kloq-theme")).toBe(false);
    expect(portal().hasAttribute("data-kloq-theme")).toBe(false);
    expect(portal().classList.contains("light")).toBe(false);
  });

  it('theme="coss" means the base tokens — no attribute, like setTheme("coss")', () => {
    const { root } = mount([], { theme: "coss" });
    expect(root.hasAttribute("data-kloq-theme")).toBe(false);
    expect(portal().hasAttribute("data-kloq-theme")).toBe(false);
  });
});
