"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Kloq, type KloqView } from "kloq";
import { THEMES } from "kloq/themes";
import { mockSeedEvents, registerMockAccounts } from "@/demo/mock-accounts";
import { cn } from "@/lib/utils";
import { busyWeekday } from "./hero-calendar";

/* until the visitor pins a scheme, the demo follows the page's `.dark` */
const subscribeDark = (cb: () => void) => {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => mo.disconnect();
};
const readDark = () => document.documentElement.classList.contains("dark");
const serverDark = () => false;

const VIEWS: { id: KloqView; label: string }[] = [
  { id: "day", label: "Day" },
  { id: 3, label: "3-day" },
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
  { id: "agenda", label: "Agenda" },
  { id: "year", label: "Year" },
];

/**
 * One live calendar, re-dressed through the real API: a chip sets the `theme` prop, which
 * scopes the tokens to this instance and its portals — the rest of the page keeps its own.
 */
export function Specimen() {
  useEffect(() => registerMockAccounts(), []);
  const events = useMemo(() => mockSeedEvents(), []);
  const [view, setView] = useState<KloqView>("week");
  const [themeId, setThemeId] = useState("coss");
  const [scheme, setScheme] = useState<"light" | "dark" | undefined>(undefined);
  const siteDark = useSyncExternalStore(subscribeDark, readDark, serverDark);
  const effective = scheme ?? (siteDark ? "dark" : "light");
  const theme = THEMES.find((t) => t.id === themeId) ?? THEMES[0];
  const origin = theme.origin ?? "light";
  const offScheme = origin !== effective;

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
          <button
            type="button"
            onClick={() => setScheme(offScheme ? origin : effective === "dark" ? "light" : "dark")}
            className="text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground"
          >
            see it in {offScheme ? origin : effective === "dark" ? "light" : "dark"} →
          </button>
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
              onClick={() => {
                setThemeId(t.id);
                setScheme(t.origin ?? "light");
              }}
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
        one prop — <span className="text-foreground">{`theme="${themeId}"`}</span> — this calendar only; setTheme() when you want the whole site
      </p>

      <div className="mt-4 h-[26rem] overflow-hidden rounded-xl border bg-background text-foreground shadow-sm sm:h-[32rem] [&_[data-craft=edge-scroll]]:overscroll-auto">
        <Kloq
          view={view}
          onViewChange={setView}
          defaultEvents={events}
          persistence={false}
          defaultDate={busyWeekday()}
          designMode={false}
          theme={themeId}
          scheme={scheme}
        >
          <Kloq.Toolbar />
        </Kloq>
      </div>
    </div>
  );
}
