"use client";

import { useState } from "react";
import { Kloq, type CalEvent } from "@kloq/kloq";
import { OPENING_HOURS, ROOMS, ROOM_ADAPTER, roomBookings } from "./data";

export default function RoomBookingExample() {
  const [events, setEvents] = useState<CalEvent[]>(() => roomBookings());

  return (
    <div className="@container flex flex-col">
      <div className="h-136">
        <Kloq
          view="timeline"
          lanes={ROOMS}
          laneAdapter={ROOM_ADAPTER}
          timelineWindow={OPENING_HOURS}
          events={events}
          onEventsChange={setEvents}
          persistence={false}
          storage={false}
        >
          <Kloq.Toolbar>
            <Kloq.Nav />
            <span className="font-mono text-xs text-muted-foreground">4 rooms · 7 AM–7 PM</span>
          </Kloq.Toolbar>
        </Kloq>
      </div>
    </div>
  );
}
