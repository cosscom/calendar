"use client";

export interface DayHeaderProps {
  date: Date;
  /** visible column index */
  index: number;
  isToday: boolean;
  nameShort: string;
}

export function DayHeader({ date, isToday, nameShort }: DayHeaderProps) {
  return (
    <div
      data-cal-day-header
      className="flex items-center gap-1.5 border-l border-border/70 px-2.5 py-2 text-xs first:border-l-0"
    >
      <span
        className={
          isToday ? "font-medium text-foreground" : "text-muted-foreground"
        }
      >
        {nameShort}
      </span>
      {/* Every day gets the size-5 box; only today paints it. A conditional
          box made the header row 4px shorter the moment today left the view,
          shifting the whole grid on navigation. */}
      <span
        suppressHydrationWarning
        className={
          isToday
            ? "flex size-5 items-center justify-center rounded-full bg-primary font-medium text-primary-foreground tabular-nums"
            : "flex size-5 items-center justify-center text-muted-foreground/70 tabular-nums"
        }
      >
        {date.getDate()}
      </span>
    </div>
  );
}
