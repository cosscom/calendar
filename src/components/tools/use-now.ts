"use client";

import { useEffect, useState } from "react";

/**
 * The current time, but only after mount.
 *
 * Every tool here takes `now` as a parameter (kloq's date functions all do,
 * deliberately), which means calling `new Date()` during render would bake the
 * *build* time into the prerendered HTML and then disagree with the client on
 * hydration. `null` until mounted is the honest answer: the server genuinely
 * does not know what time it is where the reader is.
 *
 * @param tickMs - re-read the clock on an interval, for anything showing "now".
 */
export function useNow(tickMs?: number): Date | null {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    if (!tickMs) return;
    const id = setInterval(() => setNow(new Date()), tickMs);
    return () => clearInterval(id);
  }, [tickMs]);

  return now;
}
