// @vitest-environment jsdom
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { settledDays, TimeGridPager } from "./time-grid-pager";

const Scroller = ({ id }: { id: string }) => <div data-pager-scroll data-testid={id} />;
const noPlaceholder = (offset: number) => <Scroller id={`far${offset}`} />;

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
      previous={<Scroller id="previous" />}
      next={<Scroller id="next" />}
      placeholder={noPlaceholder}
    >
      <div ref={scrollRef} data-testid="live" />
    </TimeGridPager>
  );
}

const el = (id: string) => screen.getByTestId(id);
const row = () => el("next").closest<HTMLElement>(".group\\/pager")!;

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
    for (const id of ["previous", "next", "far2", "far-4"]) expect(el(id).scrollTop).toBe(0);
    vi.advanceTimersByTime(200);
    for (const id of ["previous", "next", "far2", "far-4"]) expect(el(id).scrollTop).toBe(240);
  });

  it("brings the copies up to date the moment paging starts", () => {
    render(<Pager page="a" />);
    scrollLive(120);
    pageRow();
    expect(row().dataset.paging).toBe("");
    expect(el("next").scrollTop).toBe(120);
  });

  it("keeps the copies with a vertical flick still running while the row moves", () => {
    render(<Pager page="a" />);
    pageRow();
    scrollLive(80);
    expect(el("previous").scrollTop).toBe(80);
  });

  it("keeps the copies' elements, and their scroll, when a page lands", () => {
    const { rerender } = render(<Pager page="a" />);
    const copies = ["previous", "next", "far2", "far-3"].map(el);
    scrollLive(60);
    rerender(<Pager page="b" />);
    expect(["previous", "next", "far2", "far-3"].map(el)).toEqual(copies);
    expect(el("next").scrollTop).toBe(60);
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
