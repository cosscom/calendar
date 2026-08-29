"use client";

/**
 * "Jump to now" — a pill that exists only while the now-line is off-screen,
 * pointing the way back. Clicking springs the scroll there with the same
 * damped-spring feel as the drag engine's settles (a real integrator on
 * scrollTop, not `behavior: "smooth"`).
 */

import { ArrowDown, ArrowUp } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "../ui/button";
import { useKloqSettings } from "./settings-context";
import { useNowMinutes } from "./time-shade";
import { prefersReducedMotion } from "../lib/springs";

interface JumpToNowProps {
  scrollRef: React.RefObject<HTMLDivElement | null>;
  /** -1 hides the pill entirely — "now" isn't on this view */
  todayIndex: number;
}

export function JumpToNow({ scrollRef, todayIndex }: JumpToNowProps) {
  const g = useKloqSettings();
  const minutes = useNowMinutes();
  const [dir, setDir] = useState<"up" | "down" | null>(null);
  const animRaf = useRef(0);

  // visibility: rAF-coalesced scroll math against the live now px. The math
  // reads through a ref so the scroll/resize listeners subscribe once per
  // scroller instead of churning on every 30s clock tick.
  const compute = () => {
    const scroll = scrollRef.current;
    // a clipped day range can exclude "now" from the canvas; there is then no
    // line to point at, so the pill stays away
    const off =
      minutes !== null && (minutes < g.dayStartMin || minutes > g.dayEndMin);
    if (!scroll || minutes === null || todayIndex < 0 || off) {
      setDir(null);
      return;
    }
    const nowPx = g.minutesToPx(minutes);
    const margin = 24; // the line must be comfortably inside, not clipped
    if (nowPx < scroll.scrollTop + margin) setDir("up");
    else if (nowPx > scroll.scrollTop + scroll.clientHeight - margin)
      setDir("down");
    else setDir(null);
  };
  const computeRef = useRef(compute);
  useEffect(() => {
    computeRef.current = compute;
  });

  useEffect(() => {
    computeRef.current();
  }, [minutes, todayIndex, g]);

  useEffect(() => {
    const scroll = scrollRef.current;
    if (!scroll) return;
    let raf = 0;
    const check = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => computeRef.current());
    };
    scroll.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      scroll.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
    };
  }, [scrollRef]);

  useEffect(() => () => cancelAnimationFrame(animRaf.current), []);

  if (dir === null) return null;

  const jump = () => {
    const scroll = scrollRef.current;
    if (!scroll || minutes === null) return;
    const target = Math.max(
      0,
      Math.min(
        g.minutesToPx(minutes) - scroll.clientHeight / 2,
        scroll.scrollHeight - scroll.clientHeight,
      ),
    );
    if (prefersReducedMotion()) {
      scroll.scrollTop = target;
      return;
    }
    // damped spring on scrollTop — same family as the engine's settles
    cancelAnimationFrame(animRaf.current);
    let x = scroll.scrollTop;
    let v = 0;
    const stiffness = 170;
    const damping = 26;
    let last = performance.now();
    const step = (t: number) => {
      const dt = Math.min(0.032, (t - last) / 1000);
      last = t;
      const a = stiffness * (target - x) - damping * v;
      v += a * dt;
      x += v * dt;
      if (Math.abs(target - x) < 0.5 && Math.abs(v) < 0.5) {
        scroll.scrollTop = target;
        return;
      }
      scroll.scrollTop = x;
      animRaf.current = requestAnimationFrame(step);
    };
    animRaf.current = requestAnimationFrame(step);
  };

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-3 z-30 flex justify-center">
      <Button
        variant="outline"
        size="xs"
        className="pointer-events-auto rounded-full shadow-md"
        onClick={jump}
      >
        {dir === "up" ? <ArrowUp /> : <ArrowDown />}
        Now
      </Button>
    </div>
  );
}
