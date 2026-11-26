/** First paint: open the grid at 7:30am and stagger the blocks in; re-open at the same spot when a time grid remounts. */
import { useLayoutEffect, type RefObject } from "react";
import { EASE_OUT, ms, prefersReducedMotion } from "../lib/springs";
import { useKloqSettings } from "./settings-context";

/** how far below its place a block starts its entrance */
const RISE_PX = 6;

export function useGridMount({
  rootRef,
  scrollRef,
  canvasRef,
  laneRef,
  isTimeGrid,
}: {
  rootRef: RefObject<HTMLElement | null>;
  scrollRef: RefObject<HTMLElement | null>;
  canvasRef: RefObject<HTMLElement | null>;
  laneRef: RefObject<HTMLElement | null>;
  isTimeGrid: boolean;
}) {
  const g = useKloqSettings();
  // where the grid opens: 7:30am, or the top of a day range that starts later
  const initialScrollTop = Math.max(0, g.minutesToPx(7.5 * 60));

  useLayoutEffect(() => {
    const scroll = scrollRef.current;
    // `=== 0`: with `ssr` the pre-paint script already scrolled, and hydration must not snap the user back
    if (scroll && scroll.scrollTop === 0) scroll.scrollTop = initialScrollTop;

    if (prefersReducedMotion()) return;
    const blocks = canvasRef.current
      ? [
          ...(laneRef.current?.querySelectorAll<HTMLElement>(
            "[data-cal-event]",
          ) ?? []),
          ...canvasRef.current.querySelectorAll<HTMLElement>("[data-cal-event]"),
        ]
      : [
          ...(rootRef.current?.querySelectorAll<HTMLElement>(
            "[data-cal-event]",
          ) ?? []),
        ];
    // A block that starts 6px low and sits against its scroller's floor makes the scroll area
    // taller for as long as the entrance runs: in a box that hugs its rows, scrollbars flash in
    // and out. Those blocks fade without the rise. Read every rect before the first animation.
    const scroller =
      (canvasRef.current && scrollRef.current) ||
      rootRef.current?.querySelector<HTMLElement>('[data-slot="timeline-scroll"]') ||
      scrollRef.current;
    const floor = scroller
      ? scroller.getBoundingClientRect().top - scroller.scrollTop + scroller.scrollHeight
      : Infinity;
    const rises = blocks.map((el) => el.getBoundingClientRect().bottom + RISE_PX <= floor);
    blocks.forEach((el, i) => {
      el.animate(
        [
          { opacity: 0, transform: rises[i] ? `translateY(${RISE_PX}px)` : "none" },
          { opacity: 1, transform: "none" },
        ],
        {
          duration: ms(260),
          delay: i * 20,
          easing: EASE_OUT,
          fill: "backwards",
        },
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // returning to a time grid remounts the scroller at 0 (midnight)
  useLayoutEffect(() => {
    const scroll = scrollRef.current;
    if (scroll && scroll.scrollTop === 0) scroll.scrollTop = initialScrollTop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTimeGrid]);
  return { initialScrollTop };
}
