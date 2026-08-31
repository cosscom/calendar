"use client";

import { useMemo, useSyncExternalStore } from "react";
import { Kloq, type CalEvent } from "kloq";
import { ME } from "@/components/pricing/invite";
import { localInstant } from "@/lib/local-instant";

let clientNow: Date | null = null;
const noop = () => () => {};
const useNow = () => useSyncExternalStore(noop, () => (clientNow ??= new Date()), () => null);

/** The pricing invite, accepted — same event, now on your calendar. */
function landed(now: Date): CalEvent {
  const start = new Date(now);
  start.setHours(16, 4, 0, 0);
  const end = new Date(start);
  end.setMinutes(34);
  return {
    id: "kloq-source",
    title: "kloq Source — your copy lands",
    color: "emerald",
    start: localInstant(start),
    end: localInstant(end),
    location: "components/kloq/",
    description: "Accepted. The whole calendar as files in your repo — edit anything.",
    attendees: [
      { email: "hello@kloq.dev", name: "kloq", status: "accepted" },
      { email: ME, name: "You", status: "accepted" },
    ],
  };
}

export function Landed() {
  const now = useNow();
  const events = useMemo(() => (now ? [landed(now)] : null), [now]);
  return (
    <div className="h-full min-h-[24rem] bg-card [&_[data-craft=edge-scroll]]:overscroll-auto">
      {now && events && (
        <Kloq
          events={events}
          currentUserEmail={ME}
          defaultView="day"
          dayStartHour={14}
          dayEndHour={19}
          persistence={false}
          designMode={false}
        />
      )}
    </div>
  );
}
