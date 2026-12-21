"use client";

/** month-year-picker — the range title as a control; moves the anchor without changing the view. */

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { cn } from "../lib/utils";
import { dateFormatter, formatDate } from "../lib/date-format";
import { useKloqSettings } from "./settings-context";

interface MonthYearPickerProps {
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

const MONTH_FORMAT: Intl.DateTimeFormatOptions = { month: "short" };
const YEAR_FORMAT: Intl.DateTimeFormatOptions = { year: "numeric" };

function monthNames(locale?: string): string[] {
  const fmt = dateFormatter(locale, MONTH_FORMAT);
  return Array.from({ length: 12 }, (_, m) =>
    fmt.format(new Date(2026, m, 1)),
  );
}

// the locale's own digits and era; a bare number when the host set none
const yearName = (year: number, locale?: string): string =>
  locale ? formatDate(new Date(year, 0, 1), locale, YEAR_FORMAT) : String(year);

export function MonthYearPicker({
  date,
  onPick,
  label,
  locale,
  className,
}: MonthYearPickerProps) {
  const { t } = useKloqSettings();
  const [open, setOpen] = useState(false);
  // the browsed year is separate from the anchor until a month is picked
  const [year, setYear] = useState(() => date.getFullYear());
  const months = useMemo(() => monthNames(locale), [locale]);
  const today = new Date();

  const openChange = (next: boolean) => {
    if (next) setYear(date.getFullYear());
    setOpen(next);
  };

  const pick = (month: number) => {
    setOpen(false);
    // the 1st: anchoring on the 31st would skip February
    onPick(new Date(year, month, 1));
  };

  return (
    <Popover open={open} onOpenChange={openChange}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="xs"
            className={cn("max-w-full data-popup-open:bg-accent", className)}
          />
        }
        aria-label={t("nav_picker_open", { range: label })}
      >
        <span className="truncate">{label}</span>
      </PopoverTrigger>

      <PopoverPopup className="w-60" side="bottom" align="start">
        <div className="flex items-center justify-between pb-2">
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t("nav_picker_go_to_year", { year: yearName(year - 1, locale) })}
            onClick={() => setYear((y) => y - 1)}
          >
            <ChevronLeft className="rtl:rotate-180" />
          </Button>
          <span className="text-sm font-medium tabular-nums">{yearName(year, locale)}</span>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t("nav_picker_go_to_year", { year: yearName(year + 1, locale) })}
            onClick={() => setYear((y) => y + 1)}
          >
            <ChevronRight className="rtl:rotate-180" />
          </Button>
        </div>

        <div
          role="group"
          aria-label={t("nav_picker_months", { year: yearName(year, locale) })}
          className="grid grid-cols-3 gap-1"
        >
          {months.map((name, m) => {
            const selected =
              year === date.getFullYear() && m === date.getMonth();
            const isThisMonth =
              year === today.getFullYear() && m === today.getMonth();
            return (
              <Button
                key={name}
                variant={selected ? "default" : isThisMonth ? "secondary" : "ghost"}
                size="xs"
                aria-pressed={selected}
                aria-current={isThisMonth ? "date" : undefined}
                onClick={() => pick(m)}
              >
                {name}
              </Button>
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
            {t("nav_today_label")}
          </Button>
        </div>
      </PopoverPopup>
    </Popover>
  );
}
