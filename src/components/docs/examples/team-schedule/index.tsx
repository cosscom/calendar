"use client";

import { useEffect, useState } from "react";
import { CalendarList, Kloq, isVisible, useCalendarSources } from "kloq";
import { ME, registerTeam, teamEvents } from "./data";

export default function TeamScheduleExample() {
  useEffect(() => registerTeam(), []);
  const [events] = useState(() => teamEvents());
  const { sources } = useCalendarSources();
  const shown = sources.filter(isVisible).length;

  return (
    <div className="flex h-[38rem] flex-col">
      <div className="flex flex-col gap-3 border-b px-4 py-3">
        <p className="flex items-center gap-3 font-mono text-xs text-muted-foreground">
          <span className="text-red-500 tabular-nums">
            {shown}/{sources.length}
          </span>
          <span>calendars shown</span>
          <span className="ml-auto truncate">you · {ME}</span>
        </p>
        <CalendarList heading={null} allowSetDefault={false} className="sm:flex-row sm:gap-10 [&>section]:min-w-56" />
      </div>

      <Kloq
        defaultEvents={events}
        currentUserEmail={ME}
        responsive={{ mediumBreakpoint: 0 }}
        persistence={false}
        designMode={false}
        storage={false}
      >
        <Kloq.Toolbar />
      </Kloq>
    </div>
  );
}
