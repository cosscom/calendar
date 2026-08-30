"use client";

import { useState } from "react";
import { EVENT_COLORS, Kloq, type CalEvent } from "kloq";
import { PEOPLE, hoursByPerson, rosterEvents } from "./data";

export default function ShiftRosterExample() {
  const [events, setEvents] = useState<CalEvent[]>(() => rosterEvents());
  const hours = hoursByPerson(events);

  return (
    <div className="h-[36rem]">
      <Kloq
        view="week"
        weekStartsOn={1}
        density="compact"
        hourHeight={24}
        dayStartHour={6}
        dayEndHour={22}
        workingHours={false}
        responsive={{ mediumBreakpoint: 0 }}
        events={events}
        onEventsChange={setEvents}
        persistence={false}
        designMode={false}
        storage={false}
      >
        <Kloq.Toolbar>
          <Kloq.Nav />
          <span className="font-mono text-xs text-muted-foreground">Fernhill Café · 06–22</span>
        </Kloq.Toolbar>

        <ul className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-b px-4 py-2">
          {PEOPLE.map((p) => (
            <li key={p.id} className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
              <span
                aria-hidden
                className="size-2 rounded-full"
                style={{ backgroundColor: EVENT_COLORS[p.color].solid }}
              />
              <span className="text-foreground">{p.name}</span>
              <span>{p.role}</span>
              <span className="tabular-nums">{hours[p.id]}h</span>
            </li>
          ))}
        </ul>
      </Kloq>
    </div>
  );
}
