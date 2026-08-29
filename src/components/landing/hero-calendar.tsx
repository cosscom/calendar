"use client";

import { useEffect, useMemo } from "react";
import { Kloq } from "kloq";
import { mockSeedEvents, registerMockAccounts } from "@/demo/mock-accounts";
import { useMediaQuery } from "@/hooks/use-media-query";
import { MiniEvent } from "./mini-event";

/** Wednesday of the current week — the seed's busiest day, so the phone hero isn't an empty grid. */
export function busyWeekday(): Date {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + 2);
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * The hero is the product: a real <Kloq> with the demo's seed events, ephemeral so
 * playing here never touches /demo's store. The grid's scrollport is wheel-inert
 * (overflow hidden) so the wheel keeps scrolling the page.
 */
export function HeroCalendar() {
  useEffect(() => registerMockAccounts(), []);
  const events = useMemo(() => mockSeedEvents(), []);
  const phone = useMediaQuery("max-sm");
  return (
    <div className="h-120 sm:h-132 [&_[data-craft=edge-scroll]]:overflow-y-hidden [&_[data-craft=edge-scroll]]:overscroll-auto">
      <Kloq
        key={phone ? "day" : "week"}
        defaultEvents={events}
        persistence={false}
        defaultView={phone ? "day" : "week"}
        defaultDate={phone ? busyWeekday() : undefined}
        responsive={!phone}
        designMode={false}
      >
        <Kloq.Toolbar />
      </Kloq>
    </div>
  );
}

/** What paints before the calendar bundle arrives: the same silhouette, no JavaScript. */
export function HeroFrame() {
  const hours = ["8 AM", "9 AM", "10 AM", "11 AM", "12 PM", "1 PM"];
  return (
    <div aria-hidden className="relative h-120 overflow-hidden sm:h-132">
      <div className="flex h-12 items-center gap-3 border-b px-4 text-sm text-muted-foreground">
        <span className="rounded-md border px-2 py-0.5 text-xs">Today</span>
        <span className="font-medium text-foreground">This week</span>
      </div>
      <div className="absolute inset-x-0 top-12 bottom-0 grid grid-cols-[3.5rem_1fr]">
        <div className="relative border-r">
          {hours.map((h, i) => (
            <span key={h} className="absolute right-2 -translate-y-1/2 text-[10px] text-muted-foreground" style={{ top: `${i * 64 + 32}px` }}>
              {h}
            </span>
          ))}
        </div>
        <div className="relative grid grid-cols-7 divide-x">
          {Array.from({ length: 7 }, (_, i) => (
            <div key={i} className="relative">
              {hours.map((_, j) => (
                <div key={j} className="absolute inset-x-0 border-t" style={{ top: `${j * 64 + 32}px` }} />
              ))}
            </div>
          ))}
          <MiniEvent color="violet" title="Standup" className="absolute left-[1%] top-[96px] h-8 w-[12%]" />
          <MiniEvent color="blue" title="Deep work" className="absolute left-[29.5%] top-[160px] h-24 w-[12%]" />
          <MiniEvent color="sky" title="Lunch with Sam" className="absolute left-[58%] top-[288px] h-14 w-[12%]" />
          <MiniEvent color="emerald" title="Ship it" className="absolute left-[72.5%] top-[224px] h-12 w-[12%]" />
        </div>
      </div>
    </div>
  );
}
