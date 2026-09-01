"use client";

import { useState } from "react";
import { EVENT_COLORS, Kloq, type CalEvent } from "kloq";
import { LANES, PEOPLE, STAFF_ADAPTER, hoursByPerson, rosterEvents, rosterWindow } from "./data";

export default function ShiftRosterExample() {
  const [events, setEvents] = useState<CalEvent[]>(() => rosterEvents());
  const [tlWindow] = useState(() => rosterWindow());
  const hours = hoursByPerson(events);

  return (
    <div className="h-[36rem]">
      <Kloq
        view="timeline"
        lanes={LANES}
        laneAdapter={STAFF_ADAPTER}
        timelineWindow={tlWindow}
        density="compact"
        workingHours={{ start: 6, end: 22 }}
        events={events}
        onEventsChange={setEvents}
        persistence={false}
        designMode={false}
        storage={false}
      >
        <Kloq.Toolbar>
          <span className="font-mono text-xs text-muted-foreground">Fernhill Café · this week, 5 staff</span>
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
