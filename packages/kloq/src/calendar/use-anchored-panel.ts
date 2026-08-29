import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { EASE_OUT, prefersReducedMotion } from "../lib/springs";

const PANEL_W = 320;
const GAP = 10;
const MARGIN = 8;

interface Pos {
  x: number;
  y: number;
  /** which side of the block the panel sits on */
  side: "right" | "left";
}

/** Fixed-position the panel beside its anchor block: entrance on mount, morph on re-anchor, re-clamp on scroll/resize. */
export function useAnchoredPanel(
  wrapRef: RefObject<HTMLDivElement | null>,
  getAnchor: (id: string) => HTMLElement | null,
  eventId: string,
) {
  const posRef = useRef<Pos>({ x: 0, y: 0, side: "right" });
  const mountedRef = useRef(false);

  const computePos = (anchor: DOMRect): Pos => {
    const wrap = wrapRef.current;
    const h = wrap?.offsetHeight ?? 200;
    let side: Pos["side"] = "right";
    let x = anchor.right + GAP;
    if (x + PANEL_W > window.innerWidth - MARGIN) {
      side = "left";
      x = anchor.left - GAP - PANEL_W;
      if (x < MARGIN) x = MARGIN; // extreme narrow: best effort
    }
    const y = Math.min(
      Math.max(anchor.top, MARGIN),
      Math.max(MARGIN, window.innerHeight - h - MARGIN),
    );
    return { x, y, side };
  };

  const applyPos = (p: Pos) => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    posRef.current = p;
    wrap.style.transform = `translate(${p.x}px, ${p.y}px)`;
    wrap.dataset.side = p.side;
  };

  const reanchor = (animate: boolean) => {
    const anchor = getAnchor(eventId);
    const wrap = wrapRef.current;
    if (!anchor || !wrap) return;
    const prev = posRef.current;
    const next = computePos(anchor.getBoundingClientRect());
    if (animate && !prefersReducedMotion()) {
      wrap.animate(
        [
          { transform: `translate(${prev.x}px, ${prev.y}px)` },
          { transform: `translate(${next.x}px, ${next.y}px)` },
        ],
        { duration: 200, easing: EASE_OUT },
      );
    }
    applyPos(next);
  };

  // entrance on first mount, morph on anchor change
  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    const anchor = getAnchor(eventId);
    if (!wrap || !anchor) return;

    if (!mountedRef.current) {
      mountedRef.current = true;
      const p = computePos(anchor.getBoundingClientRect());
      applyPos(p);
      const card = wrap.querySelector<HTMLElement>("[data-slot=card]");
      if (card) {
        card.style.transformOrigin = p.side === "right" ? "left top" : "right top";
        card.animate(
          prefersReducedMotion()
            ? [{ opacity: 0 }, { opacity: 1 }]
            : [
                {
                  opacity: 0,
                  transform: `scale(0.92) translateX(${p.side === "right" ? -8 : 8}px)`,
                },
                { opacity: 1, transform: "none" },
              ],
          { duration: prefersReducedMotion() ? 120 : 240, easing: EASE_OUT },
        );
      }
    } else {
      reanchor(true);
      const card = wrap.querySelector<HTMLElement>("[data-slot=card]");
      card?.animate([{ opacity: 0.5 }, { opacity: 1 }], {
        duration: 160,
        easing: "ease-out",
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId]);

  useEffect(() => {
    const onShift = () => reanchor(false);
    window.addEventListener("scroll", onShift, { capture: true, passive: true });
    window.addEventListener("resize", onShift, { passive: true });
    return () => {
      window.removeEventListener("scroll", onShift, { capture: true });
      window.removeEventListener("resize", onShift);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId]);

  // re-anchor on resize so the y clamp sees the new height; skipped while a drag drives position
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || typeof ResizeObserver === "undefined") return;
    let first = true;
    const ro = new ResizeObserver(() => {
      if (first) {
        first = false;
        return;
      }
      if (wrap.dataset.following !== undefined) return;
      reanchor(false);
    });
    ro.observe(wrap);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { reanchor };
}
