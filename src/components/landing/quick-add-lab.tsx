"use client";

import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { MoveToInput, QuickAddInput, parseQuickAdd, quickAddPreview, type CalEvent, type MoveTarget } from "kloq";
import { cn } from "@/lib/utils";
import { localInstant } from "@/lib/local-instant";
import { Pin } from "./section";

const EXAMPLES = [
  "lunch with sam@acme.com tomorrow 1pm at Padella",
  "deep work for 90 minutes at 2pm",
  "party friday 9pm to midnight",
  "offsite all day on 12 Aug",
  "coffee next friday morning",
  "review 1-2pm",
];

const MOVES = ["friday 3pm", "+2h", "next tuesday", "an hour earlier", "tomorrow morning"];

/* "now", once per page load, only on the client — the server renders the empty frames. */
let clientNow: Date | null = null;
const noop = () => () => {};
const useNow = () => useSyncExternalStore(noop, () => (clientNow ??= new Date()), () => null);

/** Types each example in, holds, moves on — until the visitor takes over. */
function useTypewriter(active: boolean, onText: (s: string) => void) {
  useEffect(() => {
    if (!active) return;
    let i = 0;
    let pos = 0;
    let timer = 0;
    const step = () => {
      const text = EXAMPLES[i % EXAMPLES.length];
      if (pos <= text.length) {
        onText(text.slice(0, pos));
        pos += 1;
        timer = window.setTimeout(step, 38 + Math.random() * 40);
      } else {
        timer = window.setTimeout(() => {
          i += 1;
          pos = 0;
          step();
        }, 2600);
      }
    };
    timer = window.setTimeout(step, 400);
    return () => window.clearTimeout(timer);
  }, [active, onText]);
}

/** The ⌘K popup's frame and nested-surface header, inline and always open. */
function Surface({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-2xl border bg-popover text-popover-foreground shadow-(--shadow-lg)", className)}>
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <span className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-xs text-muted-foreground">
          <ArrowLeft className="size-3.5" />
          Back
        </span>
        <span className="text-sm font-medium">{title}</span>
      </div>
      {children}
    </div>
  );
}

export function QuickAddLab() {
  const now = useNow();

  const [value, setValue] = useState("");
  const [touched, setTouched] = useState(false);
  useTypewriter(now !== null && !touched, setValue);
  const result = useMemo(() => (now ? parseQuickAdd(value, now) : null), [value, now]);
  const [created, setCreated] = useState<string | null>(null);

  const [move, setMove] = useState(MOVES[0]);
  const [moved, setMoved] = useState<MoveTarget | null>(null);
  const lunch = useMemo<CalEvent | null>(() => {
    if (!now) return null;
    const start = new Date(now);
    start.setHours(12, 0, 0, 0);
    const end = new Date(start);
    end.setHours(13);
    return { id: "lunch", title: "Lunch with Sam", color: "blue", start: localInstant(start), end: localInstant(end) };
  }, [now]);

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)] lg:gap-14">
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Pin n={1} /> The ⌘K quick-add screen, as shipped. Type into it — or just watch.
        </p>
        <Surface title="Quick add" className="mt-3">
          {now && result ? (
            <div onFocusCapture={() => setTouched(true)}>
              <QuickAddInput
                value={value}
                onValueChange={(v) => {
                  setTouched(true);
                  setValue(v);
                }}
                result={result}
                now={now}
                autoFocus={false}
                onCommit={() => {
                  const p = quickAddPreview(result, now);
                  setCreated(`${p.title}${p.when ? ` · ${p.when}` : ""}`);
                  setValue("");
                }}
              />
            </div>
          ) : (
            <div className="h-40" />
          )}
        </Surface>
        <p className="mt-3 min-h-5 font-mono text-xs text-muted-foreground" aria-live="polite">
          {created && (
            <span className="text-foreground">
              <span className="text-emerald-500">✓</span> created — {created}
            </span>
          )}
        </p>
      </div>

      <div className="min-w-0">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Pin n={2} /> Move it in English — the same screen, for a selected event.
        </p>
        <Surface title={`Move "Lunch with Sam"`} className="mt-3">
          {now && lunch ? (
            <MoveToInput
              value={move}
              onValueChange={setMove}
              event={lunch}
              now={now}
              autoFocus={false}
              onCommit={(t) => {
                setMoved(t);
                setMove("");
              }}
              onBack={() => setMove("")}
            />
          ) : (
            <div className="h-28" />
          )}
        </Surface>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {MOVES.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMove(m)}
              className={cn(
                "rounded-md border px-2 py-0.5 font-mono text-xs transition-colors",
                m === move ? "border-foreground bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {m}
            </button>
          ))}
        </div>
        <p className="mt-3 min-h-5 font-mono text-xs text-muted-foreground" aria-live="polite">
          {moved && (
            <span className="text-foreground">
              <span className="text-emerald-500">✓</span> moved — {moved.start.toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}
              {moved.relative ? " · relative shift" : ` · ${[moved.changed.date && "date", moved.changed.time && "time"].filter(Boolean).join(" + ")} replaced`}
            </span>
          )}
        </p>
      </div>
    </div>
  );
}
