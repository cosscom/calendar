// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import type { KloqProps } from "./calendar-app";
import type { SlotPreviewProps } from "./slots";
import { Kloq } from "../kloq";
import type { CalEvent } from "../lib/calendar-types";
import { ANCHOR, keydown, timed } from "../test/fixtures";

const WIDTH = 700;
const HOUR = 64;
const COLUMN = WIDTH / 7;

/** The middle of weekday column `day` (0 = Monday), at a time of day. */
const at = (day: number, hour: number, minute = 0) => ({
  clientX: (day + 0.5) * COLUMN,
  clientY: (hour + minute / 60) * HOUR,
});

function mount(events: CalEvent[], extra: KloqProps = {}) {
  const onEventsChange = vi.fn();
  const r = render(
    <div style={{ height: 800 }}>
      <Kloq
        events={events}
        onEventsChange={onEventsChange}
        view="week"
        date={ANCHOR}
        persistence={false}
        hourHeight={HOUR}
        zoom={4}
        {...extra}
      />
    </div>,
  );
  const root = r.container.querySelector<HTMLElement>("[data-kloq-root]")!;
  // null in a view with no time grid
  const canvas = r.container.querySelector<HTMLElement>("[data-kloq-live-page] [data-cal-canvas]")!;
  // jsdom lays nothing out: the grid is given the box a browser would measure
  if (canvas)
    canvas.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: WIDTH, bottom: 24 * HOUR, width: WIDTH, height: 24 * HOUR, x: 0, y: 0 }) as DOMRect;
  act(() => {
    root.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
  });
  const press = (point: { clientX: number; clientY: number }) =>
    act(() => void fireEvent.pointerDown(canvas, { button: 0, pointerId: 1, ...point }));
  const move = (point: { clientX: number; clientY: number }) =>
    act(() => void fireEvent.pointerMove(window, { pointerId: 1, buttons: 1, ...point }));
  const release = (point: { clientX: number; clientY: number }) =>
    act(() => void fireEvent.pointerUp(window, { pointerId: 1, ...point }));
  const click = (point: { clientX: number; clientY: number }) => {
    press(point);
    release(point);
  };
  const drag = (from: { clientX: number; clientY: number }, to: { clientX: number; clientY: number }) => {
    press(from);
    move({ clientX: from.clientX, clientY: (from.clientY + to.clientY) / 2 });
    move(to);
    release(to);
  };
  const hover = async (point: { clientX: number; clientY: number }, init: PointerEventInit = {}) => {
    act(() => void fireEvent.pointerMove(canvas, { buttons: 0, pointerType: "mouse", ...point, ...init }));
    // the preview measures once per frame
    await act(() => new Promise<void>((done) => requestAnimationFrame(() => done())));
  };
  return { ...r, root, canvas, onEventsChange, click, drag, hover };
}

const hm = (d: Date) => `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;

describe("<Kloq> onSlotClick", () => {
  afterEach(cleanup);

  it("reports the snap cell under the pointer, not the nearest snap line", () => {
    const onSlotClick = vi.fn();
    const { click } = mount([], { onSlotClick, snapMinutes: 30 });
    click(at(2, 9, 20));
    expect(onSlotClick).toHaveBeenCalledTimes(1);
    const slot = onSlotClick.mock.calls[0][0];
    expect(slot.start.getDate()).toBe(12);
    expect(hm(slot.start)).toBe("9:00");
    expect(slot.allDay).toBe(false);
  });

  it("is 30 minutes long by default, and `defaultEventMinutes` long when set", () => {
    const onSlotClick = vi.fn();
    const first = mount([], { onSlotClick });
    first.click(at(2, 9));
    expect(hm(onSlotClick.mock.calls[0][0].end)).toBe("9:30");
    cleanup();

    const second = mount([], { onSlotClick, defaultEventMinutes: 45 });
    second.click(at(2, 9));
    expect(hm(onSlotClick.mock.calls[1][0].end)).toBe("9:45");
  });

  it("asks `constraints` about the whole `defaultEventMinutes` span", () => {
    const onSlotClick = vi.fn();
    // busy from 10:00: a 30-minute slot at 9:30 fits, a 45-minute one does not
    const busyFrom = new Date(2026, 7, 12, 10).getTime();
    const constraints = {
      isSlotDisabled: (slot: { end: Date }) => slot.end.getTime() > busyFrom,
    };
    const half = mount([], { onSlotClick, constraints, snapMinutes: 30 });
    half.click(at(2, 9, 30));
    expect(onSlotClick).toHaveBeenCalledTimes(1);
    cleanup();

    const longer = mount([], { onSlotClick, constraints, snapMinutes: 30, defaultEventMinutes: 45 });
    longer.click(at(2, 9, 30));
    expect(onSlotClick).toHaveBeenCalledTimes(1);
    longer.click(at(2, 9));
    expect(onSlotClick).toHaveBeenCalledTimes(2);
  });
});

describe("<Kloq> defaultEventMinutes", () => {
  afterEach(cleanup);

  it("is the length of a double-click event", () => {
    const { canvas, onEventsChange } = mount([], { defaultEventMinutes: 45 });
    act(() => void fireEvent.doubleClick(canvas, at(2, 9)));
    const made = (onEventsChange.mock.calls.at(-1)?.[0] as CalEvent[])[0];
    expect(Date.parse(made.end) - Date.parse(made.start)).toBe(45 * 60_000);
  });
});

describe("<Kloq creatable={false}>", () => {
  afterEach(() => {
    cleanup();
    document.body.innerHTML = "";
  });

  it("a drag on empty time makes an event by default", () => {
    const { drag, onEventsChange } = mount([]);
    drag(at(2, 9), at(2, 11));
    expect(onEventsChange).toHaveBeenCalled();
  });

  it("a drag on empty time makes nothing, draws no draft and is not a click", () => {
    const onSlotClick = vi.fn();
    const { drag, canvas, onEventsChange } = mount([], { creatable: false, onSlotClick });
    drag(at(2, 9), at(2, 11));
    expect(onEventsChange).not.toHaveBeenCalled();
    expect(onSlotClick).not.toHaveBeenCalled();
    expect(canvas.querySelector("[data-cal-draft]")!.hasAttribute("hidden")).toBe(true);
  });

  it("a click on empty time still reports through onSlotClick", () => {
    const onSlotClick = vi.fn();
    const { click, onEventsChange } = mount([], { creatable: false, onSlotClick });
    click(at(2, 9));
    expect(onSlotClick).toHaveBeenCalledTimes(1);
    expect(hm(onSlotClick.mock.calls[0][0].start)).toBe("9:00");
    expect(onEventsChange).not.toHaveBeenCalled();
  });

  it("a double-click makes nothing", () => {
    const { canvas, onEventsChange } = mount([], { creatable: false });
    act(() => void fireEvent.doubleClick(canvas, at(2, 9)));
    expect(onEventsChange).not.toHaveBeenCalled();
  });

  it("the create key makes nothing", () => {
    const made = mount([]);
    act(() => void keydown(made.root, "c"));
    expect(made.onEventsChange).toHaveBeenCalled();
    cleanup();

    const { root, onEventsChange } = mount([], { creatable: false });
    act(() => void keydown(root, "c"));
    expect(onEventsChange).not.toHaveBeenCalled();
  });

  it("⌘D duplicates nothing", () => {
    const made = mount([timed("a", 2, 9, 10)]);
    act(() => void keydown(made.root, "ArrowDown"));
    act(() => void keydown(made.root, "d", { metaKey: true }));
    expect(made.onEventsChange.mock.calls.at(-1)?.[0]).toHaveLength(2);
    cleanup();

    const { root, onEventsChange } = mount([timed("a", 2, 9, 10)], { creatable: false });
    act(() => void keydown(root, "ArrowDown"));
    act(() => void keydown(root, "d", { metaKey: true }));
    expect(onEventsChange).not.toHaveBeenCalled();
  });

  it("⌘K offers no command that makes an event", () => {
    const { root } = mount([], { creatable: false });
    act(() => void keydown(root, "k", { metaKey: true }));
    expect(document.body.textContent).toContain("Go to today");
    expect(document.body.textContent).not.toContain("New event");
    expect(document.body.textContent).not.toContain("Quick add");
  });

  it("an existing event still moves", () => {
    const { root, onEventsChange } = mount([timed("a", 2, 9, 10)], { creatable: false });
    act(() => void keydown(root, "ArrowDown"));
    act(() => void keydown(root, "ArrowDown", { altKey: true }));
    const next = (onEventsChange.mock.calls.at(-1)?.[0] as CalEvent[])[0];
    expect(Date.parse(next.start) - Date.parse(timed("a", 2, 9, 10).start)).toBe(15 * 60_000);
  });
});

describe("<Kloq> SlotPreview slot", () => {
  afterEach(cleanup);

  const Preview = vi.fn((props: SlotPreviewProps) => (
    <div data-testid="preview" style={props.style} />
  ));
  const components = { SlotPreview: Preview };
  const shown = (container: HTMLElement) => container.querySelector('[data-testid="preview"]');
  /** How many grids listen for a resting pointer. React listens at its root, so these are the preview's own. */
  const tracking = (listen: { mock: { calls: unknown[][]; contexts: unknown[] } }) =>
    listen.mock.calls.filter(
      ([type], i) =>
        type === "pointermove" && (listen.mock.contexts[i] as Element).matches?.("[data-cal-canvas]"),
    ).length;

  it("draws the slot a click there reports, in the canvas's own box", async () => {
    Preview.mockClear();
    const onSlotClick = vi.fn();
    const { container, canvas, hover, click } = mount([], {
      components,
      onSlotClick,
      snapMinutes: 30,
      defaultEventMinutes: 45,
    });
    expect(shown(container)).toBeNull();
    await hover(at(2, 9, 20));

    const box = shown(container) as HTMLElement;
    expect(box.parentElement).toBe(canvas);
    expect(box.style.top).toBe(`${9 * HOUR}px`);
    expect(box.style.height).toBe(`${0.75 * HOUR}px`);
    expect(box.style.pointerEvents).toBe("none");
    const props = Preview.mock.calls.at(-1)![0];
    expect(props.dayIndex).toBe(2);
    expect(props.dayCount).toBe(7);
    expect([props.startMin, props.endMin]).toEqual([540, 585]);

    click(at(2, 9, 20));
    expect(onSlotClick.mock.calls[0][0]).toEqual(props.slot);
  });

  it("draws nothing over time `constraints` refuse", async () => {
    const { container, hover } = mount([], {
      components,
      constraints: { isSlotDisabled: (slot) => slot.start.getHours() < 12 },
    });
    await hover(at(2, 9));
    expect(shown(container)).toBeNull();
    await hover(at(2, 13));
    expect(shown(container)).not.toBeNull();
  });

  it("draws nothing for a finger, a pressed button or a pointer over an event", async () => {
    const { container, canvas, hover } = mount([timed("a", 2, 9, 10)], { components });
    await hover(at(3, 13), { pointerType: "touch" });
    expect(shown(container)).toBeNull();
    await hover(at(3, 13), { buttons: 1 });
    expect(shown(container)).toBeNull();
    await hover(at(3, 13));
    expect(shown(container)).not.toBeNull();

    const block = canvas.querySelector<HTMLElement>('[data-cal-event="a"]')!;
    act(() => void fireEvent.pointerMove(block, { buttons: 0, pointerType: "mouse", ...at(2, 9, 30) }));
    expect(shown(container)).toBeNull();
  });

  it("goes when the pointer leaves the grid", async () => {
    const { container, canvas, hover } = mount([], { components });
    await hover(at(2, 9));
    expect(shown(container)).not.toBeNull();
    act(() => void fireEvent.pointerLeave(canvas));
    expect(shown(container)).toBeNull();
  });

  it("goes when the grid turns to other days under a resting pointer", async () => {
    const props = { events: [], view: "week" as const, persistence: false as const, components };
    const r = render(<Kloq {...props} date={ANCHOR} />);
    const canvas = r.container.querySelector<HTMLElement>("[data-kloq-live-page] [data-cal-canvas]")!;
    canvas.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: WIDTH, bottom: 24 * HOUR, width: WIDTH, height: 24 * HOUR, x: 0, y: 0 }) as DOMRect;
    act(() => void fireEvent.pointerMove(canvas, { buttons: 0, pointerType: "mouse", ...at(2, 9) }));
    await act(() => new Promise<void>((done) => requestAnimationFrame(() => done())));
    expect(shown(r.container)).not.toBeNull();

    r.rerender(<Kloq {...props} date={new Date(2026, 7, 19)} />);
    expect(shown(r.container)).toBeNull();
  });

  it("tracks the pointer on the live grid only, and not at all while the slot is the default", () => {
    const listen = vi.spyOn(EventTarget.prototype, "addEventListener");
    mount([], { components });
    expect(tracking(listen)).toBe(1);
    cleanup();
    listen.mockClear();

    mount([]);
    expect(tracking(listen)).toBe(0);
    listen.mockRestore();
  });
});

describe("<Kloq allDayLane={false}>", () => {
  afterEach(cleanup);

  const events: CalEvent[] = [
    timed("a", 2, 9, 10),
    { id: "d", title: "Offsite", allDay: true, start: "2026-08-12", end: "2026-08-13" },
  ];

  it("draws the lane and its chips by default", () => {
    const { container } = mount(events);
    expect(container.querySelector("[data-kloq-live-page] [data-cal-lane]")).not.toBeNull();
    expect(container.querySelector('[data-cal-event="d"]')).not.toBeNull();
  });

  it("leaves the lane out, on the live page and its copies, and keeps the timed events", () => {
    const { container, root } = mount(events, { allDayLane: false });
    expect(container.querySelector("[data-cal-lane]")).toBeNull();
    expect(container.querySelector('[data-cal-event="d"]')).toBeNull();
    expect(container.querySelector('[data-cal-event="a"]')).not.toBeNull();
    expect(container.textContent).not.toContain("Offsite");
    // an all-day event that is not drawn is not on the keyboard's path either
    act(() => void keydown(root, "ArrowDown"));
    expect(container.querySelector('[data-cal-event][aria-pressed="true"]')?.getAttribute("data-cal-event")).toBe("a");
  });

  it("still lists all-day events in the month view", () => {
    const { container } = mount(events, { allDayLane: false, view: "month" });
    // jsdom gives a day cell no height, so both of the 12th's events fold into its overflow count
    expect(container.textContent).toContain("+2 more");
  });
});

describe("<Kloq creatable={false}> keyboard slot picking", () => {
  afterEach(cleanup);

  const cursorOf = (container: HTMLElement) =>
    container.querySelector<HTMLElement>("[data-kloq-live-page] [data-cal-slot-cursor]");
  const politeOf = (container: HTMLElement) =>
    container.querySelector<HTMLElement>('[aria-live="polite"]');
  const flushFrame = () =>
    act(() => new Promise<void>((done) => requestAnimationFrame(() => done())));

  it("renders a focusable slot cursor only when creatable is false and onSlotClick is set", () => {
    const onSlotClick = vi.fn();
    expect(cursorOf(mount([], { creatable: false, onSlotClick }).container)).not.toBeNull();
    cleanup();
    expect(cursorOf(mount([], { creatable: true, onSlotClick }).container)).toBeNull();
    cleanup();
    expect(cursorOf(mount([], { creatable: false }).container)).toBeNull();
  });

  it("moves across open slots with arrow keys, announces each time, shows SlotPreview, and picks on Enter/Space", async () => {
    const onSlotClick = vi.fn();
    const Preview = vi.fn((props: SlotPreviewProps) => (
      <div data-testid="kb-preview" data-day={props.dayIndex} data-start={props.startMin} />
    ));
    // Open slots: Monday (10th) 9:00 and 10:00 (9:30 disabled), Tuesday (11th) closed, Wednesday (12th) 14:00
    const constraints = {
      isSlotDisabled: (slot: { start: Date }) => {
        const d = slot.start.getDate();
        const h = slot.start.getHours();
        const m = slot.start.getMinutes();
        if (d === 10 && m === 0 && (h === 9 || h === 10)) return false;
        if (d === 12 && m === 0 && h === 14) return false;
        return true;
      },
    };
    const { container } = mount([], {
      creatable: false,
      onSlotClick,
      constraints,
      snapMinutes: 30,
      defaultEventMinutes: 30,
      components: { SlotPreview: Preview },
    });

    const cursor = cursorOf(container)!;
    act(() => {
      cursor.focus();
    });
    await flushFrame();
    expect(cursor.getAttribute("aria-label")).toContain("10");
    expect(politeOf(container)?.textContent).toContain("10");
    expect(container.querySelector('[data-testid="kb-preview"]')?.getAttribute("data-start")).toBe(
      String(9 * 60),
    );

    // ArrowDown skips disabled 9:30 and lands on Monday 10:00
    act(() => void fireEvent.keyDown(cursor, { key: "ArrowDown" }));
    expect(container.querySelector('[data-testid="kb-preview"]')?.getAttribute("data-start")).toBe(
      String(10 * 60),
    );

    // ArrowRight skips closed Tuesday and lands on Wednesday 14:00
    act(() => void fireEvent.keyDown(cursor, { key: "ArrowRight" }));
    await flushFrame();
    const preview = container.querySelector('[data-testid="kb-preview"]');
    expect(preview?.getAttribute("data-day")).toBe("2");
    expect(preview?.getAttribute("data-start")).toBe(String(14 * 60));
    expect(politeOf(container)?.textContent).toContain("12");

    // Enter picks Wednesday 14:00
    act(() => void fireEvent.keyDown(cursor, { key: "Enter" }));
    expect(onSlotClick).toHaveBeenCalledTimes(1);
    expect(onSlotClick.mock.calls[0][0].start.getDate()).toBe(12);
    expect(hm(onSlotClick.mock.calls[0][0].start)).toBe("14:00");
    expect(hm(onSlotClick.mock.calls[0][0].end)).toBe("14:30");

    // ArrowLeft returns to Monday at closest open slot (10:00), Space also picks
    act(() => void fireEvent.keyDown(cursor, { key: "ArrowLeft" }));
    act(() => void fireEvent.keyDown(cursor, { key: " " }));
    expect(onSlotClick).toHaveBeenCalledTimes(2);
    expect(onSlotClick.mock.calls[1][0].start.getDate()).toBe(10);
    expect(hm(onSlotClick.mock.calls[1][0].start)).toBe("10:00");

    // Escape clears preview and blurs
    act(() => void fireEvent.keyDown(cursor, { key: "Escape" }));
    expect(container.querySelector('[data-testid="kb-preview"]')).toBeNull();
  });

  it("focuses the slot cursor on ArrowDown from the calendar root when there are no events", () => {
    const onSlotClick = vi.fn();
    const { container, root } = mount([], {
      creatable: false,
      onSlotClick,
      snapMinutes: 30,
    });
    const cursor = cursorOf(container)!;
    act(() => void keydown(root, "ArrowDown"));
    expect(document.activeElement).toBe(cursor);
  });

  it("announces no available times and ignores Enter when every slot is disabled", async () => {
    const onSlotClick = vi.fn();
    const { container } = mount([], {
      creatable: false,
      onSlotClick,
      constraints: { isSlotDisabled: () => true },
      snapMinutes: 60,
    });
    const cursor = cursorOf(container)!;
    act(() => {
      cursor.focus();
    });
    await flushFrame();
    expect(politeOf(container)?.textContent).toBe("No available times");
    act(() => void fireEvent.keyDown(cursor, { key: "Enter" }));
    expect(onSlotClick).not.toHaveBeenCalled();
  });
});
