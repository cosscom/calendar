"use client";

import { useState } from "react";
import { Kloq, type CalEvent } from "kloq";
import { ROOMS, ROOM_ADAPTER, roomBookings } from "./data";

export default function RoomBookingExample() {
  const [events, setEvents] = useState<CalEvent[]>(() => roomBookings());

  return (
    <div className="h-[36rem]">
      <Kloq
        view="timeline"
        lanes={ROOMS}
        laneAdapter={ROOM_ADAPTER}
        timelineWindow={{ startOffsetMinutes: 7 * 60, spanMinutes: 12 * 60 }}
        events={events}
        onEventsChange={setEvents}
        persistence={false}
        designMode={false}
        storage={false}
      >
        <Kloq.Toolbar>
          <Kloq.Nav />
          <span className="font-mono text-xs text-muted-foreground">4 rooms · 7 AM–7 PM</span>
        </Kloq.Toolbar>
      </Kloq>
    </div>
  );
}
