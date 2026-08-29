"use client";

import { useEffect, useMemo } from "react";
import { Kloq, type KloqView } from "kloq";
import { mockSeedEvents, registerMockAccounts } from "@/demo/mock-accounts";
import { busyWeekday } from "./hero-calendar";

/** A seeded, ephemeral calendar for the install section — what the snippet above it produces. */
export function SampleCalendar({ view = 3, height = "26rem" }: { view?: KloqView; height?: string }) {
  useEffect(() => registerMockAccounts(), []);
  const events = useMemo(() => mockSeedEvents(), []);
  return (
    <div className="overflow-hidden rounded-xl border bg-card shadow-lg" style={{ height }}>
      <Kloq
        defaultEvents={events}
        persistence={false}
        defaultView={view}
        defaultDate={busyWeekday()}
        responsive={false}
        designMode={false}
      >
        <Kloq.Toolbar />
      </Kloq>
    </div>
  );
}
