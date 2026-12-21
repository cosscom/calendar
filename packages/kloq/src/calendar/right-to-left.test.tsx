// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import type { KloqProps } from "./calendar-app";
import type { SlotPreviewProps } from "./slots";
import { Kloq } from "../kloq";
import { parseInstant, type CalEvent } from "../lib/calendar-types";
import { resetMotion, setMotion } from "../lib/springs";
import { ANCHOR, keydown, timed } from "../test/fixtures";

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

function mount(events: CalEvent[], extra: KloqProps = {}, children?: React.ReactNode) {
  const onEventsChange = vi.fn<(next: CalEvent[]) => void>();
  const r = render(
    <div dir="rtl" style={{ height: 800 }}>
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
  return { ...r, root, canvas: canvas!, onEventsChange, press, move, release, hover, key, latest };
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
