"use client";

import { useEffect, useMemo } from "react";
import { Kloq, type KloqView } from "kloq";
import { mockSeedEvents, registerMockAccounts } from "@/demo/mock-accounts";
import { cn } from "@/lib/utils";
import { busyWeekday } from "./hero-calendar";

/** A seeded, ephemeral calendar for the install section — what the snippet above it produces. */
export function SampleCalendar({ view = 3, className }: { view?: KloqView; className?: string }) {
  useEffect(() => registerMockAccounts(), []);
  const events = useMemo(() => mockSeedEvents(), []);
  return (
    <div className={cn("h-104 overflow-hidden rounded-xl border bg-card shadow-lg", className)}>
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
