// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import type { KloqProps } from "./calendar-app";
import { KloqNav, KloqToolbar } from "./chrome";
import type { SlotPreviewProps } from "./slots";
import { Kloq } from "../kloq";
import { parseInstant, type CalEvent } from "../lib/calendar-types";
import { resetMotion, setMotion } from "../lib/springs";
import { ANCHOR, keydown, timed } from "../test/fixtures";
import { captureSnapshot, playRangeSlide, playViewMorph } from "./view-morph";

/**
 * The calendar in a right-to-left page: the week runs from the right, so Monday's column is the
 * canvas's rightmost and the next day is to the left of the one before it.
 */

const WIDTH = 700;
const HOUR = 64;
const COLUMN = WIDTH / 7;

/** The middle of weekday column `day` (0 = Monday) as a right-to-left canvas lays it out. */
const at = (day: number, hour: number, minute = 0) => ({
  clientX: WIDTH - (day + 0.5) * COLUMN,
  clientY: (hour + minute / 60) * HOUR,
});

function mount(events: CalEvent[], extra: KloqProps = {}, children?: React.ReactNode, dir = "rtl") {
  const onEventsChange = vi.fn<(next: CalEvent[]) => void>();
  const r = render(
    <div dir={dir} style={{ height: 800 }}>
      <Kloq
        events={events}
        onEventsChange={onEventsChange}
        view="week"
        date={ANCHOR}
        persistence={false}
        hourHeight={HOUR}
        zoom={4}
        {...extra}
      >
        {children}
      </Kloq>
    </div>,
  );
  const root = r.container.querySelector<HTMLElement>("[data-kloq-root]")!;
  const canvas = r.container.querySelector<HTMLElement>("[data-kloq-live-page] [data-cal-canvas]");
  // jsdom lays nothing out: the grid is given the box a browser would measure
  if (canvas)
    canvas.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: WIDTH, bottom: 24 * HOUR, width: WIDTH, height: 24 * HOUR, x: 0, y: 0 }) as DOMRect;
  act(() => {
    root.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
  });
  const press = (target: Element, point: { clientX: number; clientY: number }) =>
    act(() => void fireEvent.pointerDown(target, { button: 0, pointerId: 1, ...point }));
  const move = (point: { clientX: number; clientY: number }) =>
    act(() => void fireEvent.pointerMove(window, { pointerId: 1, buttons: 1, ...point }));
  const release = (point: { clientX: number; clientY: number }) =>
    act(() => void fireEvent.pointerUp(window, { pointerId: 1, ...point }));
  const hover = async (point: { clientX: number; clientY: number }) => {
    act(() => void fireEvent.pointerMove(canvas!, { buttons: 0, pointerType: "mouse", ...point }));
    await act(() => new Promise<void>((done) => requestAnimationFrame(() => done())));
  };
  const key = (name: string, mods: Parameters<typeof keydown>[2] = {}) => act(() => void keydown(root, name, mods));
  const latest = (id: string) => onEventsChange.mock.calls.at(-1)?.[0].find((event) => event.id === id);
  const turn = (next: string) => r.container.firstElementChild!.setAttribute("dir", next);
  return { ...r, root, canvas: canvas!, onEventsChange, press, move, release, hover, key, latest, turn };
}

const day = (event: CalEvent | undefined) => event && new Date(parseInstant(event.start)).getDate();

describe("<Kloq> time grid right to left", () => {
  afterEach(cleanup);

  it("places events from the inline start", () => {
    const { container } = mount([timed("tue", 1, 9, 10)]);
    const block = container.querySelector<HTMLElement>('[data-kloq-live-page] [data-cal-event="tue"]')!;
    expect(block.style.insetInlineStart).toBe("calc(14.2857% + 2px)");
    expect(block.style.left).toBe("");
  });

  it("reports a click on the canvas's right edge as Monday", () => {
    const onSlotClick = vi.fn();
    const { canvas, press, release } = mount([], { onSlotClick });
    press(canvas, at(0, 9));
    release(at(0, 9));
    expect(onSlotClick.mock.calls[0][0].start.getDate()).toBe(10);
  });

  it("previews the slot under the pointer", async () => {
    const Preview = vi.fn((props: SlotPreviewProps) => <div data-testid="preview" style={props.style} />);
    const { container, hover } = mount([], { components: { SlotPreview: Preview } });
    await hover(at(5, 9));
    expect(Preview.mock.calls.at(-1)![0].dayIndex).toBe(5);
    const box = container.querySelector<HTMLElement>('[data-testid="preview"]')!;
    expect(box.style.insetInlineStart).toBe(`${(5 / 7) * 100}%`);
  });
});

describe("<Kloq> dragging right to left", () => {
  afterEach(cleanup);

  it("creates a dragged event on the day under the pointer", () => {
    const { canvas, press, move, release, onEventsChange } = mount([]);
    press(canvas, at(5, 9));
    move(at(5, 10));
    move(at(5, 11));
    release(at(5, 11));
    const made = onEventsChange.mock.calls.at(-1)?.[0][0];
    expect(day(made)).toBe(15);
  });

  it("moves a dragged event to the day under the pointer", async () => {
    // without the settle animation, which jsdom never finishes, a drop commits at once
    setMotion({ reducedMotion: true });
    try {
      const { container, press, move, release, latest } = mount([timed("tue", 1, 9, 10)]);
      const block = container.querySelector<HTMLElement>('[data-kloq-live-page] [data-cal-event="tue"]')!;
      press(block, at(1, 9, 30));
      move(at(2, 9, 30));
      move(at(4, 9, 30));
      // a move lands where the last frame put it
      await act(() => new Promise<void>((done) => requestAnimationFrame(() => done())));
      release(at(4, 9, 30));
      expect(day(latest("tue"))).toBe(14);
    } finally {
      resetMotion();
    }
  });
});

describe("<Kloq> keys right to left", () => {
  afterEach(cleanup);

  it("⌥← moves the selected event to the next day", () => {
    const { key, latest } = mount([timed("tue", 1, 9, 10)]);
    key("ArrowDown");
    key("ArrowLeft", { altKey: true });
    expect(day(latest("tue"))).toBe(12);
  });

  it("⌥→ moves the selected event to the day before", () => {
    const { key, latest } = mount([timed("tue", 1, 9, 10)]);
    key("ArrowDown");
    key("ArrowRight", { altKey: true });
    expect(day(latest("tue"))).toBe(10);
  });

  it("← with nothing selected steps to the next week", () => {
    const onDateChange = vi.fn();
    const { key } = mount([], { onDateChange });
    key("ArrowLeft");
    expect(onDateChange.mock.calls[0][0].getDate()).toBe(ANCHOR.getDate() + 7);
  });

  it("← takes the keyboard slot picker to the next day", () => {
    const onSlotClick = vi.fn();
    const { container } = mount([], { creatable: false, onSlotClick, snapMinutes: 30 });
    const cursor = container.querySelector<HTMLElement>("[data-kloq-live-page] [data-cal-slot-cursor]")!;
    act(() => cursor.focus());
    act(() => void fireEvent.keyDown(cursor, { key: "ArrowLeft" }));
    act(() => void fireEvent.keyDown(cursor, { key: "Enter" }));
    expect(onSlotClick.mock.calls[0][0].start.getDate()).toBe(11);
  });
});

describe("<Kloq> toolbar after a live change of direction", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const toolbar = (
    <KloqToolbar>
      <KloqNav />
    </KloqToolbar>
  );

  it("points the chevrons the way the page reads now, not the way it read at mount", () => {
    const { container, turn } = mount([], {}, toolbar);
    turn("ltr");
    const previous = container.querySelector('[aria-label="Previous week"] svg')!;
    const next = container.querySelector('[aria-label="Next week"] svg')!;
    // a CSS turn, so it follows `dir` without a render
    expect(previous.getAttribute("class")).toContain("chevron-left");
    expect(previous.getAttribute("class")).toContain("rtl:rotate-180");
    expect(next.getAttribute("class")).toContain("chevron-right");
    expect(next.getAttribute("class")).toContain("rtl:rotate-180");
  });

  it("slides the title in from the left for the next range once the page turns right to left", () => {
    // the 28th: the next week is in September, so the title changes
    const { container, turn } = mount([], { date: undefined, defaultDate: new Date(2026, 7, 28) }, toolbar, "ltr");
    turn("rtl");
    const animate = vi.spyOn(Element.prototype, "animate");
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Next week"]')!.click());
    const moves = animate.mock.calls.flatMap(([frames]) => (Array.isArray(frames) ? frames.map((frame) => frame.transform) : []));
    expect(moves).toContain("translateX(-8px)");
    expect(moves).not.toContain("translateX(8px)");
  });

  it("hints → for the previous range once the page turns right to left", async () => {
    const { container, turn } = mount([], {}, toolbar, "ltr");
    turn("rtl");
    const previous = container.querySelector<HTMLElement>('[aria-label="Previous week"]')!;
    await act(async () => {
      fireEvent.pointerEnter(previous, { pointerType: "mouse" });
      fireEvent.mouseEnter(previous);
      fireEvent.mouseMove(previous);
      await new Promise((done) => setTimeout(done, 800));
    });
    expect(document.querySelector('[data-slot="tooltip-popup"] kbd, [role="tooltip"] kbd')?.textContent).toBe("→");
  });
});

describe("<Kloq> command palette right to left", () => {
  afterEach(cleanup);

  const row = (label: string) =>
    Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find((el) => el.textContent?.includes(label))!;

  it("hints and points the range rows the way their arrow keys step", () => {
    const { container, key } = mount(
      [],
      {},
      <KloqToolbar>
        <KloqNav />
      </KloqToolbar>,
    );
    act(() => container.querySelector<HTMLElement>('[aria-label="Next week"]')!.focus());
    key("k", { metaKey: true });
    const previous = row("Previous range");
    const next = row("Next range");
    expect(previous.querySelector("kbd")?.textContent).toBe("→");
    expect(previous.querySelector("svg")?.getAttribute("class")).toContain("chevron-right");
    expect(next.querySelector("kbd")?.textContent).toBe("←");
    expect(next.querySelector("svg")?.getAttribute("class")).toContain("chevron-left");
  });
});

describe("view transitions right to left", () => {
  const box = (left: number, top: number, width: number, height: number) =>
    ({ x: left, y: top, left, top, width, height, right: left + width, bottom: top + height, toJSON: () => ({}) }) as DOMRect;

  function surface() {
    const root = document.body.appendChild(document.createElement("div"));
    root.setAttribute("dir", "rtl");
    const region = root.appendChild(document.createElement("div"));
    region.setAttribute("role", "region");
    const block = region.appendChild(document.createElement("div"));
    block.dataset.calEvent = "standup";
    block.style.position = "absolute";
    block.style.insetInlineStart = "calc(42% + 2px)";
    region.getBoundingClientRect = () => box(0, 0, 1000, 800);
    return { root, region, block };
  }

  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it("flies a block's ghost from where it is drawn, not from its inline start", () => {
    const { root, region, block } = surface();
    block.getBoundingClientRect = () => box(600, 100, 300, 60);
    const before = captureSnapshot(root);
    block.getBoundingClientRect = () => box(400, 100, 130, 60);
    playViewMorph(root, before);
    const ghost = region.querySelector<HTMLElement>("[data-cal-morph] > *")!;
    expect(ghost.style.left).toBe("400px");
    expect(ghost.style.insetInlineStart).toBe("");
  });

  it("slides the next range in from the left", () => {
    const { region } = surface();
    const animate = vi.spyOn(region, "animate");
    playRangeSlide(region, 1);
    expect((animate.mock.calls[0][0] as Keyframe[])[0].transform).toBe("translateX(-12px)");
  });
});

describe("<Kloq> month view right to left", () => {
  afterEach(cleanup);

  it("places a chip in its day's column from the inline start", () => {
    const { container } = mount([timed("tue", 1, 9, 10)], { view: "month" });
    const chip = container.querySelector<HTMLElement>('[data-cal-event="tue"]')!;
    // Tuesday is the second column of a week that starts on Monday
    expect(chip.style.insetInlineStart).toBe("calc(14.2857% + 3px)");
    expect(chip.style.left).toBe("");
  });

  it("lifts a dragged chip from where it is drawn, not from its inline start", () => {
    document.elementsFromPoint ??= () => [];
    const { container } = mount([timed("tue", 1, 9, 10)], { view: "month" });
    const chip = container.querySelector<HTMLElement>('[data-cal-event="tue"]')!;
    act(() => {
      fireEvent.pointerDown(chip, { button: 0, pointerId: 1, clientX: 300, clientY: 200 });
      fireEvent.pointerMove(chip, { pointerId: 1, clientX: 340, clientY: 200 });
    });
    const lift = document.querySelector<HTMLElement>("[data-cal-lift]")!;
    // a kept inline start would resolve to `right` and win over the lift's `left`
    expect(lift.style.position).toBe("fixed");
    expect(lift.style.insetInlineStart).toBe("");
    act(() => void fireEvent.pointerCancel(chip, { pointerId: 1 }));
  });

  it("← moves focus to the next day", () => {
    const { container } = mount([], { view: "month" });
    const first = container.querySelector<HTMLElement>("[data-month-open]")!;
    const from = Number(first.dataset.monthOpen);
    act(() => first.focus());
    act(() => void fireEvent.keyDown(first, { key: "ArrowLeft" }));
    expect(Number((document.activeElement as HTMLElement).dataset.monthOpen)).toBe(from + 1);
  });
});
