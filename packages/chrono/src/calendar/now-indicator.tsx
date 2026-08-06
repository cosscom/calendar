"use client";

import { useEffect, useState } from "react";
import { minutesToPx } from "../lib/calendar-types";



/** Current-time line across today's column. Tracks real time, 30s cadence. */
export interface NowIndicatorProps {
  /** column showing today, or -1 */
  todayIndex: number;
  /** visible column count from the view descriptor */
  dayCount: number;
}

export function NowIndicator({ todayIndex, dayCount }: NowIndicatorProps) {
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

  const pct = 100 / dayCount;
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
