"use client";

import { useEffect, useMemo } from "react";
import { Kloq } from "kloq";
import { mockSeedEvents, registerMockAccounts } from "@/demo/mock-accounts";

/**
 * The hero is the product: a real <Kloq> with the demo's seed events,
 * ephemeral (`persistence: false`) so playing here never clobbers /demo's
 * localStorage store.
 *
 * The grid's own scrollport is wheel-inert here — `overflow-y-hidden` blocks
 * user scrolling and `overscroll-auto` undoes the grid's `overscroll-none`
 * so the wheel chains to the page instead of dying at the boundary. The
 * component still positions it programmatically (initial scroll-to-morning,
 * the "Now" jump).
 */
export function HeroCalendar() {
  useEffect(() => registerMockAccounts(), []);
  const events = useMemo(() => mockSeedEvents(), []);

  return (
    <div className="h-120 sm:h-132 [&_[data-craft=edge-scroll]]:overflow-y-hidden [&_[data-craft=edge-scroll]]:overscroll-auto">
      <Kloq
        defaultEvents={events}
        persistence={false}
        defaultView="week"
        designMode={false}
      >
        <Kloq.Toolbar />
      </Kloq>
    </div>
  );
}
