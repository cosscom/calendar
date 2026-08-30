"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatViewTitle, Kloq, useIsClient, useKloq, type CalEvent } from "kloq";
import { Button } from "@/components/ui/button";
import { monthEvents } from "./data";

/** One bar for both instances — `useKloq()` reads whichever `<Kloq>` it is inside. */
function Bar() {
  const k = useKloq();
  return (
    <div className="flex items-center gap-0.5 border-b px-2 py-1.5">
      <Button variant="ghost" size="icon-xs" aria-label="Previous" onClick={() => k.step(-1)}>
        <ChevronLeft />
      </Button>
      <Button variant="ghost" size="icon-xs" aria-label="Next" onClick={() => k.step(1)}>
        <ChevronRight />
      </Button>
      <span className="ml-1 truncate font-mono text-xs" suppressHydrationWarning>
        {formatViewTitle(k.view, undefined, { short: true })}
      </span>
      <Button variant="ghost" size="xs" className="ml-auto text-muted-foreground" disabled={k.atToday} onClick={k.goToday}>
        Today
      </Button>
    </div>
  );
}

export default function LinkedCalendarsExample() {
  const [date, setDate] = useState(() => new Date());
  const [events, setEvents] = useState<CalEvent[]>(() => monthEvents(new Date()));
  const isClient = useIsClient();

  const shared = {
    date,
    onDateChange: setDate,
    events,
    onEventsChange: setEvents,
    responsive: false,
    persistence: false,
    designMode: false,
    storage: false,
  } as const;

  return (
    <div>
      <header className="flex items-center justify-between border-b px-4 py-2 font-mono text-xs text-muted-foreground">
        <span>shared date</span>
        <span className="text-foreground tabular-nums">
          {isClient
            ? date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" })
            : ""}
        </span>
        <span className="tabular-nums">{events.length} events</span>
      </header>
      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="h-[24rem] border-b lg:h-[28rem] lg:border-b-0 lg:border-r">
          <Kloq view="month" {...shared}>
            <Bar />
          </Kloq>
        </div>
        <div className="h-[28rem]">
          <Kloq view="day" {...shared}>
            <Bar />
          </Kloq>
        </div>
      </div>
    </div>
  );
}
