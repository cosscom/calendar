// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useViewNavigation } from "./use-view-navigation";

describe("swipe navigation", () => {
  afterEach(cleanup);

  const mount = () => renderHook(() => useViewNavigation({
    defaultDate: new Date(2026, 9, 21),
    weekStartsOn: 1,
    rangePadding: 0,
    rootRef: { current: null },
    onNavigate: vi.fn(),
    onViewSwitched: vi.fn(),
    announce: vi.fn(),
  }));

  it("shifts by days, keeps neighbours contiguous, and realigns on date selection", () => {
    const { result } = mount();
    expect(result.current.view.days[0].getDate()).toBe(19);
    act(() => result.current.shiftDays(2));
    expect(result.current.view.days[0].getDate()).toBe(21);
    expect(result.current.neighbours?.previous.days[0].getDate()).toBe(14);
    expect(result.current.neighbours?.next.days[0].getDate()).toBe(28);
    act(() => result.current.applyDate(new Date(2026, 9, 23)));
    expect(result.current.view.days[0].getDate()).toBe(19);
  });

  it("ignores zero shifts and realigns when stepping", () => {
    const { result } = mount();
    act(() => result.current.shiftDays(0));
    expect(result.current.view.days[0].getDate()).toBe(19);
    act(() => result.current.shiftDays(1));
    act(() => result.current.step(1));
    expect(result.current.view.days[0].getDate()).toBe(26);
  });
});

describe("range reporting", () => {
  afterEach(cleanup);

  const DAY = 86_400_000;
  const days = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / DAY);
  const mount = (view: "day" | "week" | "month", rangePadding: number) => {
    const onRangeChange = vi.fn<(start: Date, end: Date, visible: { start: Date; end: Date }) => void>();
    const onDateChange = vi.fn<(date: Date) => void>();
    const hook = renderHook(() => useViewNavigation({
      defaultView: view,
      defaultDate: new Date(2026, 9, 21),
      responsive: false,
      weekStartsOn: 1,
      rangePadding,
      onRangeChange,
      onDateChange,
      rootRef: { current: null },
      onNavigate: vi.fn(),
      onViewSwitched: vi.fn(),
      announce: vi.fn(),
    }));
    return { ...hook, onRangeChange, onDateChange, last: () => onRangeChange.mock.calls.at(-1)! };
  };

  it.each([
    ["day", 1, 1],
    ["week", 7, 7],
    ["month", 42, 1],
  ] as const)("hands a %s view's visible days over beside the padded range", (view, visibleDays, pad) => {
    const [start, end, visible] = mount(view, 1).last();
    expect(days(visible.start, visible.end)).toBe(visibleDays);
    expect([days(start, visible.start), days(visible.end, end)]).toEqual([pad, pad]);
  });

  it("reports a swipe as a date change and moves the visible range with it", () => {
    const { result, onDateChange, last } = mount("week", 0);
    act(() => result.current.shiftDays(2));
    expect(onDateChange).toHaveBeenCalledExactlyOnceWith(new Date(2026, 9, 21));
    const [start, end, visible] = last();
    expect(visible).toEqual({ start: new Date(2026, 9, 21), end: new Date(2026, 9, 28) });
    expect([start, end]).toEqual([new Date(2026, 9, 14), new Date(2026, 10, 4)]);
  });
});
