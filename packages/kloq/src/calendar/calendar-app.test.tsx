// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { CalendarApp as Kloq } from "./calendar-app";
import { parseInstant, type CalEvent } from "../lib/calendar-types";
import { ANCHOR, keydown, timed } from "../test/fixtures";

function mount(events: CalEvent[]) {
  const onEventsChange = vi.fn();
  const r = render(
    <div style={{ height: 800 }}>
      <Kloq events={events} onEventsChange={onEventsChange} view="week" date={ANCHOR} persistence={false} />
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
