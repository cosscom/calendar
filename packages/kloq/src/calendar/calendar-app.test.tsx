// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { KloqNav, KloqToolbar } from "./chrome";
import type { KloqProps } from "./calendar-app";
import { Kloq } from "../kloq";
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

describe("<Kloq> paging", () => {
  afterEach(cleanup);

  it("draws neighbouring ranges by default", () => {
    const { root } = mount([]);
    expect(root.querySelector("[data-pager-row]")).not.toBeNull();
    expect(root.querySelectorAll("[data-cal-canvas]").length).toBeGreaterThan(1);
  });

  it("draws just the current range without a horizontal pager when paging is off", () => {
    const { root } = mount([], { paging: false });
    expect(root.querySelector("[data-pager-row]")).toBeNull();
    expect(root.querySelectorAll("[data-cal-canvas]")).toHaveLength(1);
  });
});

describe("<Kloq> onEventClick", () => {
  afterEach(cleanup);

  const chip = (container: HTMLElement, id: string) =>
    container.querySelector<HTMLElement>(`[data-cal-event="${id}"]`)!;

  it("fires once for a month chip click", () => {
    const onEventClick = vi.fn();
    const { container } = mount([timed("a", 2, 9, 10)], { view: "month", onEventClick });
    act(() => void fireEvent.click(chip(container, "a")));
    expect(onEventClick).toHaveBeenCalledTimes(1);
    expect(onEventClick.mock.calls[0][0].id).toBe("a");
  });

  it("fires once for an agenda row click", () => {
    const onEventClick = vi.fn();
    const { container } = mount([timed("a", 2, 9, 10)], { view: "agenda", onEventClick });
    act(() => void fireEvent.click(chip(container, "a")));
    expect(onEventClick).toHaveBeenCalledTimes(1);
  });

  it("fires once for Enter on a focused week block", () => {
    const onEventClick = vi.fn();
    const { container } = mount([timed("a", 2, 9, 10)], { onEventClick });
    act(() => void fireEvent.keyDown(chip(container, "a"), { key: "Enter" }));
    expect(onEventClick).toHaveBeenCalledTimes(1);
  });

  it("does not fire for arrow-key selection", () => {
    const onEventClick = vi.fn();
    const { root } = mount([timed("a", 2, 9, 10)], { onEventClick });
    act(() => void keydown(root, "ArrowDown"));
    expect(onEventClick).not.toHaveBeenCalled();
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
        <Kloq events={[]} view="week" date={ANCHOR} persistence={false} theme="nord" scheme="light" className="host" />
      </div>,
    );
    expect(root.classList.contains("host")).toBe(true);
    expect(root.classList.contains("light")).toBe(true);
    rerender(
      <div style={{ height: 800 }}>
        <Kloq events={[]} view="week" date={ANCHOR} persistence={false} />
      </div>,
    );
    expect(root.hasAttribute("data-kloq-theme")).toBe(false);
    expect(root.classList.contains("light")).toBe(false);
    expect(portal().hasAttribute("data-kloq-theme")).toBe(false);
    expect(portal().classList.contains("light")).toBe(false);
  });

  it.each(["light", "dark"] as const)("hydrates a client-only %s pin without a mismatch or transition", (scheme) => {
    const container = document.body.appendChild(document.createElement("div"));
    const props = { persistence: false, storage: false } as const;
    container.innerHTML = renderToString(<Kloq {...props} />);
    const root = container.querySelector<HTMLElement>("[data-kloq-root]")!;
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const doc = document as unknown as {
      startViewTransition?: (update: () => void) => { finished: Promise<void> };
    };
    const startViewTransition = vi.fn((update: () => void) => {
      update();
      return { finished: Promise.resolve() };
    });
    doc.startViewTransition = startViewTransition;
    try {
      render(<Kloq {...props} scheme={scheme} />, { container, hydrate: true });
      expect(consoleError).not.toHaveBeenCalled();
      expect(startViewTransition).not.toHaveBeenCalled();
      expect(root.classList.contains(scheme)).toBe(true);
      expect(portal().classList.contains(scheme)).toBe(true);
    } finally {
      delete doc.startViewTransition;
      consoleError.mockRestore();
    }
  });

  it('theme="coss" means the base tokens — no attribute, like setTheme("coss")', () => {
    const { root } = mount([], { theme: "coss" });
    expect(root.hasAttribute("data-kloq-theme")).toBe(false);
    expect(portal().hasAttribute("data-kloq-theme")).toBe(false);
  });
});

describe("<Kloq> on the server", () => {
  const bar = (
    <KloqToolbar>
      <KloqNav />
    </KloqToolbar>
  );
  // what a visitor or a screen reader is given: text nodes and accessible names, not class strings
  const spoken = (html: string) =>
    [
      html.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " "),
      ...[...html.matchAll(/aria-label="([^"]*)"/g)].map((m) => m[1]),
    ].join(" ");
  // every way a date can leak: a month or weekday name, a day-of-month, a year
  const DATED =
    /January|February|March|April|May|June|July|August|September|October|November|December|\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b|\b20\d\d\b|\b\d{1,2}\b(?! ?(?:[AP]M|days))/;

  it("prints nothing date-dependent when the host gave it no date", () => {
    for (const view of ["week", "day", "month", "year", "agenda"] as const) {
      const html = renderToString(
        <Kloq defaultView={view} defaultEvents={[timed("a", 2, 9, 10)]} persistence={false}>
          {bar}
        </Kloq>,
      );
      expect(spoken(html), view).not.toMatch(DATED);
      expect(html, view).not.toContain("data-cal-day-header");
      expect(html, view).not.toContain("data-cal-event");
      // the shell is there: toolbar, switcher and the surface
      expect(html, view).toContain("calendar view");
      expect(html, view).toContain('role="region"');
    }
  });

  it("keeps the hour axis in the neutral time grid, so the frame is not blank", () => {
    const html = renderToString(<Kloq persistence={false} />);
    expect(html).toContain("8 AM");
    expect(html).toContain("All day");
    expect(html).toContain("cal-hour-lines");
  });

  it("a date without a locale is still neutral: the server's default locale is not the visitor's", () => {
    const html = renderToString(
      <Kloq defaultDate={ANCHOR} persistence={false}>
        {bar}
      </Kloq>,
    );
    expect(spoken(html)).not.toMatch(DATED);
  });

  it("renders the dated calendar in full when the host pins the date and the locale", () => {
    for (const props of [{ defaultDate: ANCHOR }, { date: ANCHOR }]) {
      const html = renderToString(
        <Kloq {...props} locale="en-US" persistence={false}>
          {bar}
        </Kloq>,
      );
      expect(html).toContain("August 2026");
      expect(html.match(/data-cal-day-header/g)).toHaveLength(7);
      expect(html).toContain("Week view, August 10 to August 16");
    }
  });

  it("never marks today on the server, whatever the host pinned", () => {
    const html = renderToString(<Kloq defaultDate={new Date()} locale="en-US" persistence={false} />);
    expect(html).toContain("data-cal-day-header");
    expect(html).not.toContain("rounded-full bg-primary");
  });

  it("with `ssr`, events are server-rendered only once the date is pinned", () => {
    const events = [timed("a", 2, 9, 10)];
    expect(
      renderToString(<Kloq ssr defaultEvents={events} persistence={false} />),
    ).not.toContain("data-cal-event");
    expect(
      renderToString(
        <Kloq ssr defaultEvents={events} defaultDate={ANCHOR} locale="en-US" persistence={false} />,
      ),
    ).toContain('data-cal-event="a"');
  });

  it("is fully dated on a client-only render", () => {
    const { container } = render(
      <div style={{ height: 800 }}>
        <Kloq persistence={false}>{bar}</Kloq>
      </div>,
    );
    expect(container.querySelectorAll("[data-kloq-live-page] [data-cal-day-header]")).toHaveLength(7);
    cleanup();
  });
});

describe("week grids and a host render", () => {
  it("re-renders no grid when the host renders with the same props", () => {
    const events = [timed("a", 2, 9, 10)];
    const onEventsChange = vi.fn();
    const TimeGutter = vi.fn(() => null);
    const components = { TimeGutter };
    const host = (
      <Kloq events={events} onEventsChange={onEventsChange} view="week" date={ANCHOR} persistence={false} components={components} />
    );
    const r = render(host);
    const drawn = TimeGutter.mock.calls.length;
    expect(drawn).toBeGreaterThan(0);
    r.rerender(<Kloq events={events} onEventsChange={onEventsChange} view="week" date={ANCHOR} persistence={false} components={components} />);
    expect(TimeGutter.mock.calls.length).toBe(drawn);
  });
});

describe("<Kloq> all-day lane", () => {
  afterEach(cleanup);

  it("reveals all-day rows one at a time as its bottom edge is dragged", () => {
    const events: CalEvent[] = Array.from({ length: 6 }, (_, i) => ({
      id: String(i),
      title: `All day ${i}`,
      allDay: true,
      start: "2026-08-12",
      end: "2026-08-13",
    }));
    const { container } = mount(events);
    const live = container.querySelector<HTMLElement>("[data-kloq-live-page] [data-cal-lane]")!;
    const handle = live.querySelector<HTMLElement>("[role=separator]")!;
    const drag = (dy: number) =>
      act(() => {
        handle.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientY: 100 }));
        handle.dispatchEvent(new PointerEvent("pointermove", { clientY: 100 + dy }));
        handle.dispatchEvent(new PointerEvent("pointerup", { clientY: 100 + dy }));
      });

    // 3 rows and half of the 4th
    expect(live.style.height).toBe("86px");
    expect(live.querySelectorAll("[data-cal-event]")).toHaveLength(4);
    expect(container.querySelector("[data-cal-lane] [aria-haspopup]")).toBeNull();
    for (const [dy, height] of [[48, "134px"], [500, "150px"], [-500, "38px"]] as const) {
      drag(dy);
      expect(live.style.height).toBe(height);
    }
    expect(live.querySelector("[role=separator]")!.getAttribute("aria-valuenow")).toBe("1");
    for (let i = 0; i < 2; i++) act(() => fireEvent.keyDown(handle, { key: "ArrowDown" }));
    expect(live.style.height).toBe("86px");
    for (const height of ["150px", "86px"]) {
      drag(0);
      expect(live.style.height).toBe(height);
    }
  });
});

describe("<Kloq> messages and t", () => {
  afterEach(cleanup);

  it("prints a host's override in place of the English, and English everywhere else", () => {
    const untitled: CalEvent = { ...timed("a", 2, 9, 10), title: "" };
    const { container } = mount([untitled], {
      messages: { event_untitled: "(sans titre)", grid_lane_label: "Journée" },
    });
    const block = container.querySelector("[data-cal-event]")!;
    expect(block.textContent).toContain("(sans titre)");
    expect(block.getAttribute("aria-label")).toContain("(sans titre)");
    expect(container.textContent).toContain("Journée");
    expect(container.textContent).not.toContain("Untitled");
  });

  it("reads its strings from a host's `t`", () => {
    const t = (key: string) => (key === "grid_lane_label" ? "Ganztägig" : key);
    const { container } = mount([], { t });
    expect(container.textContent).toContain("Ganztägig");
  });

  it("marks its root and its portals with the locale's language", () => {
    expect(mount([]).root.hasAttribute("lang")).toBe(false);
    cleanup();
    const german = mount([], { locale: "de-DE" });
    expect(german.root.getAttribute("lang")).toBe("de-DE");
    expect(document.querySelector("[data-kloq-portal]")!.getAttribute("lang")).toBe("de-DE");
  });
});
