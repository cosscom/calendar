"use client";

import { useEffect, useMemo } from "react";
import { Kloq } from "kloq";
import { mockSeedEvents, registerMockAccounts } from "@/demo/mock-accounts";
import { useMediaQuery } from "@/hooks/use-media-query";

/** Wednesday of the current week — the seed's busiest day, so the phone view isn't an empty grid. */
function busyWeekday(): Date {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + 2);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function HomeCalendar() {
  useEffect(() => registerMockAccounts(), []);
  const events = useMemo(() => mockSeedEvents(), []);
  const phone = useMediaQuery("max-sm");
  return (
    <div className="h-104 overflow-hidden rounded-xl border bg-card shadow-sm [&_[data-craft=edge-scroll]]:overscroll-auto">
      <Kloq
        key={phone ? "day" : "week"}
        defaultEvents={events}
        persistence={false}
        defaultView={phone ? "day" : "week"}
        defaultDate={phone ? busyWeekday() : undefined}
        responsive={false}
        designMode={{ hint: false }}
      >
        <Kloq.Toolbar>
          <Kloq.Nav />
          <Kloq.Reset />
        </Kloq.Toolbar>
      </Kloq>
    </div>
  );
}
