"use client";

import type { DayHeaderProps, EventBlockProps, NowIndicatorProps, TimeGutterProps } from "@kloq/kloq";
import { cn } from "@/lib/utils";
import { BLOCK, Edges, hoursBetween, NowLine, useBlock, type Skin } from "./contract";

const STATION = "absolute left-1 size-3 rounded-full border-[2.5px] border-(--ink) bg-background";

/**
 * Not a box: a line in the event's colour with a station where it starts and one where it ends.
 * The label clears the grid behind it, the way a map's labels knock out what they sit on.
 */
function Block(props: EventBlockProps) {
  const b = useBlock(props);
  return (
    <div
      {...b.root}
      className={cn(
        BLOCK,
        "rounded-md pr-1.5 pl-6 text-xs/3 transition-colors duration-150",
        b.compact && "flex items-center",
        b.selected ? "bg-[oklch(from_var(--ink)_0.93_0.05_h)]" : "bg-background hover:bg-[oklch(from_var(--ink)_0.965_0.025_h)]",
      )}
    >
      {/* the line runs station to station; a cut edge has no station, so the line runs off it */}
      <span
        aria-hidden
        className={cn("absolute left-1.75 w-1.5 bg-(--ink)", b.cutTop ? "top-0" : "top-1.5", b.cutBottom ? "bottom-0" : "bottom-1.5")}
      />
      {b.cutTop ? null : <span aria-hidden className={cn(STATION, "top-0", b.selected && "bg-(--ink)")} />}
      {b.cutBottom ? null : <span aria-hidden className={cn(STATION, "bottom-0", b.selected && "bg-(--ink)")} />}
      <p className="truncate font-semibold">{b.title}</p>
      {b.compact ? null : (
        <p data-slot="event-time" className="mt-1 truncate text-2xs/3 text-muted-foreground tabular-nums">
          {b.time}
        </p>
      )}
      <Edges {...b} />
    </div>
  );
}

/** The week is a line and each day a stop on it; today is the interchange. */
function Day({ date, isToday, nameShort }: DayHeaderProps) {
  return (
    <div data-cal-day-header className="flex min-w-0 flex-col items-center gap-2 pt-2 pb-2.5 text-xs/4">
      <span className={cn("max-w-full truncate px-1", isToday ? "font-semibold" : "text-muted-foreground")}>
        {nameShort} <span className="tabular-nums">{date.getDate()}</span>
      </span>
      <span aria-hidden className="relative h-1 w-full bg-(--skin-accent)">
        <span
          className={cn(
            "absolute top-1/2 left-1/2 -translate-1/2 rounded-full border-(--skin-accent) bg-background",
            isToday ? "size-4 border-[3px]" : "size-2.5 border-2",
          )}
        />
      </span>
    </div>
  );
}

function Gutter({ minutesToPx, startHour, endHour, height, formatHour }: TimeGutterProps) {
  return (
    <div aria-hidden className="relative w-16 shrink-0 select-none" style={{ height }}>
      {hoursBetween(startHour, endHour).map((hour) => (
        <span
          key={hour}
          className="absolute right-2.5 -translate-y-1/2 text-2xs text-muted-foreground tabular-nums"
          style={{ top: minutesToPx(hour * 60) }}
        >
          {formatHour?.(hour)}
        </span>
      ))}
    </div>
  );
}

function Now(props: NowIndicatorProps) {
  return (
    <NowLine {...props}>
      <span aria-hidden className="-ml-1 size-2 rotate-45 bg-(--skin-accent)" />
      <span aria-hidden className="h-0.5 flex-1 bg-(--skin-accent)" />
    </NowLine>
  );
}

export const transit: Skin = {
  id: "transit",
  label: "Transit",
  scheme: "light",
  components: { EventBlock: Block, DayHeader: Day, TimeGutter: Gutter, NowIndicator: Now },
};
