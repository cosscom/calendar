"use client";

import type { DayHeaderProps, EventBlockProps, NowIndicatorProps, TimeGutterProps } from "@kloq/kloq";
import { cn } from "@/lib/utils";
import { BLOCK, Edges, hoursBetween, NowLine, useBlock, type Skin } from "./contract";

// the skin's one typographic habit: small capitals and old-style figures for anything that is a time
const SMALL_CAPS = "[font-variant-caps:all-small-caps] oldstyle-nums tracking-wide";

/**
 * An entry: a wash of its ink, ruled down the left, written in the same ink. The wash keeps the
 * ink's hue and sets its own lightness and chroma, so five inks give five washes you can tell apart.
 * Selected, the entry is inked in.
 */
function Block(props: EventBlockProps) {
  const b = useBlock(props);
  return (
    <div
      {...b.root}
      className={cn(
        BLOCK,
        "border-l-2 border-(--ink) py-1 pr-1.5 pl-2 text-sm/4 transition-colors duration-150",
        b.compact && "flex items-baseline gap-2",
        b.selected
          ? "bg-(--ink) text-background"
          : "bg-[oklch(from_var(--ink)_0.9_0.045_h)] text-(--ink) hover:bg-[oklch(from_var(--ink)_0.86_0.06_h)]",
      )}
    >
      <p className="truncate font-semibold">{b.title}</p>
      <p data-slot="event-time" className={cn(SMALL_CAPS, "truncate")}>
        {b.time}
      </p>
      <Edges {...b} />
    </div>
  );
}

function Day({ date, isToday, nameShort }: DayHeaderProps) {
  return (
    <div data-cal-day-header className="flex min-w-0 items-baseline gap-2 border-l border-border px-2.5 pt-1.5 pb-2 first:border-l-0">
      {/* today is ruled twice in the spot colour; every other day keeps the space, so the row never shifts */}
      <span
        className={cn(
          "border-b-[3px] border-double pb-px text-2xl/7",
          isToday ? "border-(--skin-accent) text-(--skin-accent)" : "border-transparent",
        )}
      >
        {date.getDate()}
      </span>
      <span className={cn(SMALL_CAPS, "truncate text-sm text-muted-foreground")}>{nameShort}</span>
    </div>
  );
}

function Gutter({ minutesToPx, startHour, endHour, height, formatHour }: TimeGutterProps) {
  return (
    <div aria-hidden className="relative w-16 shrink-0 select-none" style={{ height }}>
      {hoursBetween(startHour, endHour).map((hour) => (
        <span
          key={hour}
          className={cn(SMALL_CAPS, "absolute right-2.5 -translate-y-1/2 text-sm text-muted-foreground")}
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
      {/* the same double rule that marks today */}
      <span aria-hidden className="h-1 flex-1 border-y border-(--skin-accent)" />
    </NowLine>
  );
}

export const almanac: Skin = {
  id: "almanac",
  label: "Almanac",
  scheme: "light",
  components: { EventBlock: Block, DayHeader: Day, TimeGutter: Gutter, NowIndicator: Now },
};
