"use client";

/** "Jump to now" — a pill shown only while the now-line is off-screen. */

import { ArrowDown, ArrowUp } from "lucide-react";
import { memo, useEffect, useRef, useState } from "react";
import { cn } from "../lib/utils";
import { useKloqSettings } from "./settings-context";
import { useNowMinutes } from "./time-shade";
import { prefersReducedMotion } from "../lib/springs";

export interface JumpToNowProps {
  scrollRef: React.RefObject<HTMLDivElement | null>;
  /** -1 hides the pill entirely. */
  todayIndex: number;
  /** the calendar's own box is phone-width: the pill moves out of the thumb's way */
  narrow?: boolean;
}

/** Which way the now-line is off-screen (`null` = in view, or not on this page), and the spring scroll back to it. */
export function useJumpToNow({ scrollRef, todayIndex }: Pick<JumpToNowProps, "scrollRef" | "todayIndex">): {
  dir: "up" | "down" | null;
  jump: () => void;
} {
  const g = useKloqSettings();
  const minutes = useNowMinutes();
  const [dir, setDir] = useState<"up" | "down" | null>(null);
  const animRaf = useRef(0);

  // Read through a ref so scroll/resize listeners subscribe once per scroller.
  const compute = () => {
    const scroll = scrollRef.current;
    const off =
      minutes !== null && (minutes < g.dayStartMin || minutes > g.dayEndMin);
    if (!scroll || minutes === null || todayIndex < 0 || off) {
      setDir(null);
      return;
    }
    const nowPx = g.minutesToPx(minutes);
    const margin = 24;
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

  return { dir, jump };
}

/** Where the pill sits over the grid; shared by every rendering of it. */
export const jumpToNowFrame = (narrow: boolean) =>
  cn(
    "pointer-events-none absolute inset-x-0 bottom-3 z-30 flex",
    narrow ? "justify-end pr-3" : "justify-center",
  );

export const JumpToNow = memo(function JumpToNow({ scrollRef, todayIndex, narrow = false }: JumpToNowProps) {
  const g = useKloqSettings();
  const { dir, jump } = useJumpToNow({ scrollRef, todayIndex });
  if (dir === null) return null;
  return (
    <div className={jumpToNowFrame(narrow)}>
      <button
        type="button"
        className="pointer-events-auto inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-input bg-popover px-2 text-sm font-medium text-foreground shadow-md outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring sm:h-6 sm:text-xs [&_svg]:size-3.5"
        onClick={jump}
      >
        {dir === "up" ? <ArrowUp /> : <ArrowDown />}
        {g.t("grid_now_jump")}
      </button>
    </div>
  );
});
