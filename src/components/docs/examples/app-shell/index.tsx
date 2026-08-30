"use client";

import { useState } from "react";
import { BarChart3, CalendarDays, ChevronLeft, ChevronRight, FolderKanban, Inbox, Share2 } from "lucide-react";
import { formatViewTitle, Kloq, KloqToolbar, useKloq, type KloqView } from "kloq";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { shellEvents } from "./data";

const NAV = [
  { label: "Inbox", icon: Inbox },
  { label: "Projects", icon: FolderKanban },
  { label: "Calendar", icon: CalendarDays, active: true },
  { label: "Reports", icon: BarChart3 },
];

const VIEWS: { view: KloqView; label: string }[] = [
  { view: "day", label: "Day" },
  { view: 3, label: "3 days" },
  { view: "week", label: "Week" },
  { view: "month", label: "Month" },
];

/** The product's page header, fed by the calendar it sits inside. */
function Header() {
  const k = useKloq();
  return (
    <KloqToolbar className="px-4">
      <div className="flex items-center gap-2">
        <h1 className="mr-1 font-heading text-base font-semibold tracking-tight" suppressHydrationWarning>
          {formatViewTitle(k.view)}
        </h1>
        <Button variant="ghost" size="icon-xs" aria-label="Previous" onClick={() => k.step(-1)}>
          <ChevronLeft />
        </Button>
        <Button variant="ghost" size="icon-xs" aria-label="Next" onClick={() => k.step(1)}>
          <ChevronRight />
        </Button>
        <Button variant="ghost" size="xs" className="text-muted-foreground" disabled={k.atToday} onClick={k.goToday}>
          Today
        </Button>
      </div>
      <div className="flex items-center gap-2">
        <div role="group" aria-label="View" className="flex rounded-md border p-0.5">
          {VIEWS.map(({ view, label }) => {
            const active = k.viewSetting === view;
            const fits = k.fits?.(view) ?? true;
            return (
              <Button
                key={label}
                variant="ghost"
                size="xs"
                aria-pressed={active}
                disabled={!fits}
                title={fits ? undefined : "Too narrow for this view"}
                className={cn("h-6 rounded-[5px] text-xs text-muted-foreground", active && "bg-accent text-foreground")}
                onClick={() => k.switchView(view)}
              >
                {label}
              </Button>
            );
          })}
        </div>
        <Button variant="outline" size="sm">
          <Share2 />
          Share
        </Button>
        <Avatar className="size-7 border">
          <AvatarFallback className="text-[10px]">SK</AvatarFallback>
        </Avatar>
      </div>
    </KloqToolbar>
  );
}

export default function AppShellExample() {
  const [events] = useState(() => shellEvents(new Date()));
  return (
    <div className="grid h-[36rem] grid-cols-[minmax(0,1fr)] sm:grid-cols-[11rem_minmax(0,1fr)]">
      <aside className="hidden flex-col border-r bg-muted/30 sm:flex">
        <div className="flex items-center gap-2 px-4 py-3.5 font-heading text-sm font-semibold">
          <span className="size-2 rounded-sm bg-red-500" />
          Orbit
        </div>
        <nav className="flex flex-col gap-0.5 px-2">
          {NAV.map(({ label, icon: Icon, active }) => (
            <a
              key={label}
              href="#"
              aria-current={active ? "page" : undefined}
              onClick={(e) => e.preventDefault()}
              className={cn(
                "flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition-colors",
                active ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="size-4" />
              {label}
            </a>
          ))}
        </nav>
        <div className="mt-auto border-t px-4 py-3 font-mono text-xs text-muted-foreground">acme · 12 seats</div>
      </aside>

      {/* the grid cell is the calendar's box: a real height from the grid, `min-h-0` so it can shrink */}
      <div className="min-h-0 min-w-0">
        <Kloq
          defaultEvents={events}
          defaultView={3}
          // this cell is ~520px wide; the stock 640px tier would force a single day
          responsive={{ breakpoint: 480 }}
          persistence={false}
          designMode={false}
          storage={false}
        >
          <Header />
        </Kloq>
      </div>
    </div>
  );
}
