import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { useLatest } from "../lib/use-latest";

// momentum keeps scrolling ~16 ms apart; this long with none and the page has landed
const SETTLE_MS = 140;
// a fast flick's momentum can carry past the copies; pages this far out get a placeholder so it never shows blank
const REACH = 4;
// pages either side of the middle, and so the whole track: WebKit rasterizes it as one image on leaving the view, at
// 4 bytes a pixel, and 101 pages peaked at 8.3 GB in the signed app
const SPAN = REACH;
// pages a flick always has left; with less, a landing goes back to the middle
const ROOM = 2;
const SCROLLER = "[data-pager-scroll]";

const PAGE = "absolute inset-y-0 flex min-h-0 flex-col";
const at = (n: number, column: string) => ({ left: `calc(${n} * ${column})`, width: "100cqw" });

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
  previous,
  next,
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
  previous: ReactNode;
  next: ReactNode;
  /** the page `offset` pages from the live one, for those beyond the copies */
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
  const slots = (2 * SPAN + 1) * columns;
  const lastSlot = slots - columns;
  const middle = SPAN * columns;
  const column = `((100cqw - var(--kloq-gutter-width) - var(--kloq-scrollbar-width, 0px)) / ${columns})`;

  // the list never changes: WebKit re-snaps to the same index after a layout, so one that slid with the
  // live page would carry the row a slot on from each landing
  const snapPoints = useMemo(
    () =>
      Array.from({ length: slots }, (_, n) => (
        <div key={n} data-pager-snap aria-hidden className="pointer-events-none absolute inset-y-0 snap-start" style={{ left: `calc(${n} * ${column})`, width: `calc(${column})` }} />
      )),
    [slots, column],
  );

  // the live page's slot follows the date in the same render, never a frame later
  const [shown, setShown] = useState({ page, slot: middle, columns });
  let slot = shown.slot;
  if (page !== shown.page || columns !== shown.columns) {
    const moved = swiped.current && columns === shown.columns ? shown.slot + swiped.current : middle;
    slot = moved >= ROOM * columns && moved <= lastSlot - ROOM * columns ? moved : middle;
    setShown({ page, slot, columns });
  }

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
    // a swipe already put the live page where the row is; anything else jumps to it
    if (!swiped.current || Math.abs(row.scrollLeft - live.offsetLeft) >= 2) row.scrollLeft = live.offsetLeft;
    swiped.current = 0;
    followers.current = {
      gutter: gutterRef.current?.querySelector<HTMLElement>(SCROLLER) ?? null,
      copies: Array.from(row.querySelectorAll<HTMLElement>(SCROLLER)),
    };
    followGutter();
    followCopies();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, enabled]);

  useEffect(() => {
    const row = rowRef.current;
    const scroller = scrollRef.current;
    if (!enabled || !row) return;
    let timer = 0;
    let scrolled = 0;
    let swiping = false;
    const settle = () => {
      const live = liveRef.current;
      if (!live || swiped.current) return;
      const off = row.scrollLeft - live.offsetLeft;
      const width = row.querySelector<HTMLElement>("[data-pager-snap]")?.getBoundingClientRect().width ?? 0;
      if (!width) return;
      const days = settledDays(swiping, off, width);
      if (days === null) return;
      swiping = false;
      delete row.dataset.paging;
      if (!days) {
        if (Math.abs(off) >= 2) row.scrollLeft = live.offsetLeft;
        return;
      }
      swiped.current = days;
      onPageRef.current(days);
    };
    const onScroll = () => {
      const live = liveRef.current;
      if (swiping && live && Math.abs(row.scrollLeft - live.offsetLeft) >= 2 && !("paging" in row.dataset)) {
        row.dataset.paging = "";
        followCopies();
      }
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
      if (live && !("paging" in row.dataset)) row.scrollLeft = live.offsetLeft;
    });
    resized.observe(row);
    // the track also changes with the scrollbar's width, which leaves the row as it is
    if (row.firstElementChild) resized.observe(row.firstElementChild);
    row.addEventListener("wheel", onWheel, { passive: true });
    row.addEventListener("touchmove", onGesture, { passive: true });
    row.addEventListener("scroll", onScroll, { passive: true });
    row.addEventListener("scrollend", settle);
    scroller?.addEventListener("scroll", onVerticalScroll, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(scrolled);
      resized.disconnect();
      row.removeEventListener("wheel", onWheel);
      row.removeEventListener("touchmove", onGesture);
      row.removeEventListener("scroll", onScroll);
      row.removeEventListener("scrollend", settle);
      scroller?.removeEventListener("scroll", onVerticalScroll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, scrollRef, onPageRef]);

  const placeholders = useMemo(() => {
    if (!enabled) return null;
    const out: ReactNode[] = [];
    for (let offset = -REACH; offset <= REACH; offset++) {
      const n = slot + offset * columns;
      if (Math.abs(offset) < 2 || n < 0 || n > lastSlot) continue;
      out.push(
        <div key={offset} inert aria-hidden className={PAGE} style={at(n, column)}>
          {placeholder(offset)}
        </div>,
      );
    }
    return out;
  }, [enabled, slot, placeholder, columns, lastSlot, column]);

  if (!enabled) return <div data-kloq-live-page className="flex min-h-0 flex-1 flex-col">{children}</div>;
  return (
    <div data-pager-root className="relative flex min-h-0 flex-1 flex-col [container-type:inline-size]">
    <div
      ref={rowRef}
      className="group/pager flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain [container-type:inline-size] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&_[data-pager-gutter]]:opacity-0"
    >
      {/* the live page first in the DOM, so searches from the root find its nodes before the copies' */}
      <div className="relative shrink-0" style={{ width: `calc(${slots} * ${column} + var(--kloq-gutter-width) + var(--kloq-scrollbar-width, 0px))` }}>
        {snapPoints}
        <div ref={liveRef} data-kloq-live-page className={`${PAGE} z-10 [&_[data-pager-strip]]:after:pointer-events-none [&_[data-pager-strip]]:after:absolute [&_[data-pager-strip]]:after:inset-y-0 [&_[data-pager-strip]]:after:right-0 [&_[data-pager-strip]]:after:z-10 [&_[data-pager-strip]]:after:w-(--kloq-scrollbar-width) [&_[data-pager-strip]]:after:bg-background`} style={at(slot, column)}>
          {children}
        </div>
        <div inert aria-hidden className={PAGE} style={at(slot - columns, column)}>
          {previous}
        </div>
        <div inert aria-hidden className={PAGE} style={at(slot + columns, column)}>
          {next}
        </div>
        {placeholders}
      </div>
    </div>
    <div ref={gutterRef} aria-hidden inert className="pointer-events-none absolute inset-y-0 left-0 z-20 w-(--kloq-gutter-width) overflow-hidden bg-background">
      <div className="flex h-full flex-col" style={{ width: "100cqw" }}>{gutter}</div>
    </div>
    </div>
  );
}
