"use client";

import { useEffect, useMemo } from "react";
import { Kloq } from "@kloq/kloq";
import { mockSeedEvents, registerMockAccounts } from "@/demo/mock-accounts";
import { busyWeekday } from "./busy-weekday";

export function SampleCalendarLive() {
  useEffect(() => registerMockAccounts(), []);
  const events = useMemo(() => mockSeedEvents(), []);
  return (
    <Kloq defaultEvents={events} persistence={false} defaultView={3} defaultDate={busyWeekday()} responsive={false} designMode={false}>
      <Kloq.Toolbar />
    </Kloq>
  );
}
