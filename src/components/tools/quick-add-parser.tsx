"use client";

import { useMemo, useState } from "react";
import { parseQuickAdd, type QuickAddTokenKind } from "kloq";
import { useNow } from "./use-now";
import { cn } from "@/lib/utils";

/**
 * Natural language → an event, with the phrases it used underlined in place.
 *
 * The underlining is the point, and it is only possible because
 * `parseQuickAdd` reports the exact source offsets of every span it consumed.
 * A parser that returns only a result cannot show its working.
 */

const KIND_CLASS: Record<QuickAddTokenKind, string> = {
  date: "decoration-sky-500 text-sky-700 dark:text-sky-300",
  time: "decoration-violet-500 text-violet-700 dark:text-violet-300",
  duration: "decoration-amber-500 text-amber-700 dark:text-amber-400",
  attendee: "decoration-emerald-500 text-emerald-700 dark:text-emerald-400",
  location: "decoration-red-500 text-red-600 dark:text-red-400",
};

const KIND_DOT: Record<QuickAddTokenKind, string> = {
  date: "bg-sky-500",
  time: "bg-violet-500",
  duration: "bg-amber-500",
  attendee: "bg-emerald-500",
  location: "bg-red-500",
};

const EXAMPLES = [
  "lunch with sam@acme.com tomorrow 1pm for 90 minutes",
  "standup every weekday at 9:30 in the Blue Room",
  "flight to Lisbon on 14 Nov all day",
  "1:1 with jo@team.dev next Thursday 3-4pm",
  "dentist 12/08 08:45",
];

const WHEN = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});

const CONFIDENCE: Record<"none" | "partial" | "full", { label: string; className: string }> = {
  none: { label: "nothing recognised", className: "text-muted-foreground" },
  partial: { label: "partial — a day or a time, not both", className: "text-amber-600 dark:text-amber-400" },
  full: { label: "full — a day and a time", className: "text-emerald-600 dark:text-emerald-400" },
};

export function QuickAddParser() {
  const [text, setText] = useState("lunch with sam@acme.com tomorrow 1pm for 90 minutes");

  // `now` is a parameter of the parser — and it only exists on the client, so
  // the prerendered HTML can't claim a date that was true at build time
  const now = useNow();
  const result = useMemo(() => parseQuickAdd(text, now ?? new Date(0)), [text, now]);

  /** Split the raw input on token boundaries so every consumed span can be marked. */
  const segments = useMemo(() => {
    const out: { text: string; kind: QuickAddTokenKind | null }[] = [];
    let cursor = 0;
    for (const token of result.tokens) {
      if (token.start > cursor) out.push({ text: text.slice(cursor, token.start), kind: null });
      out.push({ text: text.slice(token.start, token.end), kind: token.kind });
      cursor = token.end;
    }
    if (cursor < text.length) out.push({ text: text.slice(cursor), kind: null });
    return out;
  }, [text, result.tokens]);

  const kinds = [...new Set(result.tokens.map((t) => t.kind))];

  return (
    <div className="flex flex-col gap-px overflow-hidden rounded-xl border bg-border">
      <div className="bg-card p-6">
        <label htmlFor="quick-add" className="font-mono text-xs text-muted-foreground">
          type a sentence
        </label>
        <input
          id="quick-add"
          value={text}
          onChange={(e) => setText(e.target.value)}
          spellCheck={false}
          autoComplete="off"
          placeholder="coffee with alex tomorrow at 10 for 45 minutes"
          className="mt-3 w-full rounded-lg border bg-background px-4 py-3 text-base outline-none focus-visible:border-input focus-visible:ring-[3px] focus-visible:ring-ring/24"
        />
        <div className="mt-3 flex flex-wrap gap-2">
          {EXAMPLES.map((e) => (
            <button
              key={e}
              type="button"
              onClick={() => setText(e)}
              className="max-w-full truncate rounded-md border px-2.5 py-1 font-mono text-[11px] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/24"
            >
              {e}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-card p-6">
        <span className="font-mono text-xs text-muted-foreground">what it understood</span>
        <p className="mt-3 break-words font-mono text-lg leading-loose">
          {segments.length === 0 ? (
            <span className="text-muted-foreground">…</span>
          ) : (
            segments.map((seg, i) =>
              seg.kind ? (
                <span
                  key={i}
                  className={cn(
                    "underline decoration-2 underline-offset-[6px]",
                    KIND_CLASS[seg.kind],
                  )}
                >
                  {seg.text}
                </span>
              ) : (
                <span key={i}>{seg.text}</span>
              ),
            )
          )}
        </p>
        {kinds.length > 0 && (
          <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 font-mono text-[11px] text-muted-foreground">
            {kinds.map((kind) => (
              <span key={kind} className="flex items-center gap-1.5">
                <span className={cn("size-2 rounded-full", KIND_DOT[kind])} aria-hidden />
                {kind}
              </span>
            ))}
          </p>
        )}
      </div>

      <div className="bg-card p-6">
        <span className="font-mono text-xs text-muted-foreground">the event it would create</span>
        <dl className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2">
          <div>
            <dt className="font-mono text-[11px] text-muted-foreground">title</dt>
            <dd className="mt-0.5 text-sm">{result.title || <span className="text-muted-foreground">—</span>}</dd>
          </div>
          <div>
            <dt className="font-mono text-[11px] text-muted-foreground">when</dt>
            <dd className="mt-0.5 text-sm tabular-nums">
              {!now ? (
                <span className="text-muted-foreground">…</span>
              ) : result.start ? (
                result.allDay ? (
                  `${WHEN.format(result.start).split(",")[0]}, all day`
                ) : (
                  WHEN.format(result.start)
                )
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
            </dd>
          </div>
          <div>
            <dt className="font-mono text-[11px] text-muted-foreground">duration</dt>
            <dd className="mt-0.5 text-sm tabular-nums">
              {result.durationMin != null ? (
                `${result.durationMin} min`
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
            </dd>
          </div>
          <div>
            <dt className="font-mono text-[11px] text-muted-foreground">attendees</dt>
            <dd className="mt-0.5 text-sm">
              {result.attendees.length ? (
                result.attendees.join(", ")
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
            </dd>
          </div>
          <div>
            <dt className="font-mono text-[11px] text-muted-foreground">location</dt>
            <dd className="mt-0.5 text-sm">
              {result.location ?? <span className="text-muted-foreground">—</span>}
            </dd>
          </div>
          <div>
            <dt className="font-mono text-[11px] text-muted-foreground">confidence</dt>
            <dd className={cn("mt-0.5 text-sm", CONFIDENCE[result.confidence].className)}>
              {CONFIDENCE[result.confidence].label}
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
