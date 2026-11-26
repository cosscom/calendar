"use client";

import type { DayHeaderProps, EventBlockProps, NowIndicatorProps, TimeGutterProps } from "@kloq/kloq";
import { cn } from "@/lib/utils";
import { BLOCK, Edges, hoursBetween, NowLine, useBlock, type Skin } from "./contract";

const two = (n: number) => String(n).padStart(2, "0");

/** A flat block of one ink, with the type set flush to its top-left corner. */
function Block(props: EventBlockProps) {
  const b = useBlock(props);
  return (
    <div
      {...b.root}
      className={cn(
        BLOCK,
        "bg-(--ink) px-2 py-1.5 text-sm/4 transition-colors duration-150 hover:bg-[color-mix(in_oklch,var(--ink)_86%,black)]",
        b.compact && "flex items-center py-0",
        b.selected && "z-20 outline-2 outline-offset-2 outline-foreground",
      )}
      // paper-coloured type, unless the ink names a colour of its own to set type in
      style={{ ...b.root.style, color: `var(--skin-${props.event.color}-type, var(--background))` }}
    >
      <p className="truncate font-bold">{b.title}</p>
      {b.compact ? null : (
        <p data-slot="event-time" className="truncate text-xs/4 tabular-nums">
          {b.time}
        </p>
      )}
      <Edges {...b} />
    </div>
  );
}

function Day({ date, isToday, nameShort }: DayHeaderProps) {
  return (
    // the heavy rule under the dates is the poster's baseline; everything hangs from it
    <div
      data-cal-day-header
      className="flex min-w-0 flex-col border-b-2 border-l border-b-foreground border-l-border px-2 pt-2 pb-1 first:border-l-0"
    >
      <span className="truncate text-2xs/3 font-bold tracking-wider uppercase">{nameShort}</span>
      <span className={cn("text-4xl/9 font-bold tracking-tighter tabular-nums", isToday && "text-(--skin-accent)")}>
        {two(date.getDate())}
      </span>
    </div>
  );
}

function Gutter({ minutesToPx, startHour, endHour, height }: TimeGutterProps) {
  return (
    <div aria-hidden className="relative w-16 shrink-0 select-none" style={{ height }}>
      {hoursBetween(startHour, endHour).map((hour) => (
        <span
          key={hour}
          className="absolute right-2 -translate-y-1/2 text-sm font-bold tabular-nums"
          style={{ top: minutesToPx(hour * 60) }}
        >
          {two(hour)}
        </span>
      ))}
    </div>
  );
}

function Now(props: NowIndicatorProps) {
  return (
    <NowLine {...props}>
      <span aria-hidden className="h-1 flex-1 bg-(--skin-accent)" />
    </NowLine>
  );
}

export const poster: Skin = {
  id: "poster",
  label: "Poster",
  scheme: "light",
  hour12: false,
  components: { EventBlock: Block, DayHeader: Day, TimeGutter: Gutter, NowIndicator: Now },
};
