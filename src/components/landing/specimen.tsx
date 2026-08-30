"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Kloq, type KloqView } from "kloq";
import { THEMES, getTheme, setTheme, toggleScheme } from "kloq/themes";
import { mockSeedEvents, registerMockAccounts } from "@/demo/mock-accounts";
import { cn } from "@/lib/utils";
import { busyWeekday } from "./hero-calendar";

const VIEWS: { id: KloqView; label: string }[] = [
  { id: "day", label: "Day" },
  { id: 3, label: "3-day" },
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
  { id: "agenda", label: "Agenda" },
  { id: "year", label: "Year" },
];

/* <html> is the source of truth for theme and scheme — the same attributes the product's own picker writes. */
const subscribe = (cb: () => void) => {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-kloq-theme", "class"] });
  return () => mo.disconnect();
};
const readTheme = () => getTheme();
const readDark = () => document.documentElement.classList.contains("dark");
const serverTheme = () => "coss";
const serverDark = () => false;

/**
 * One live calendar, re-dressed through the real API: a chip calls `setTheme`, which stamps
 * `<html data-kloq-theme>` and persists it — so the whole site follows, exactly as it would in an app.
 */
export function Specimen() {
  useEffect(() => registerMockAccounts(), []);
  const events = useMemo(() => mockSeedEvents(), []);
  const [view, setView] = useState<KloqView>("week");
  const themeId = useSyncExternalStore(subscribe, readTheme, serverTheme);
  const dark = useSyncExternalStore(subscribe, readDark, serverDark);
  const theme = THEMES.find((t) => t.id === themeId) ?? THEMES[0];
  const origin = theme.origin ?? "light";
  const offScheme = (origin === "dark") !== dark;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div role="tablist" aria-label="View" className="inline-flex max-w-full overflow-x-auto rounded-lg border bg-card p-0.5 shadow-xs [scrollbar-width:none]">
          {VIEWS.map((v) => {
            const on = view === v.id;
            return (
              <button
                key={String(v.id)}
                role="tab"
                aria-selected={on}
                type="button"
                onClick={() => setView(v.id)}
                className={cn(
                  "shrink-0 whitespace-nowrap rounded-md px-2.5 py-1.5 text-[13px] transition-colors sm:px-3 sm:text-sm",
                  on ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {v.label}
              </button>
            );
          })}
        </div>
        <p className="flex flex-wrap items-center gap-x-2 font-mono text-xs text-muted-foreground">
          <span>
            {theme.name}
            {theme.credit && theme.credit !== theme.name && ` · ${theme.credit}`}
            {` · ${origin}-first`}
          </span>
          {offScheme && (
            <button
              type="button"
              onClick={() => toggleScheme()}
              className="text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground"
            >
              see it in {origin} →
            </button>
          )}
        </p>
      </div>

      <div className="-mx-6 mt-4 flex gap-2 overflow-x-auto px-6 pb-2 sm:mx-0 sm:flex-wrap sm:px-0 [scrollbar-width:none]">
        {THEMES.map((t) => {
          const on = t.id === themeId;
          return (
            <button
              key={t.id}
              type="button"
              aria-pressed={on}
              onClick={() => setTheme(t.id)}
              className={cn(
                "inline-flex shrink-0 items-center gap-2 rounded-full border py-1 pr-3 pl-1.5 text-xs transition-colors",
                on ? "border-foreground bg-foreground text-background" : "bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              <span className="flex -space-x-1">
                {t.swatch.map((c) => (
                  <span key={c} className="size-3.5 rounded-full ring-1 ring-black/10 dark:ring-white/15" style={{ background: c }} />
                ))}
              </span>
              {t.name}
            </button>
          );
        })}
      </div>
      <p className="mt-1 font-mono text-xs text-muted-foreground">
        the real <span className="text-foreground">setTheme()</span> — the whole site follows, and it sticks
      </p>

      <div className="mt-4 h-[26rem] overflow-hidden rounded-xl border bg-background text-foreground shadow-sm sm:h-[32rem] [&_[data-craft=edge-scroll]]:overscroll-auto">
        <Kloq
          view={view}
          onViewChange={setView}
          defaultEvents={events}
          persistence={false}
          defaultDate={busyWeekday()}
          designMode={false}
        >
          <Kloq.Toolbar />
        </Kloq>
      </div>
    </div>
  );
}
