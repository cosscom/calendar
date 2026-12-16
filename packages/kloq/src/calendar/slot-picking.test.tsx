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
