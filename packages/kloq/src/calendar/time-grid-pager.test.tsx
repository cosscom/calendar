// @vitest-environment jsdom
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { TimeGridPager } from "./time-grid-pager";

const Scroller = ({ id }: { id: string }) => <div data-pager-scroll data-testid={id} />;
const noPlaceholder = (offset: number) => <Scroller id={`far${offset}`} />;

function Pager({ page, columns = 7 }: { page: string; columns?: number }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  return (
    <TimeGridPager
      enabled
      columns={columns}
      gutter={<Scroller id="gutter" />}
      page={page}
      onPage={() => {}}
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
