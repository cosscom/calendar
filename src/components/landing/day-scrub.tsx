"use client";

import { useEffect, useRef, useState } from "react";
import { MiniEvent, type MiniEventColor } from "./mini-event";

const DAY_START = 8 * 60;
const DAY_LENGTH = 10 * 60; // 8 AM – 6 PM

const EVENTS: { label: string; start: number; end: number; color: MiniEventColor }[] = [
  { label: "Standup", start: 540, end: 570, color: "violet" },
  { label: "Deep work", start: 600, end: 690, color: "blue" },
  { label: "Lunch with Sam", start: 720, end: 780, color: "sky" },
  { label: "Design review", start: 810, end: 870, color: "violet" },
  { label: "Vendor call", start: 930, end: 975, color: "amber" },
  { label: "Ship it", start: 1020, end: 1065, color: "emerald" },
];

const pct = (minute: number) =>
  `${(((minute - DAY_START) / DAY_LENGTH) * 100).toFixed(2)}%`;

const fmtMinute = (m: number) => {
  const h24 = Math.floor(m / 60);
  const h = ((h24 + 11) % 12) + 1;
  return `${h}:${String(m % 60).padStart(2, "0")} ${h24 < 12 ? "AM" : "PM"}`;
};

const fmtHour = (i: number) => `${((8 + i + 11) % 12) + 1} ${8 + i < 12 ? "AM" : "PM"}`;

/**
 * The one scroll-driven moment on the page: a tall section whose sticky
 * content stays put while scroll progress sweeps the now-line through a
 * ten-hour day. Scrubbing is direct manipulation, so it runs regardless of
 * reduced-motion; only the event pop transition is gated. Ghost outlines mark
 * where each block will land, so the not-yet-scrolled state reads as a plan,
 * not a bug.
 */
export function DayScrub() {
  const ref = useRef<HTMLElement>(null);
  const [minute, setMinute] = useState(DAY_START);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const total = r.height - window.innerHeight;
      const p = total > 0 ? Math.min(1, Math.max(0, -r.top / total)) : 0;
      el.style.setProperty("--day-progress", `${(p * 100).toFixed(3)}%`);
      setMinute(DAY_START + Math.round(p * DAY_LENGTH));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <section ref={ref} className="relative h-[170vh] [--day-progress:0%]">
      <div className="sticky top-0 flex h-dvh items-center overflow-hidden">
        <div className="mx-auto grid w-full max-w-6xl items-center gap-6 px-6 lg:grid-cols-2 lg:gap-16">
          <div>
            <h2 className="max-w-[20ch] font-heading text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
              Your day, to the minute.
            </h2>
            <p className="mt-4 max-w-xl text-pretty text-lg text-muted-foreground">
              Scroll — the calendar keeps up. Blocks land with the same spring
              they were dragged with, and the now-line never guesses.
            </p>
            <p className="mt-8 font-heading text-5xl font-semibold tabular-nums tracking-tight sm:text-6xl">
              {fmtMinute(minute)}
            </p>
            <p className="mt-2 text-base text-muted-foreground sm:text-sm">
              Tuesday, scrubbed by you.
            </p>
          </div>

          <div className="relative h-72 overflow-hidden rounded-xl border bg-card shadow-xs sm:h-100">
            <div className="absolute inset-x-0 inset-y-4">
              {Array.from({ length: 9 }, (_, i) => (
                <div
                  key={i}
                  className="absolute inset-x-0 border-t"
                  style={{ top: pct(DAY_START + (i + 1) * 60) }}
                />
              ))}
              {[0, 2, 4, 6, 8, 10].map((i) => (
                <span
                  key={i}
                  className="absolute left-2 -translate-y-1/2 bg-card px-1 text-[10px] font-medium text-muted-foreground"
                  style={{ top: pct(DAY_START + i * 60) }}
                >
                  {fmtHour(i)}
                </span>
              ))}

              {EVENTS.map((e) => (
                <div
                  key={e.label}
                  className="absolute left-14 right-3"
                  style={{
                    top: pct(e.start),
                    height: `${((e.end - e.start) / DAY_LENGTH) * 100}%`,
                  }}
                >
                  <div className="absolute inset-0 rounded-md border border-dashed border-muted-foreground/25" />
                  <MiniEvent
                    color={e.color}
                    title={e.label}
                    data-visible={minute >= e.start ? "" : undefined}
                    className="absolute inset-0 opacity-0 scale-90 data-visible:scale-100 data-visible:opacity-100 motion-safe:transition-[opacity,scale] motion-safe:duration-400 motion-safe:[transition-timing-function:cubic-bezier(0.34,1.56,0.64,1)]"
                  />
                </div>
              ))}

              <div className="absolute inset-x-0 top-(--day-progress)">
                <div className="absolute left-12 right-0 h-px bg-red-500" />
                <div className="absolute left-12 top-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
