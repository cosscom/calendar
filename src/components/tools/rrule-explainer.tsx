"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertCircle, Check } from "lucide-react";
import { describeRRule, expandRecurrence, parseRRule } from "kloq";
import { useNow } from "./use-now";

/**
 * RRULE → English + real dates.
 *
 * `parseRRule` and `describeRRule` are kloq's, imported. The dates come from
 * `expandRecurrence`, the same expander the calendar renders occurrences with,
 * so a rule that produces the wrong dates here produces them in the product too.
 */

const EXAMPLES = [
  { rule: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR", label: "every weekday" },
  { rule: "FREQ=MONTHLY;BYDAY=-1FR", label: "last Friday of the month" },
  { rule: "FREQ=WEEKLY;INTERVAL=2;BYDAY=TH", label: "fortnightly" },
  { rule: "FREQ=MONTHLY;BYMONTHDAY=1;COUNT=12", label: "the 1st, twelve times" },
  { rule: "FREQ=YEARLY;BYMONTH=12;BYMONTHDAY=25", label: "every Christmas" },
  { rule: "FREQ=DAILY;INTERVAL=3;UNTIL=20261231T000000Z", label: "every third day, until" },
] as const;

const DATE_FMT = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
});

export function RRuleExplainer() {
  const [rule, setRule] = useState("FREQ=MONTHLY;BYDAY=-1FR");
  // the builder links here with the rule in the fragment
  useEffect(() => {
    const hash = decodeURIComponent(window.location.hash.slice(1));
    if (hash) setRule(hash);
  }, []);

  const now = useNow();

  const result = useMemo(() => {
    const trimmed = rule.trim().replace(/^RRULE:/i, "");
    const parts = trimmed ? parseRRule(trimmed) : null;
    if (!parts) return { parts: null, english: null, dates: [] as Date[] };
    // English needs no clock; the dates do, so they wait for the client
    const english = describeRRule(parts);
    if (!now) return { parts, english, dates: [] as Date[] };

    const start = new Date(now);
    start.setHours(9, 0, 0, 0);
    const end = new Date(start);
    end.setFullYear(end.getFullYear() + 3);
    const { occurrences } = expandRecurrence(
      {
        id: "preview",
        title: "Occurrence",
        start: start.toISOString(),
        end: new Date(start.getTime() + 30 * 60_000).toISOString(),
        rrule: trimmed,
      },
      { start, end },
      { limit: 8 },
    );
    return { parts, english, dates: occurrences.map((o) => new Date(o.start)) };
  }, [rule, now]);

  const valid = result.parts !== null;
  const empty = rule.trim().length === 0;

  return (
    <div className="flex flex-col gap-px overflow-hidden rounded-xl border bg-border">
      <div className="bg-card p-6">
        <label htmlFor="rrule" className="font-mono text-xs text-muted-foreground">
          an RFC 5545 recurrence rule
        </label>
        <input
          id="rrule"
          value={rule}
          onChange={(e) => setRule(e.target.value)}
          spellCheck={false}
          autoComplete="off"
          placeholder="FREQ=WEEKLY;BYDAY=MO,WE,FR"
          className="mt-3 w-full rounded-lg border bg-background px-4 py-3 font-mono text-sm outline-none focus-visible:border-input focus-visible:ring-[3px] focus-visible:ring-ring/24"
        />
        <div className="mt-3 flex flex-wrap gap-2">
          {EXAMPLES.map((e) => (
            <button
              key={e.rule}
              type="button"
              onClick={() => setRule(e.rule)}
              className="rounded-md border px-2.5 py-1 font-mono text-[11px] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/24"
            >
              {e.label}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-card p-6">
        <span className="font-mono text-xs text-muted-foreground">in English</span>
        {empty ? (
          <p className="mt-3 text-lg text-muted-foreground">Paste a rule above.</p>
        ) : valid ? (
          <p className="mt-3 flex items-start gap-2.5 font-heading text-2xl font-semibold tracking-tight text-balance">
            <Check className="mt-1.5 size-5 shrink-0 text-emerald-500" aria-hidden />
            {result.english}
          </p>
        ) : (
          <p className="mt-3 flex items-start gap-2.5 text-lg text-muted-foreground">
            <AlertCircle className="mt-1 size-5 shrink-0 text-amber-500" aria-hidden />
            That does not parse as an RRULE. Check the FREQ — it is the one part every rule
            needs.
          </p>
        )}
      </div>

      {valid && (
        <>
          <div className="bg-card p-6">
            <span className="font-mono text-xs text-muted-foreground">
              the next {result.dates.length} occurrences, from today
            </span>
            <ol className="mt-3 grid gap-x-8 gap-y-1.5 sm:grid-cols-2">
              {result.dates.map((d, i) => (
                <li key={d.toISOString()} className="flex items-baseline gap-3 font-mono text-sm tabular-nums">
                  <span className="w-5 shrink-0 text-right text-muted-foreground">{i + 1}</span>
                  <span>{DATE_FMT.format(d)}</span>
                </li>
              ))}
            </ol>
            {result.dates.length === 0 && (
              <p className="mt-3 text-sm text-muted-foreground">
                {now
                  ? "The rule parses, but produces nothing in the next three years."
                  : "Reading the clock…"}
              </p>
            )}
          </div>

          <div className="bg-card p-6">
            <span className="font-mono text-xs text-muted-foreground">what the parser saw</span>
            <pre className="mt-3 overflow-x-auto rounded-lg border bg-background p-4 font-mono text-xs leading-relaxed">
              <code>{JSON.stringify(result.parts, null, 2)}</code>
            </pre>
          </div>
        </>
      )}
    </div>
  );
}
