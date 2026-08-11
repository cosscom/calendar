"use client";

/**
 * month-year-picker — the range title is a control, not a label.
 *
 * "August 2026" sitting next to ‹ › reads as something you can click, so it
 * should be. Stepping a year at a time through the chevrons is the only
 * alternative, and nobody does that.
 *
 * It moves the anchor date **without changing the view**: picking August from
 * a week view should show you a week in August, not throw you into a month
 * grid. That's why it calls `goToDate` rather than `jumpToDay`, which forces
 * the day view by design.
 */

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { cn } from "../lib/utils";

export interface MonthYearPickerProps {
  /** current anchor — decides which cell reads as selected */
  date: Date;
  /** move the anchor; the view is left alone */
  onPick: (date: Date) => void;
  /** the rendered title, e.g. "August 2026" */
  label: string;
  /** `Intl` locale for the month names; falls back to the runtime default */
  locale?: string;
  className?: string;
}

const MONTH_FORMAT = { month: "short" } as const;

function monthNames(locale?: string): string[] {
  const fmt = new Intl.DateTimeFormat(locale, MONTH_FORMAT);
  // any year works — month names don't vary by year
  return Array.from({ length: 12 }, (_, m) =>
    fmt.format(new Date(2026, m, 1)),
  );
}

export function MonthYearPicker({
  date,
  onPick,
  label,
  locale,
  className,
}: MonthYearPickerProps) {
  const [open, setOpen] = useState(false);
  // The year being browsed is separate from the anchor: you should be able to
  // page to 2028 and change your mind without having moved the calendar.
  const [year, setYear] = useState(() => date.getFullYear());
  const months = useMemo(() => monthNames(locale), [locale]);
  const today = new Date();

  const openChange = (next: boolean) => {
    // re-sync on every open, so it never reopens on a year you abandoned
    if (next) setYear(date.getFullYear());
    setOpen(next);
  };

  const pick = (month: number) => {
    setOpen(false);
    // the 1st: a month is a range, and its first day is the only day every
    // month is guaranteed to have (anchoring on the 31st would skip February)
    onPick(new Date(year, month, 1));
  };

  return (
    <Popover open={open} onOpenChange={openChange}>
      <PopoverTrigger
        className={cn(
          "cursor-pointer rounded-md px-1.5 py-0.5 text-sm text-muted-foreground outline-none transition-colors duration-150",
          "hover:bg-accent hover:text-foreground",
          "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
          "data-popup-open:bg-accent data-popup-open:text-foreground",
          className,
        )}
        aria-label={`${label} — jump to a month`}
        suppressHydrationWarning
      >
        {label}
      </PopoverTrigger>

      <PopoverPopup className="w-60" side="bottom" align="start">
        {/* year pager */}
        <div className="flex items-center justify-between pb-2">
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`Go to ${year - 1}`}
            onClick={() => setYear((y) => y - 1)}
          >
            <ChevronLeft />
          </Button>
          <span className="text-sm font-medium tabular-nums">{year}</span>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`Go to ${year + 1}`}
            onClick={() => setYear((y) => y + 1)}
          >
            <ChevronRight />
          </Button>
        </div>

        <div
          role="group"
          aria-label={`Months of ${year}`}
          className="grid grid-cols-3 gap-1"
        >
          {months.map((name, m) => {
            const selected =
              year === date.getFullYear() && m === date.getMonth();
            const isThisMonth =
              year === today.getFullYear() && m === today.getMonth();
            return (
              <button
                key={name}
                type="button"
                aria-pressed={selected}
                aria-current={isThisMonth ? "date" : undefined}
                onClick={() => pick(m)}
                className={cn(
                  "cursor-pointer rounded-md px-2 py-1.5 text-xs outline-none transition-colors duration-150",
                  "hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
                  selected && "bg-primary text-primary-foreground hover:bg-primary",
                  // the current month is worth marking even when you've
                  // navigated away from it — it's the thing you steer back to
                  !selected && isThisMonth && "font-medium text-primary",
                )}
              >
                {name}
              </button>
            );
          })}
        </div>

        <div className="mt-2 border-t pt-2">
          <Button
            variant="ghost"
            size="xs"
            className="w-full justify-center text-muted-foreground"
            onClick={() => {
              setOpen(false);
              onPick(new Date());
            }}
          >
            Today
          </Button>
        </div>
      </PopoverPopup>
    </Popover>
  );
}
