import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { useLatest } from "../lib/use-latest";
import { isRtl } from "../lib/inline-direction";

// momentum keeps scrolling ~16 ms apart; this long with none and the page has landed. Not `scrollend`:
// it can fire in the pause before the snap carries the row on to its day
const SETTLE_MS = 140;
// pages either side of the middle, and so the whole track
const SPAN = 4;
// pages a flick always has left; with less, the row goes back to the middle, mid-flight if need be
const ROOM = 2;
// a write to scrollLeft during momentum takes a frame or two to read back
const REBASE_MS = 100;
const UNSNAPPED_MS = 300;
const SCROLLER = "[data-pager-scroll]";
// real copies and placeholders each reuse their elements as pages are crossed; neither ever has this many at once
const COPY_POOL = 4;
const BLANK_POOL = 12;
const AT_REST = { lo: -1, hi: 1 };

const PAGE = "absolute inset-y-0 flex min-h-0 flex-col";
const pooled = (offset: number, size: number) => ((offset % size) + size) % size;
const at = (n: number, column: string) => ({ insetInlineStart: `calc(${n} * ${column})`, width: "100cqw" });

/**
 * Between `scrollLeft` and the row's scroll from its inline start, either way: right to left,
 * browsers count `scrollLeft` from 0 down.
 */
export function startScroll(scrollLeft: number, rtl: boolean): number {
  return rtl ? -scrollLeft : scrollLeft;
}

/** How far a page sits from its track's inline start, from its `offsetLeft`. */
export function startOffset(page: { offsetLeft: number; offsetWidth: number }, trackWidth: number, rtl: boolean): number {
  return rtl ? trackWidth - page.offsetLeft - page.offsetWidth : page.offsetLeft;
}

/** The `scrollLeft` that puts the live page at the row's inline start. */
function liveScrollLeft(live: HTMLElement, rtl: boolean): number {
  return startScroll(startOffset(live, live.parentElement?.offsetWidth ?? 0, rtl), rtl);
}

/**
 * The pages to draw for real around a scroll position, in pages from the live one: the one or two on
 * screen and one further each way.
 */
export function pagesNear(position: number): { lo: number; hi: number } {
  const rounded = Math.round(position);
  const on = Math.abs(position - rounded) < 0.01 ? { lo: rounded, hi: rounded } : { lo: Math.floor(position), hi: Math.ceil(position) };
  return { lo: on.lo - 1, hi: on.hi + 1 };
}

/**
 * The days a settled row has moved from the live page, or null while it's between two. A resize or
 * a late layout moves the row against the live page too, and only a swipe may move the date.
 */
export function settledDays(swiping: boolean, off: number, width: number): number | null {
  if (!swiping) return 0;
  const days = Math.round(off / width);
  return Math.abs(off - days * width) < 2 ? days : null;
}

/**
 * A native scroll-snap strip with fixed day-column snap points and overlapping page copies.
 * The live page follows the landed slot without moving the scroll position.
 */
export function TimeGridPager({
  enabled,
  columns,
  gutter,
  page,
  onPage,
  scrollRef,
  copy,
  placeholder,
  children,
}: {
  /** false: just the live page, as any other view */
  enabled: boolean;
  columns: number;
  gutter: ReactNode;
  /** changes whenever the live page shows another range */
  page: string;
  onPage: (days: number) => void;
  /** the live page's vertical scroller, which the copies follow */
  scrollRef: RefObject<HTMLDivElement | null>;
  /** the page `offset` pages from the live one, as it really is; only those near the scroll position are asked for */
  copy: (offset: number) => ReactNode;
  /** the same, cheap enough to draw every page of the track */
  placeholder: (offset: number) => ReactNode;
  children: ReactNode;
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  const liveRef = useRef<HTMLDivElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const followers = useRef<{ gutter: HTMLElement | null; copies: HTMLElement[] }>({ gutter: null, copies: [] });
  const onPageRef = useLatest(onPage);
  // the swipe that moved the date, until its render has landed
  const swiped = useRef(0);
  // columns to take off the scroll position, once the render that moves the pages by as much commits
  const rebased = useRef(0);
  const slots = (2 * SPAN + 1) * columns;
  const lastSlot = slots - columns;
  const middle = SPAN * columns;
  const column = `((100cqw - var(--kloq-gutter-width) - var(--kloq-scrollbar-width, 0px)) / ${columns})`;

  // the list never changes: WebKit re-snaps to the same index after a layout, so one that slid with the
  // live page would carry the row a slot on from each landing
  const snapPoints = useMemo(
    () =>
      Array.from({ length: slots }, (_, n) => (
        <div key={n} data-pager-snap aria-hidden className="pointer-events-none absolute inset-y-0 snap-start" style={{ insetInlineStart: `calc(${n} * ${column})`, width: `calc(${column})` }} />
      )),
    [slots, column],
  );

  // the live page's slot follows the date in the same render, never a frame later
  const [shown, setShown] = useState({ page, slot: middle, columns });
  const [nearby, setNearby] = useState(AT_REST);
  let near = nearby;
  let slot = shown.slot;
  if (page !== shown.page || columns !== shown.columns) {
    const moved = swiped.current && columns === shown.columns ? shown.slot + swiped.current : middle;
    slot = moved >= ROOM * columns && moved <= lastSlot - ROOM * columns ? moved : middle;
    setShown({ page, slot, columns });
    setNearby(AT_REST);
    near = AT_REST;
  }
  const geometry = useLatest({ columns, lastSlot, middle, near, slot });

  const followGutter = () => {
    const { gutter } = followers.current;
    if (gutter) gutter.scrollTop = scrollRef.current?.scrollTop ?? 0;
  };

  const followCopies = () => {
    const top = scrollRef.current?.scrollTop ?? 0;
    for (const el of followers.current.copies) el.scrollTop = top;
  };

  useLayoutEffect(() => {
    const row = rowRef.current;
    const live = liveRef.current;
    if (!enabled || !row || !live) return;
    const liveLeft = liveScrollLeft(live, isRtl(row));
    // a swipe already put the live page where the row is; anything else jumps to it
    if (!swiped.current || Math.abs(row.scrollLeft - liveLeft) >= 2) row.scrollLeft = liveLeft;
    swiped.current = 0;
  }, [page, enabled]);

  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!enabled || !row) return;
    followers.current = {
      gutter: gutterRef.current?.querySelector<HTMLElement>(SCROLLER) ?? null,
      copies: Array.from(row.querySelectorAll<HTMLElement>(SCROLLER)),
    };
    followGutter();
    followCopies();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, enabled, near.lo, near.hi, slot]);

  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row || !rebased.current) return;
    const width = row.querySelector("[data-pager-snap]")?.getBoundingClientRect().width ?? 0;
    // a delta rather than a position: the scroll has moved on from whatever the main thread last read
    row.scrollBy({ left: startScroll(-rebased.current * width, isRtl(row)), behavior: "instant" });
    rebased.current = 0;
  }, [slot]);

  useEffect(() => {
    const row = rowRef.current;
    const scroller = scrollRef.current;
    if (!enabled || !row) return;
    let timer = 0;
    let scrolled = 0;
    let unsnapped = 0;
    let swiping = false;
    let rebasedAt = -Infinity;
    const followPosition = (rtl: boolean) => {
      const live = liveRef.current;
      const width = row.querySelector("[data-pager-snap]")?.getBoundingClientRect().width ?? 0;
      if (!live || !width || performance.now() - rebasedAt < REBASE_MS) return;
      const { columns, lastSlot, middle, near, slot } = geometry.current;
      const at = startScroll(row.scrollLeft, rtl) / width;
      const next = pagesNear((at - slot) / columns);
      if (next.lo !== near.lo || next.hi !== near.hi) setNearby(next);
      if (at >= ROOM * columns && at <= lastSlot - ROOM * columns) return;
      const by = Math.round(at) - middle;
      rebased.current = by;
      rebasedAt = performance.now();
      setShown((cur) => ({ ...cur, slot: cur.slot - by }));
    };
    const settle = () => {
      const live = liveRef.current;
      if (!live || swiped.current) return;
      const rtl = isRtl(row);
      const width = row.querySelector<HTMLElement>("[data-pager-snap]")?.getBoundingClientRect().width ?? 0;
      if (!width) return;
      // in slots, not from the live page's offsetLeft: that's rounded, and a long flick can leave it far away
      const liveLeft = geometry.current.slot * width;
      const off = startScroll(row.scrollLeft, rtl) - liveLeft;
      const days = settledDays(swiping, off, width);
      window.clearTimeout(unsnapped);
      if (days === null) {
        // the browser snaps a gesture itself; anything else that stops between two days would stay there
        const nearest = liveLeft + Math.round(off / width) * width;
        unsnapped = window.setTimeout(() => row.scrollTo({ left: startScroll(nearest, rtl), behavior: "smooth" }), UNSNAPPED_MS);
        return;
      }
      swiping = false;
      delete row.dataset.paging;
      if (!days) {
        if (Math.abs(off) >= 2) row.scrollLeft = liveScrollLeft(live, rtl);
        return;
      }
      swiped.current = days;
      onPageRef.current(days);
    };
    const onScroll = () => {
      window.clearTimeout(unsnapped);
      const live = liveRef.current;
      // the direction is read where it is used, so a live change to `dir` pages the right way; only
      // while swiping, since a read per scroll event can force a style recalculation
      const rtl = swiping && isRtl(row);
      if (swiping && live && !("paging" in row.dataset) && Math.abs(row.scrollLeft - liveScrollLeft(live, rtl)) >= 2) {
        row.dataset.paging = "";
        followCopies();
      }
      if (swiping) followPosition(rtl);
      window.clearTimeout(timer);
      timer = window.setTimeout(settle, SETTLE_MS);
    };
    const onGesture = () => {
      swiping = true;
      window.clearTimeout(timer);
      timer = window.setTimeout(settle, SETTLE_MS);
    };
    const onWheel = (e: WheelEvent) => {
      if (e.deltaX !== 0) onGesture();
    };
    // the gutter is on screen; the copies aren't until the row moves, and a vertical flick can still be running when it does
    const onVerticalScroll = () => {
      followGutter();
      window.clearTimeout(scrolled);
      if ("paging" in row.dataset) followCopies();
      else scrolled = window.setTimeout(followCopies, SETTLE_MS);
    };
    // a resize moves every slot; keep the live page in view
    const resized = new ResizeObserver(() => {
      const live = liveRef.current;
      if (live && !("paging" in row.dataset)) row.scrollLeft = liveScrollLeft(live, isRtl(row));
    });
    resized.observe(row);
    // the track also changes with the scrollbar's width, which leaves the row as it is
    if (row.firstElementChild) resized.observe(row.firstElementChild);
    row.addEventListener("wheel", onWheel, { passive: true });
    row.addEventListener("touchmove", onGesture, { passive: true });
    row.addEventListener("scroll", onScroll, { passive: true });
    scroller?.addEventListener("scroll", onVerticalScroll, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(scrolled);
      window.clearTimeout(unsnapped);
      resized.disconnect();
      row.removeEventListener("wheel", onWheel);
      row.removeEventListener("touchmove", onGesture);
      row.removeEventListener("scroll", onScroll);
      scroller?.removeEventListener("scroll", onVerticalScroll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, scrollRef, onPageRef, geometry]);

  const placeholders = useMemo(() => {
    if (!enabled) return null;
    const out: ReactNode[] = [];
    const first = Math.ceil(-slot / columns);
    const last = Math.floor((lastSlot - slot) / columns);
    for (let offset = first; offset <= last; offset++) {
      if (offset === 0 || (offset >= near.lo && offset <= near.hi)) continue;
      out.push(
        <div key={pooled(offset, BLANK_POOL)} inert aria-hidden data-pager-blank className={PAGE} style={at(slot + offset * columns, column)}>
          {placeholder(offset)}
        </div>,
      );
    }
    return out;
  }, [enabled, slot, near.lo, near.hi, placeholder, columns, lastSlot, column]);

  const copies: ReactNode[] = [];
  for (let offset = near.lo; enabled && offset <= near.hi; offset++) {
    const n = slot + offset * columns;
    if (offset === 0 || n < 0 || n > lastSlot) continue;
    copies.push(
      <div key={pooled(offset, COPY_POOL)} inert aria-hidden data-pager-copy className={PAGE} style={at(n, column)}>
        {copy(offset)}
      </div>,
    );
  }

  if (!enabled) return <div data-kloq-live-page className="flex min-h-0 flex-1 flex-col">{children}</div>;
  return (
    <div data-pager-root className="relative flex min-h-0 flex-1 flex-col [container-type:inline-size]">
    <div
      ref={rowRef}
      data-pager-row
      className="group/pager flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain [container-type:inline-size] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&_[data-pager-gutter]]:opacity-0"
    >
      {/* the live page first in the DOM, so searches from the root find its nodes before the copies' */}
      <div data-pager-track className="relative shrink-0 overflow-clip" style={{ width: `calc(${slots} * ${column} + var(--kloq-gutter-width) + var(--kloq-scrollbar-width, 0px))` }}>
        {snapPoints}
        <div ref={liveRef} data-kloq-live-page className={`${PAGE} z-10`} style={at(slot, column)}>
          {children}
        </div>
        {copies}
        {placeholders}
      </div>
    </div>
    <div ref={gutterRef} aria-hidden inert className="pointer-events-none absolute inset-y-0 start-0 z-20 w-(--kloq-gutter-width) overflow-hidden bg-background">
      <div className="flex h-full flex-col" style={{ width: "100cqw" }}>{gutter}</div>
    </div>
    </div>
  );
}
