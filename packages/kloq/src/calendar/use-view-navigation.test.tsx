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
