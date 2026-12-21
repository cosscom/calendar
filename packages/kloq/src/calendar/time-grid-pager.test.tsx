// @vitest-environment jsdom
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { compactPagers } from "../lib/compact-pagers";
import { pagesNear, settledDays, startOffset, startScroll, TimeGridPager } from "./time-grid-pager";

const Scroller = ({ id }: { id: string }) => <div data-pager-scroll data-testid={id} />;
const placeholder = (offset: number) => <Scroller id={`far${offset}`} />;
const copy = (offset: number) => <Scroller id={`copy${offset}`} />;

function Pager({ page, columns = 7, onPage = () => {} }: { page: string; columns?: number; onPage?: (days: number) => void }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  return (
    <TimeGridPager
      enabled
      columns={columns}
      gutter={<Scroller id="gutter" />}
      page={page}
      onPage={onPage}
      scrollRef={scrollRef}
      copy={copy}
      placeholder={placeholder}
    >
      <div ref={scrollRef} data-testid="live" />
    </TimeGridPager>
  );
}

const el = (id: string) => screen.getByTestId(id);
const row = () => el("copy1").closest<HTMLElement>(".group\\/pager")!;

function scrollLive(top: number) {
  el("live").scrollTop = top;
  fireEvent.scroll(el("live"));
}

function pageRow() {
  fireEvent.wheel(row(), { deltaX: 40 });
  row().scrollLeft = 300;
  fireEvent.scroll(row());
}

describe("TimeGridPager", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("keeps the gutter, which is always on screen, with the live page on every scroll", () => {
    render(<Pager page="a" />);
    scrollLive(120);
    expect(el("gutter").scrollTop).toBe(120);
    scrollLive(240);
    expect(el("gutter").scrollTop).toBe(240);
  });

  it("leaves the off-screen copies until the scroll ends", () => {
    vi.useFakeTimers();
    render(<Pager page="a" />);
    scrollLive(120);
    scrollLive(240);
    for (const id of ["copy-1", "copy1", "far2", "far-4"]) expect(el(id).scrollTop).toBe(0);
    vi.advanceTimersByTime(200);
    for (const id of ["copy-1", "copy1", "far2", "far-4"]) expect(el(id).scrollTop).toBe(240);
  });

  it("brings the copies up to date the moment paging starts", () => {
    render(<Pager page="a" />);
    scrollLive(120);
    pageRow();
    expect(row().dataset.paging).toBe("");
    expect(el("copy1").scrollTop).toBe(120);
  });

  it("keeps the copies with a vertical flick still running while the row moves", () => {
    render(<Pager page="a" />);
    pageRow();
    scrollLive(80);
    expect(el("copy-1").scrollTop).toBe(80);
  });

  it("keeps the copies' elements, and their scroll, when a page lands", () => {
    const { rerender } = render(<Pager page="a" />);
    const copies = ["copy-1", "copy1", "far2", "far-3"].map(el);
    scrollLive(60);
    rerender(<Pager page="b" />);
    expect(["copy-1", "copy1", "far2", "far-3"].map(el)).toEqual(copies);
    expect(el("copy1").scrollTop).toBe(60);
  });

  describe("what counts as a landing", () => {
    const COLUMN = 100;

    function settledAt(left: number, gesture?: () => void) {
      vi.useFakeTimers();
      const onPage = vi.fn();
      render(<Pager page="a" onPage={onPage} />);
      const live = row().querySelector<HTMLElement>("[data-kloq-live-page]")!;
      vi.spyOn(live, "offsetLeft", "get").mockReturnValue(2800);
      vi.spyOn(row().querySelector("[data-pager-snap]")!, "getBoundingClientRect").mockReturnValue({ width: COLUMN } as DOMRect);
      gesture?.();
      row().scrollLeft = left;
      fireEvent.scroll(row());
      vi.advanceTimersByTime(200);
      return onPage;
    }

    it("a resize at launch that leaves the row 21 days off moves no date, and puts the row back", () => {
      const onPage = settledAt(2800 - 21 * COLUMN);
      expect(onPage).not.toHaveBeenCalled();
      expect(row().scrollLeft).toBe(2800);
      expect(row().dataset.paging).toBeUndefined();
    });

    it("a sideways wheel makes it a swipe", () => {
      const onPage = settledAt(2800 + 3 * COLUMN, () => fireEvent.wheel(row(), { deltaX: 40 }));
      expect(onPage).toHaveBeenCalledExactlyOnceWith(3);
    });

    it("so does a finger", () => {
      const onPage = settledAt(2800 - 2 * COLUMN, () => fireEvent.touchMove(row()));
      expect(onPage).toHaveBeenCalledExactlyOnceWith(-2);
    });

    it("a vertical wheel doesn't", () => {
      const onPage = settledAt(2800 + 3 * COLUMN, () => fireEvent.wheel(row(), { deltaY: 40 }));
      expect(onPage).not.toHaveBeenCalled();
    });

    it("a swipe that came to nothing doesn't count for a later resize", () => {
      const onPage = settledAt(2800, () => fireEvent.wheel(row(), { deltaX: 1 }));
      row().scrollLeft = 2800 - 21 * COLUMN;
      fireEvent.scroll(row());
      vi.advanceTimersByTime(200);
      expect(onPage).not.toHaveBeenCalled();
    });

    it("settledDays waits for a swipe between two days", () => {
      expect(settledDays(true, 150, COLUMN)).toBeNull();
      expect(settledDays(false, 150, COLUMN)).toBe(0);
    });
  });

  describe("a fast swipe", () => {
    const COLUMN = 100;

    function mounted() {
      const onPage = vi.fn();
      render(<Pager page="a" onPage={onPage} />);
      const scrollBy = vi.fn();
      row().scrollBy = scrollBy;
      vi.spyOn(row().querySelector<HTMLElement>("[data-kloq-live-page]")!, "offsetLeft", "get").mockReturnValue(2800);
      vi.spyOn(row().querySelector("[data-pager-snap]")!, "getBoundingClientRect").mockReturnValue({ width: COLUMN } as DOMRect);
      return { onPage, scrollBy };
    }

    function scrollTo(left: number) {
      fireEvent.wheel(row(), { deltaX: 40 });
      row().scrollLeft = left;
      fireEvent.scroll(row());
    }

    it("draws real pages where the row is, not around the live page", () => {
      mounted();
      scrollTo(2800 + 2.5 * 700);
      for (const id of ["copy1", "copy2", "copy3", "copy4"]) expect(el(id)).toBeTruthy();
      expect(screen.queryByTestId("copy-1")).toBeNull();
      expect(screen.queryByTestId("far2")).toBeNull();
      expect(el("far-1")).toBeTruthy();
    });

    it("renders nothing while it stays between the same two pages", () => {
      const copyPage = vi.fn(copy);
      function Counted() {
        const scrollRef = useRef<HTMLDivElement>(null);
        return (
          <TimeGridPager enabled columns={7} gutter={null} page="a" onPage={() => {}} scrollRef={scrollRef} copy={copyPage} placeholder={placeholder}>
            <div ref={scrollRef} data-testid="live" />
          </TimeGridPager>
        );
      }
      render(<Counted />);
      vi.spyOn(row().querySelector("[data-pager-snap]")!, "getBoundingClientRect").mockReturnValue({ width: COLUMN } as DOMRect);
      vi.spyOn(row().querySelector<HTMLElement>("[data-kloq-live-page]")!, "offsetLeft", "get").mockReturnValue(2800);
      scrollTo(2800 + 110);
      const calls = copyPage.mock.calls.length;
      scrollTo(2800 + 300);
      scrollTo(2800 + 500);
      expect(copyPage.mock.calls.length).toBe(calls);
    });

    it("goes back to the middle before the end of the track, moving no date and leaving the pages under the viewport", () => {
      const { onPage, scrollBy } = mounted();
      const live = row().querySelector<HTMLElement>("[data-kloq-live-page]")!;
      const before = live.style.insetInlineStart;
      scrollTo(4500);
      expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ left: -1700, behavior: "instant" });
      expect(live.style.insetInlineStart).not.toBe(before);
      expect(live.style.insetInlineStart).toContain("calc(11 *");
      expect(onPage).not.toHaveBeenCalled();
    });

    it("doesn't go back again on the stale position a mid-flight write reads back", () => {
      const { scrollBy } = mounted();
      scrollTo(4500);
      scrollTo(4530);
      expect(scrollBy).toHaveBeenCalledTimes(1);
    });
  });

  it("collapses to the live page for a view transition, and back", () => {
    render(<Pager page="a" />);
    const restore = compactPagers();
    expect(row().dataset.pagerCompact).toBe("");
    restore();
    expect(row().dataset.pagerCompact).toBeUndefined();
  });

  describe("right to left", () => {
    const COLUMN = 100;
    const PAGE = 7 * COLUMN;
    // nine pages and a 64px gutter; the live page sits 28 columns from the track's right edge
    const TRACK = 9 * PAGE + 64;

    function mountedRtl(onPage = vi.fn(), dir = "rtl") {
      vi.useFakeTimers();
      const r = render(
        <div dir={dir} data-testid="host">
          <Pager page="a" onPage={onPage} />
        </div>,
      );
      const live = row().querySelector<HTMLElement>("[data-kloq-live-page]")!;
      vi.spyOn(live, "offsetLeft", "get").mockReturnValue(TRACK - 2800 - PAGE);
      vi.spyOn(live, "offsetWidth", "get").mockReturnValue(PAGE);
      vi.spyOn(live.parentElement!, "offsetWidth", "get").mockReturnValue(TRACK);
      vi.spyOn(row().querySelector("[data-pager-snap]")!, "getBoundingClientRect").mockReturnValue({ width: COLUMN } as DOMRect);
      const settleAt = (scrollLeft: number, gesture?: () => void) => {
        gesture?.();
        row().scrollLeft = scrollLeft;
        fireEvent.scroll(row());
        vi.advanceTimersByTime(200);
      };
      const turnRtl = () => el("host").setAttribute("dir", "rtl");
      return { ...r, onPage, settleAt, turnRtl };
    }

    it("places the pages and the gutter from the inline start", () => {
      mountedRtl();
      const live = row().querySelector<HTMLElement>("[data-kloq-live-page]")!;
      expect(live.style.insetInlineStart).toContain("calc(28 *");
      expect(live.style.left).toBe("");
    });

    it("scrolls to the live page with a negative scrollLeft", () => {
      const { rerender } = mountedRtl();
      rerender(
        <div dir="rtl">
          <Pager page="b" />
        </div>,
      );
      expect(row().scrollLeft).toBe(-2800);
    });

    it("a swipe towards the left lands on a later day", () => {
      const { onPage, settleAt } = mountedRtl();
      settleAt(-(2800 + 3 * COLUMN), () => fireEvent.wheel(row(), { deltaX: -40 }));
      expect(onPage).toHaveBeenCalledExactlyOnceWith(3);
    });

    it("a swipe towards the right lands on an earlier day", () => {
      const { onPage, settleAt } = mountedRtl();
      settleAt(-(2800 - 2 * COLUMN), () => fireEvent.touchMove(row()));
      expect(onPage).toHaveBeenCalledExactlyOnceWith(-2);
    });

    it("a resize that leaves the row off moves no date, and puts the row back", () => {
      const { onPage, settleAt } = mountedRtl();
      settleAt(-(2800 - 21 * COLUMN));
      expect(onPage).not.toHaveBeenCalled();
      expect(row().scrollLeft).toBe(-2800);
    });

    it("a swipe after the page turns right to left lands the right way", () => {
      const { onPage, settleAt, turnRtl } = mountedRtl(vi.fn(), "ltr");
      turnRtl();
      settleAt(-(2800 + 3 * COLUMN), () => fireEvent.wheel(row(), { deltaX: -40 }));
      expect(onPage).toHaveBeenCalledExactlyOnceWith(3);
    });

    it("a resize after the page turns right to left keeps the live page in view", () => {
      const resizes: ResizeObserverCallback[] = [];
      vi.stubGlobal(
        "ResizeObserver",
        class {
          constructor(callback: ResizeObserverCallback) {
            resizes.push(callback);
          }
          observe() {}
          unobserve() {}
          disconnect() {}
        },
      );
      try {
        const { turnRtl } = mountedRtl(vi.fn(), "ltr");
        turnRtl();
        row().scrollLeft = 0;
        for (const callback of resizes) callback([], {} as ResizeObserver);
        expect(row().scrollLeft).toBe(-2800);
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("startScroll converts between scrollLeft and the scroll from the inline start, either way", () => {
      expect(startScroll(-2800, true)).toBe(2800);
      expect(startScroll(2800, true)).toBe(-2800);
      expect(startScroll(2800, false)).toBe(2800);
      expect(startScroll(startScroll(-150, true), true)).toBe(-150);
    });

    it("startOffset measures a page from its track's inline start", () => {
      const live = { offsetLeft: TRACK - 2800 - PAGE, offsetWidth: PAGE };
      expect(startOffset(live, TRACK, true)).toBe(2800);
      expect(startOffset(live, TRACK, false)).toBe(TRACK - 2800 - PAGE);
      expect(startOffset({ offsetLeft: 2800, offsetWidth: PAGE }, TRACK, false)).toBe(2800);
    });
  });

  it("pagesNear takes the pages on screen and one further each way", () => {
    expect(pagesNear(0)).toEqual({ lo: -1, hi: 1 });
    expect(pagesNear(0.004)).toEqual({ lo: -1, hi: 1 });
    expect(pagesNear(2.5)).toEqual({ lo: 1, hi: 4 });
    expect(pagesNear(-1.2)).toEqual({ lo: -3, hi: 0 });
  });

  it("bounds the track to nine pages, however wide a window it's in", () => {
    for (const columns of [1, 7]) {
      const { unmount } = render(<Pager page="a" columns={columns} />);
      expect(row().querySelectorAll("[data-pager-snap]")).toHaveLength(9 * columns);
      const track = row().firstElementChild as HTMLElement;
      expect(track.style.width).toContain(`calc(${9 * columns} *`);
      unmount();
    }
  });

  it("never touches the snap list: WebKit re-snaps by index into it", () => {
    const { rerender } = render(<Pager page="a" />);
    const snaps = () => Array.from(row().querySelectorAll("[data-pager-snap]"));
    const before = snaps();
    rerender(<Pager page="b" />);
    expect(snaps()).toEqual(before);
  });
});
