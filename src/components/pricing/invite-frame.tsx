import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { MiniEvent } from "@/components/landing/mini-event";
import { cn } from "@/lib/utils";
import { INVITE_TIME, INVITE_TITLE } from "./invite-event";

export const INVITE_HOURS = [14, 15, 16, 17, 18];

const label = (h: number) => `${((h + 11) % 12) + 1} ${h < 12 ? "AM" : "PM"}`;

/** What paints before the calendar bundle arrives: the same chrome and hour grid, with the invite at 4:04. */
export function InviteFrame({ toolbar = true }: { toolbar?: boolean }) {
  return (
    <div aria-hidden className="@container absolute inset-0 flex flex-col overflow-hidden">
      {toolbar && (
        <div className="flex h-12.25 shrink-0 items-center gap-2 border-b px-4 text-xs font-medium text-muted-foreground">
          <ChevronLeft className="size-6 p-1" />
          <ChevronRight className="size-6 p-1" />
          <span className="px-2">Today</span>
          <span className="h-3.5 w-26 rounded-sm bg-muted" />
          <ChevronDown className="ml-auto size-3.5" />
        </div>
      )}
      <div className="h-9.25 shrink-0 border-b" />
      <div className="flex h-7.75 shrink-0 items-center border-b">
        <span className="w-16 pr-2.5 text-right text-2xs text-muted-foreground">All-day</span>
      </div>
      <div className="relative flex min-h-0 flex-1">
        <div className="flex w-16 shrink-0 flex-col">
          {INVITE_HOURS.map((h, i) => (
            <span key={h} className="relative flex-1 pr-2.5 text-right text-2xs text-muted-foreground">
              {i > 0 && <span className="absolute top-0 right-2.5 -translate-y-1/2">{label(h)}</span>}
            </span>
          ))}
        </div>
        <div className="relative grid flex-1 grid-cols-1 @min-[40rem]:grid-cols-3">
          {[0, 1, 2].map((col) => (
            <div key={col} className={cn("relative flex flex-col border-l", col !== 1 && "hidden @min-[40rem]:flex")}>
              {INVITE_HOURS.map((h, i) => (
                <div key={h} className={cn("relative flex-1", i > 0 && "border-t")}>
                  {col === 1 && h === 16 && (
                    <MiniEvent color="emerald" title={INVITE_TITLE} time={INVITE_TIME} inline className="absolute inset-x-0.5 top-1 h-7 py-1.5" />
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
