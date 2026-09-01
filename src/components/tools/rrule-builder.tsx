"use client";

import { useMemo, useState } from "react";
import { Check, Copy } from "lucide-react";
import {
  describeRRule,
  expandRecurrence,
  presetsFor,
  serializeRRule,
  WEEKDAY_CODES,
  withEnd,
  type RRuleByDay,
  type RRuleFreq,
  type RRuleParts,
  type RRuleWeekday,
} from "kloq";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * The inverse of the explainer: controls in, an RRULE string out.
 *
 * `serializeRRule` does the writing and `describeRRule` reads the result back,
 * so the English under the rule is generated from the rule rather than from the
 * form — if the two ever disagree, the bug is visible on the page.
 */

const FREQS: { id: RRuleFreq; label: string; unit: string }[] = [
  { id: "DAILY", label: "Daily", unit: "days" },
  { id: "WEEKLY", label: "Weekly", unit: "weeks" },
  { id: "MONTHLY", label: "Monthly", unit: "months" },
  { id: "YEARLY", label: "Yearly", unit: "years" },
];

// Monday-first for the picker; WEEKDAY_CODES is Sunday-first to match Date#getDay()
const WEEK_ORDER: RRuleWeekday[] = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];
const DAY_LABEL: Record<RRuleWeekday, string> = {
  MO: "Mon", TU: "Tue", WE: "Wed", TH: "Thu", FR: "Fri", SA: "Sat", SU: "Sun",
};
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ORDINALS = [
  { value: 1, label: "first" },
  { value: 2, label: "second" },
  { value: 3, label: "third" },
  { value: 4, label: "fourth" },
  { value: -1, label: "last" },
];

const DATE_FMT = new Intl.DateTimeFormat("en-GB", {
  weekday: "short", day: "numeric", month: "short", year: "numeric",
});

type MonthlyMode = "day-of-month" | "nth-weekday";
type EndMode = "never" | "count" | "until";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="font-mono text-xs text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

/** A row of mutually exclusive chips — the same control shape the calendar's own panel uses. */
function Chips<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/24",
            o.value === value
              ? "border-foreground/30 bg-accent text-foreground"
              : "text-muted-foreground hover:border-foreground/30 hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function RRuleBuilder() {
  const [freq, setFreq] = useState<RRuleFreq>("WEEKLY");
  const [interval, setInterval] = useState(1);
  const [byDay, setByDay] = useState<RRuleWeekday[]>(["MO", "WE", "FR"]);
  const [monthlyMode, setMonthlyMode] = useState<MonthlyMode>("day-of-month");
  const [monthDay, setMonthDay] = useState(1);
  const [ordinal, setOrdinal] = useState(1);
  const [nthWeekday, setNthWeekday] = useState<RRuleWeekday>("MO");
  const [byMonth, setByMonth] = useState(1);
  const [endMode, setEndMode] = useState<EndMode>("never");
  const [count, setCount] = useState(10);
  const [untilDate, setUntilDate] = useState(() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [copied, setCopied] = useState(false);

  const built = useMemo(() => {
    let parts: RRuleParts = { freq };
    if (interval > 1) parts.interval = interval;

    if (freq === "WEEKLY" && byDay.length) {
      parts.byDay = byDay.map((weekday): RRuleByDay => ({ weekday }));
    }
    if (freq === "MONTHLY") {
      if (monthlyMode === "day-of-month") parts.byMonthDay = [monthDay];
      else parts.byDay = [{ weekday: nthWeekday, ordinal }];
    }
    if (freq === "YEARLY") {
      parts.byMonth = [byMonth];
      parts.byMonthDay = [monthDay];
    }

    if (endMode === "count") {
      parts = withEnd(parts, { type: "count", count: Math.max(1, count) });
    } else if (endMode === "until") {
      const [y, m, d] = untilDate.split("-").map(Number);
      if (y && m && d) parts = withEnd(parts, { type: "until", until: { year: y, month: m, day: d } });
    }

    const rule = serializeRRule(parts);

    // the series is anchored today so the dates below are ones you recognise
    const start = new Date();
    start.setHours(9, 0, 0, 0);
    const horizon = new Date(start);
    horizon.setFullYear(horizon.getFullYear() + 5);
    const { occurrences } = expandRecurrence(
      {
        id: "preview",
        title: "Occurrence",
        start: start.toISOString(),
        end: new Date(start.getTime() + 30 * 60_000).toISOString(),
        rrule: rule,
      },
      { start, end: horizon },
      { limit: 6 },
    );

    return { rule, english: describeRRule(parts), dates: occurrences.map((o) => new Date(o.start)) };
  }, [freq, interval, byDay, monthlyMode, monthDay, ordinal, nthWeekday, byMonth, endMode, count, untilDate]);

  const presets = useMemo(() => presetsFor(new Date()).filter((p) => p.rule), []);

  const toggleDay = (day: RRuleWeekday) =>
    setByDay((prev) =>
      prev.includes(day)
        ? prev.filter((d) => d !== day)
        : // keep the list in week order so the serialised rule is stable
          WEEK_ORDER.filter((d) => d === day || prev.includes(d)),
    );

  const copy = async () => {
    await navigator.clipboard.writeText(built.rule);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const unit = FREQS.find((f) => f.id === freq)!.unit;

  return (
    <div className="grid gap-px overflow-hidden rounded-xl border bg-border lg:grid-cols-[minmax(0,23rem)_minmax(0,1fr)]">
      <div className="flex flex-col gap-6 bg-card p-6">
        <Field label="repeats">
          <Chips
            options={FREQS.map((f) => ({ value: f.id, label: f.label }))}
            value={freq}
            onChange={(v) => setFreq(v)}
          />
        </Field>

        <Field label={`every N ${unit}`}>
          <input
            type="number"
            min={1}
            max={99}
            value={interval}
            onChange={(e) => setInterval(Math.max(1, Number(e.target.value) || 1))}
            className="w-24 rounded-lg border bg-background px-3 py-2 font-mono text-sm tabular-nums outline-none focus-visible:border-input focus-visible:ring-[3px] focus-visible:ring-ring/24"
          />
        </Field>

        {freq === "WEEKLY" && (
          <Field label="on these days">
            <div className="flex flex-wrap gap-1.5">
              {WEEK_ORDER.map((day) => (
                <button
                  key={day}
                  type="button"
                  aria-pressed={byDay.includes(day)}
                  onClick={() => toggleDay(day)}
                  className={cn(
                    "rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/24",
                    byDay.includes(day)
                      ? "border-foreground/30 bg-accent text-foreground"
                      : "text-muted-foreground hover:border-foreground/30 hover:text-foreground",
                  )}
                >
                  {DAY_LABEL[day]}
                </button>
              ))}
            </div>
            {byDay.length === 0 && (
              <p className="text-xs text-muted-foreground">
                With no days selected the rule falls back to the start date&rsquo;s weekday.
              </p>
            )}
          </Field>
        )}

        {freq === "MONTHLY" && (
          <>
            <Field label="by">
              <Chips
                options={[
                  { value: "day-of-month" as MonthlyMode, label: "day of month" },
                  { value: "nth-weekday" as MonthlyMode, label: "nth weekday" },
                ]}
                value={monthlyMode}
                onChange={setMonthlyMode}
              />
            </Field>
            {monthlyMode === "day-of-month" ? (
              <Field label="day">
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={monthDay}
                  onChange={(e) => setMonthDay(Math.min(31, Math.max(1, Number(e.target.value) || 1)))}
                  className="w-24 rounded-lg border bg-background px-3 py-2 font-mono text-sm tabular-nums outline-none focus-visible:border-input focus-visible:ring-[3px] focus-visible:ring-ring/24"
                />
              </Field>
            ) : (
              <>
                <Field label="which">
                  <Chips options={ORDINALS} value={ordinal} onChange={setOrdinal} />
                </Field>
                <Field label="weekday">
                  <Chips
                    options={WEEK_ORDER.map((d) => ({ value: d, label: DAY_LABEL[d] }))}
                    value={nthWeekday}
                    onChange={setNthWeekday}
                  />
                </Field>
              </>
            )}
          </>
        )}

        {freq === "YEARLY" && (
          <>
            <Field label="month">
              <Chips
                options={MONTHS.map((m, i) => ({ value: i + 1, label: m }))}
                value={byMonth}
                onChange={setByMonth}
              />
            </Field>
            <Field label="day">
              <input
                type="number"
                min={1}
                max={31}
                value={monthDay}
                onChange={(e) => setMonthDay(Math.min(31, Math.max(1, Number(e.target.value) || 1)))}
                className="w-24 rounded-lg border bg-background px-3 py-2 font-mono text-sm tabular-nums outline-none focus-visible:border-input focus-visible:ring-[3px] focus-visible:ring-ring/24"
              />
            </Field>
          </>
        )}

        <Field label="ends">
          <Chips
            options={[
              { value: "never" as EndMode, label: "never" },
              { value: "count" as EndMode, label: "after N" },
              { value: "until" as EndMode, label: "on a date" },
            ]}
            value={endMode}
            onChange={setEndMode}
          />
          {endMode === "count" && (
            <input
              type="number"
              min={1}
              max={999}
              value={count}
              onChange={(e) => setCount(Math.max(1, Number(e.target.value) || 1))}
              className="mt-1 w-24 rounded-lg border bg-background px-3 py-2 font-mono text-sm tabular-nums outline-none focus-visible:border-input focus-visible:ring-[3px] focus-visible:ring-ring/24"
            />
          )}
          {endMode === "until" && (
            <input
              type="date"
              value={untilDate}
              onChange={(e) => setUntilDate(e.target.value)}
              className="mt-1 rounded-lg border bg-background px-3 py-2 font-mono text-sm outline-none focus-visible:border-input focus-visible:ring-[3px] focus-visible:ring-ring/24"
            />
          )}
        </Field>
      </div>

      <div className="flex flex-col gap-px bg-border">
        <div className="bg-card p-6">
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs text-muted-foreground">your rule</span>
            <Button size="sm" variant="ghost" onClick={copy}>
              {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
          <pre className="mt-3 overflow-x-auto rounded-lg border bg-background p-4 font-mono text-sm">
            <code>RRULE:{built.rule}</code>
          </pre>
          <p className="mt-3 font-heading text-xl font-semibold tracking-tight text-balance">
            {built.english}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Written by <code className="font-mono">serializeRRule()</code>, then read back by{" "}
            <code className="font-mono">describeRRule()</code> — the sentence comes from the rule,
            not from the form.
          </p>
        </div>

        <div className="bg-card p-6">
          <span className="font-mono text-xs text-muted-foreground">
            the next {built.dates.length} occurrences, from today
          </span>
          <ol className="mt-3 grid gap-x-8 gap-y-1.5 sm:grid-cols-2">
            {built.dates.map((d, i) => (
              <li key={d.toISOString()} className="flex items-baseline gap-3 font-mono text-sm tabular-nums">
                <span className="w-5 shrink-0 text-right text-muted-foreground">{i + 1}</span>
                <span>{DATE_FMT.format(d)}</span>
              </li>
            ))}
          </ol>
          {built.dates.length === 0 && (
            <p className="mt-3 text-sm text-muted-foreground">
              This rule produces nothing in the next five years. A 31st in a short month is the
              usual reason.
            </p>
          )}
        </div>

        <div className="bg-card p-6">
          <span className="font-mono text-xs text-muted-foreground">start from a preset</span>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {presets.map((p) => (
              <Link
                key={p.id}
                href={`/tools/rrule#${encodeURIComponent(p.rule!)}`}
                className="rounded-md border px-2.5 py-1 font-mono text-[11px] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
              >
                {p.label}
              </Link>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            These are the presets kloq&rsquo;s own recurrence menu offers, from{" "}
            <code className="font-mono">presetsFor()</code>. Already have a rule?{" "}
            <Link href="/tools/rrule" className="underline underline-offset-4 hover:text-foreground">
              Explain it instead
            </Link>
            .
          </p>
        </div>
      </div>
    </div>
  );
}
