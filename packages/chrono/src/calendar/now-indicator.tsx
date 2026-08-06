"use client";

import { useEffect, useState } from "react";
import { minutesToPx } from "../lib/calendar-types";

const DAY_COUNT = 7;

/** Current-time line across today's column. Tracks real time, 30s cadence. */
export function NowIndicator({ todayIndex }: { todayIndex: number }) {
  const [minutes, setMinutes] = useState<number | null>(null);

  useEffect(() => {
    const update = () => {
      const now = new Date();
      setMinutes(now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60);
    };
    update();
    const t = setInterval(update, 30_000);
    return () => clearInterval(t);
  }, []);

  // client-only — avoids SSR/client time mismatch
  if (minutes === null || todayIndex < 0) return null;

  const pct = 100 / DAY_COUNT;
  return (
    <div
      className="pointer-events-none absolute z-20 flex items-center"
      style={{
        top: minutesToPx(minutes),
        left: `${todayIndex * pct}%`,
        width: `${pct}%`,
      }}
    >
      <span className="-ml-[3px] size-1.5 rounded-full bg-red-500" />
      <span className="h-px flex-1 bg-red-500" />
    </div>
  );
}
