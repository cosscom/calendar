// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import type { KloqProps } from "./calendar-app";
import { Kloq } from "../kloq";
import type { CalEvent } from "../lib/calendar-types";
import { parseInstant } from "../lib/instant";
import { ANCHOR, keydown, timed } from "../test/fixtures";

function mount(events: CalEvent[], extra: KloqProps = {}) {
  const onEventsChange = vi.fn<(next: CalEvent[]) => void>();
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
  const press = (key: string, mods: Parameters<typeof keydown>[2] = {}) => act(() => void keydown(root, key, mods));
  const latest = (id: string) => onEventsChange.mock.calls.at(-1)?.[0].find((event) => event.id === id);
  return { ...r, root, press, latest };
}

const weekend = (day: Date) => day.getDay() === 0 || day.getDay() === 6;

describe("<Kloq> shadeDay", () => {
  afterEach(cleanup);

  it("draws no tint without the prop", () => {
    const { root } = mount([]);
    expect(root.querySelectorAll("[data-cal-dayshade]")).toHaveLength(0);
  });

  it("tints only the column of the day the host picks", () => {
    const saturday = new Date(2026, 7, 15).toDateString();
    const { root } = mount([], { shadeDay: (day) => day.toDateString() === saturday });
    const shaded = root.querySelectorAll<HTMLElement>("[data-kloq-live-page] [data-cal-dayshade]");

    expect(shaded).toHaveLength(1);
    expect(shaded[0].style.insetInlineStart).toBe(`${(5 * 100) / 7}%`);
  });

  it("still lets an event move into a tinted day", () => {
    const friday = timed("fri", 4, 9, 10);
    const { press, latest } = mount([friday], { shadeDay: weekend });
    press("ArrowDown");
    press("ArrowRight", { altKey: true });

    const moved = latest("fri");
    expect(moved && new Date(parseInstant(moved.start)).getDay()).toBe(6);
  });
});
