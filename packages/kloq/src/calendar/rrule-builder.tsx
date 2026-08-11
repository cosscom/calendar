"use client";

/**
 * rrule-builder — the recurrence control (PLAN.md Tier 3 item 11a).
 *
 * A thin shell over `lib/rrule.ts`: presets come from `presetsFor`, the live
 * summary from `describeRRule`, and the read-only degrade from `isExpressible`.
 * Nothing here parses or formats an RRULE by hand.
 *
 * Three rules of the house:
 *
 * 1. **The rule string is the state.** There is no draft copy of the parts —
 *    every control edits `value` and commits through `onChange` immediately,
 *    the same way the panel's title input commits per keystroke. That keeps
 *    undo/redo and the `onCommit` seam covering recurrence for free.
 * 2. **Ends go through `withEnd`.** COUNT and UNTIL are mutually exclusive
 *    (RFC 5545 §3.3.10) and `serializeRRule` throws if both are set, so the
 *    Never / On / After control never assigns either field directly.
 * 3. **Nothing we can't edit is rewritten.** A rule that doesn't parse, or
 *    that `isExpressible` rejects, renders as a read-only "Custom rule" chip
 *    carrying its own `describeRRule` summary — no controls, no save path.
 */

import { Check, ChevronDown, ChevronLeft, Repeat } from "lucide-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { useRovingRadioGroup } from "./use-roving-radiogroup";
import { Input } from "../ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Separator } from "../ui/separator";
import { cn } from "../lib/utils";
import {
  describeRRule,
  endOf,
  isExpressible,
  parseRRule,
  presetIdFor,
  presetsFor,
  serializeRRule,
  untilFromDate,
  weekdayCodeOf,
  WEEKDAY_CODES,
  withEnd,
  type PresetOptions,
  type RRuleEnd,
  type RRuleFreq,
  type RRuleParts,
  type RRuleWeekday,
} from "../lib/rrule";

/* -------------------------------------------------------------------------
 * Pure builder-state helpers (unit-tested in rrule-builder.test.ts)
 * ---------------------------------------------------------------------- */

/** The three shapes the monthly (and yearly-within-a-month) picker offers. */
export type MonthlyMode = "day" | "nth" | "last";

/** Default `COUNT` when the user switches Ends to "After N times". */
export const DEFAULT_COUNT = 10;

/**
 * Which occurrence of its weekday `date` is, counting forward — 1–5.
 *
 * Distinct from `nthWeekdayOfMonth`, which prefers the `-1` ("last") reading
 * for the final occurrence. The picker offers "last" as its own option, so
 * the "nth" option always wants the forward count.
 */
export const forwardNth = (date: Date): number => Math.ceil(date.getDate() / 7);

/** Reads the monthly picker's mode off a rule. */
export const monthlyModeOf = (parts: RRuleParts): MonthlyMode => {
  const ordinal = parts.byDay?.[0]?.ordinal ?? parts.bySetPos?.[0];
  if (ordinal === undefined) return "day";
  return ordinal < 0 ? "last" : "nth";
};

/** Strips every by-part the builder owns; keeps freq, interval and the end. */
const bare = (parts: RRuleParts): RRuleParts => {
  const next: RRuleParts = { ...parts };
  delete next.byDay;
  delete next.byMonthDay;
  delete next.byMonth;
  delete next.bySetPos;
  return next;
};

/**
 * Applies a monthly mode, anchored on the event's start date.
 *
 * `BYSETPOS` is never emitted: `BYDAY=3TU` says the same thing in one
 * property, and `isExpressible` rejects rules carrying both spellings.
 */
export const setMonthlyMode = (
  parts: RRuleParts,
  mode: MonthlyMode,
  date: Date,
): RRuleParts => {
  const next = bare(parts);
  if (parts.byMonth?.length) next.byMonth = [...parts.byMonth];
  if (mode === "day") {
    next.byMonthDay = [date.getDate()];
    return next;
  }
  next.byDay = [
    {
      weekday: weekdayCodeOf(date),
      ordinal: mode === "last" ? -1 : forwardNth(date),
    },
  ];
  return next;
};

/**
 * Rebuilds the by-parts for a frequency, anchored on `date`.
 *
 * Interval and the end condition survive the switch — they read the same
 * under any frequency. Monthly ⇄ yearly also keeps the monthly mode, because
 * "the third Tuesday" means the same thing on both pages.
 */
export const setFreq = (
  parts: RRuleParts,
  freq: RRuleFreq,
  date: Date,
): RRuleParts => {
  if (freq === parts.freq) return parts;
  const next = bare({ ...parts, freq });

  switch (freq) {
    case "DAILY":
      return next;
    case "WEEKLY":
      return { ...next, byDay: [{ weekday: weekdayCodeOf(date) }] };
    case "MONTHLY":
      return setMonthlyMode(next, carriedMode(parts), date);
    case "YEARLY":
      return setMonthlyMode(
        { ...next, byMonth: [date.getMonth() + 1] },
        carriedMode(parts),
        date,
      );
  }
};

/** The monthly mode a MONTHLY/YEARLY rule was in, else the day-of-month one. */
const carriedMode = (parts: RRuleParts): MonthlyMode =>
  parts.freq === "MONTHLY" || parts.freq === "YEARLY"
    ? monthlyModeOf(parts)
    : "day";

/** The rule a fresh "Custom…" opens on: weekly, on the event's own weekday. */
export const defaultPartsFor = (date: Date): RRuleParts => ({
  freq: "WEEKLY",
  byDay: [{ weekday: weekdayCodeOf(date) }],
});

/**
 * Toggles a weekday in a `WEEKLY` rule's `BYDAY`.
 *
 * Emptying the list is a no-op: `FREQ=WEEKLY` with no `BYDAY` repeats on the
 * start day anyway, so clearing the row would show a summary that contradicts
 * the buttons ("Every week" with nothing lit).
 */
export const toggleWeekday = (
  parts: RRuleParts,
  weekday: RRuleWeekday,
): RRuleParts => {
  const current = parts.byDay ?? [];
  const has = current.some((d) => d.weekday === weekday);
  if (has && current.length === 1) return parts;
  return {
    ...parts,
    byDay: has
      ? current.filter((d) => d.weekday !== weekday)
      : [...current, { weekday }],
  };
};

/** Clamps a typed interval into 1–999; `null` for anything unusable. */
export const parseInterval = (raw: string): number | null => {
  if (!/^\d+$/.test(raw.trim())) return null;
  const n = Number(raw.trim());
  return n >= 1 && n <= 999 ? n : null;
};

/** Clamps a typed occurrence count into 1–999; `null` for anything unusable. */
export const parseCount = parseInterval;

/**
 * A sensible first `UNTIL` for each frequency — far enough out that the
 * series has occurrences, close enough that the date input opens near it.
 */
export const defaultUntilDate = (date: Date, freq: RRuleFreq): Date => {
  const out = new Date(date);
  out.setHours(0, 0, 0, 0);
  const months = { DAILY: 1, WEEKLY: 3, MONTHLY: 12, YEARLY: 60 }[freq];
  out.setMonth(out.getMonth() + months);
  return out;
};

const pad2 = (n: number) => String(n).padStart(2, "0");

/** `RRuleUntil` → the `YYYY-MM-DD` an `<input type="date">` wants. */
export const untilInputValue = (parts: RRuleParts): string => {
  const until = parts.until;
  if (!until) return "";
  return `${String(until.year).padStart(4, "0")}-${pad2(until.month)}-${pad2(until.day)}`;
};

/**
 * A date input's `YYYY-MM-DD` → a local `Date`, or `null` if incomplete.
 *
 * Parsed field-wise rather than through `new Date(value)`, which reads a
 * date-only string as UTC midnight and lands on the previous day west of
 * Greenwich — the one bug an "until 12 Dec" summary must never have.
 */
export const dateFromInputValue = (value: string): Date | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const [, y, mo, d] = m;
  const date = new Date(Number(y), Number(mo) - 1, Number(d));
  return Number.isNaN(date.getTime()) ? null : date;
};

/* -------------------------------------------------------------------------
 * Chrome
 * ---------------------------------------------------------------------- */

/**
 * The panel's ghost-field treatment, in its button form: a plain icon + text
 * row until you hover or focus it. `event-panel.tsx` keeps the input-group
 * twin of this; they're deliberately the same shape.
 */
const GHOST_ROW = cn(
  "flex w-full items-center gap-2 rounded-lg border border-transparent bg-transparent",
  "px-2 py-1 text-left text-xs transition-[background-color,border-color] duration-150",
  "hover:border-input hover:bg-background dark:hover:bg-transparent dark:hover:bg-input/32",
  "focus-visible:border-input focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/24",
);

/** Segmented-control button — the shape design mode's scheme picker uses. */
const SEGMENT = cn(
  "cursor-pointer rounded-[calc(var(--radius-md)-2px)] px-2 py-0.5 text-[11px]",
  "text-muted-foreground transition-colors hover:text-foreground",
  "aria-checked:bg-background aria-checked:text-foreground aria-checked:shadow-xs/5",
);

const ORDINAL_WORDS = ["first", "second", "third", "fourth", "fifth"] as const;

const MONTHS_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

const WEEKDAY_INITIALS = ["S", "M", "T", "W", "T", "F", "S"] as const;
const WEEKDAY_NAMES = [
  "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday",
] as const;

/** Grows the disclosure in place rather than snapping the panel taller. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="shrink-0 text-[11px] text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

function Segmented({
  label,
  options,
  value,
  onSelect,
  className,
}: {
  label: string;
  options: readonly { key: string; label: string; title?: string }[];
  value: string;
  onSelect: (key: string) => void;
  className?: string;
}) {
  const itemProps = useRovingRadioGroup({
    values: options.map((o) => o.key),
    checked: value,
    onCheck: onSelect,
    orientation: "horizontal",
  });
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        "flex items-center gap-0.5 rounded-md bg-muted p-0.5",
        className,
      )}
    >
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          role="radio"
          aria-checked={value === o.key}
          title={o.title}
          onClick={() => onSelect(o.key)}
          {...itemProps(o.key)}
          className={SEGMENT}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------
 * RRuleBuilder
 * ---------------------------------------------------------------------- */

export interface RRuleBuilderProps {
  /** The event's `RRULE` (no `RRULE:` prefix needed), or absent for none. */
  value?: string;
  /**
   * The event's start — the anchor every preset label and every default
   * by-part is derived from ("Monthly on the third Tuesday" needs a Tuesday).
   */
  date: Date;
  /** Commit. `undefined` clears recurrence entirely. */
  onChange: (rule: string | undefined) => void;
  /** Renders the summary as static text with no controls. */
  readOnly?: boolean;
  /**
   * Forwarded to `describeRRule` / `presetsFor` — weekday and month names,
   * the `UNTIL` format, and the two menu labels, for non-en-US hosts.
   */
  describeOptions?: PresetOptions;
  /** So the panel's add-a-field row can focus the trigger after revealing it. */
  triggerRef?: RefObject<HTMLButtonElement | null>;
  className?: string;
}

export function RRuleBuilder({
  value,
  date,
  onChange,
  readOnly = false,
  describeOptions,
  triggerRef,
  className,
}: RRuleBuilderProps) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<"presets" | "custom">("presets");
  /** Uncommitted number-field text, so a field can be empty mid-typing. */
  const [typing, setTyping] = useState<{ interval?: string; count?: string }>({});
  const rootRef = useRef<HTMLDivElement>(null);

  /* Parsing and describing are memoised — they otherwise re-run on every
     panel keystroke. `date` is re-created by the caller per render, so the
     memos key on its epoch value instead. */
  const dateMs = date.getTime();
  const parts = useMemo(() => (value ? parseRRule(value) : null), [value]);
  const editable = !value || (parts !== null && isExpressible(parts));
  const summary = useMemo(
    () =>
      value
        ? describeRRule(value, describeOptions)
        : (describeOptions?.noneLabel ?? "Does not repeat"),
    [value, describeOptions],
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const presets = useMemo(() => presetsFor(date, describeOptions), [dateMs, describeOptions]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const activeId = useMemo(() => presetIdFor(value ?? null, date), [value, dateMs]);
  /** Every control edits the live rule; `parts` is null only for "no rule". */
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const current = useMemo(() => parts ?? defaultPartsFor(date), [parts, dateMs]);
  const liveSummary = useMemo(
    () => describeRRule(current, describeOptions),
    [current, describeOptions],
  );

  const commit = (next: RRuleParts) => onChange(serializeRRule(next));
  const monthlyMode = monthlyModeOf(current);

  /* Roving tabindex for the popover's radio groups. The preset list and the
     calendar-style pickers that COMMIT-and-close use manual activation
     (arrows move focus, Enter/Space picks); cheap commits follow focus. */
  const presetProps = useRovingRadioGroup({
    values: presets.map((p) => p.id),
    checked: activeId ?? null,
    orientation: "vertical",
    select: "manual",
  });
  const monthProps = useRovingRadioGroup({
    values: MONTHS_SHORT,
    checked: MONTHS_SHORT[((current.byMonth ?? [])[0] ?? 0) - 1] ?? null,
    onCheck: (m) => commit({ ...current, byMonth: [MONTHS_SHORT.indexOf(m) + 1] }),
  });
  const modeProps = useRovingRadioGroup({
    values: ["day", "nth", "last"] as const,
    checked: monthlyMode,
    onCheck: (mode) => commit(setMonthlyMode(current, mode, date)),
    orientation: "vertical",
  });

  // Escape closes the builder, not the panel. The panel's own listener is on
  // `window`, so this has to intercept in the capture phase to win.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      triggerRef?.current?.focus();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [open, triggerRef]);

  /* ── read-only paths ────────────────────────────────────────────────── */

  // A rule the builder can't round-trip is shown, never rewritten: PLAN.md
  // asks for a read-only "Custom rule" chip rather than a silent drop.
  if (readOnly || !editable) {
    return (
      <div
        className={cn("flex items-center gap-2 px-2 py-1 text-xs", className)}
        title={!editable ? value : undefined}
      >
        <Repeat aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate text-foreground">{summary}</span>
        {!editable ? (
          <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
            Custom rule
          </span>
        ) : null}
      </div>
    );
  }

  /* ── commits ────────────────────────────────────────────────────────── */

  const end = endOf(current);
  const setEnd = (next: RRuleEnd) => commit(withEnd(current, next));

  const pickPreset = (id: string, rule: string | null) => {
    if (id === "custom") {
      // The custom page edits a real rule, so opening it commits one — the
      // event's own weekday, weekly, unless there's already something to edit.
      if (!parts) commit(defaultPartsFor(date));
      setPage("custom");
      return;
    }
    onChange(rule ?? undefined);
    setOpen(false);
  };

  const interval = current.interval ?? 1;
  const anchorWeekday = WEEKDAY_NAMES[date.getDay()];
  const nthWord = ORDINAL_WORDS[forwardNth(date) - 1] ?? "fifth";

  const FREQ_OPTIONS = [
    { key: "DAILY", label: interval === 1 ? "day" : "days" },
    { key: "WEEKLY", label: interval === 1 ? "week" : "weeks" },
    { key: "MONTHLY", label: interval === 1 ? "month" : "months" },
    { key: "YEARLY", label: interval === 1 ? "year" : "years" },
  ] as const;

  /* ── render ─────────────────────────────────────────────────────────── */

  return (
    <div ref={rootRef} className={cn("flex flex-col gap-1", className)}>
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (next) setPage(activeId === "custom" ? "custom" : "presets");
        }}
      >
        <PopoverTrigger
          ref={triggerRef}
          aria-label={`Recurrence — ${summary}`}
          className={cn(GHOST_ROW, "group w-full")}
        >
          <Repeat aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate text-foreground">{summary}</span>
          <ChevronDown
            aria-hidden
            className={cn(
              "size-3 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none",
              open && "rotate-180",
            )}
          />
        </PopoverTrigger>

        {/* Portaled, like the calendar picker — see calendar-field.tsx. */}
        <PopoverPopup side="bottom" align="start" className="w-72">
          <div className="-m-2 flex max-h-[min(20rem,45vh)] flex-col overflow-y-auto">
          {page === "presets" ? (
            <div role="radiogroup" aria-label="Repeat" className="flex flex-col">
              {presets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={activeId === p.id}
                  {...presetProps(p.id)}
                  onClick={() => pickPreset(p.id, p.rule)}
                  className={cn(
                    "flex items-center gap-2 rounded-md px-2 py-1 text-left text-xs transition-colors",
                    "text-foreground hover:bg-accent",
                    activeId === p.id && "bg-accent/60",
                  )}
                >
                  <Check
                    aria-hidden
                    className={cn(
                      "size-3 shrink-0 text-muted-foreground",
                      activeId !== p.id && "opacity-0",
                    )}
                  />
                  <span className="min-w-0 flex-1 truncate">{p.label}</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="flex flex-col gap-2 p-1">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Back to repeat presets"
                  className="-ml-1 inline-flex size-5 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  onClick={() => setPage("presets")}
                >
                  <ChevronLeft aria-hidden className="size-3.5" />
                </button>
                <span className="text-[11px] text-muted-foreground">
                  Custom recurrence
                </span>
              </div>

              {/* repeat every [N] [unit] */}
              <Row label="Repeat every">
                <div className="flex items-center gap-1.5">
                  <Input
                    type="number"
                    min={1}
                    max={999}
                    size="sm"
                    aria-label="Repeat interval"
                    className="w-14"
                    value={typing.interval ?? String(interval)}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setTyping((t) => ({ ...t, interval: raw }));
                      const n = parseInterval(raw);
                      if (n !== null) commit({ ...current, interval: n });
                    }}
                    onBlur={() => setTyping((t) => ({ ...t, interval: undefined }))}
                  />
                  <Segmented
                    label="Repeat unit"
                    value={current.freq}
                    options={FREQ_OPTIONS}
                    onSelect={(key) =>
                      commit(setFreq(current, key as RRuleFreq, date))
                    }
                  />
                </div>
              </Row>

              {/* weekly — S M T W T F S */}
              {current.freq === "WEEKLY" ? (
                <div
                  className="flex items-center justify-between gap-0.5"
                  role="group"
                  aria-label="Repeat on"
                >
                  {WEEKDAY_CODES.map((code, i) => {
                    const on = (current.byDay ?? []).some(
                      (d) => d.weekday === code,
                    );
                    return (
                      <button
                        key={code}
                        type="button"
                        aria-pressed={on}
                        aria-label={WEEKDAY_NAMES[i]}
                        onClick={() => commit(toggleWeekday(current, code))}
                        className={cn(
                          "size-6 rounded-full text-[11px] transition-colors",
                          on
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {WEEKDAY_INITIALS[i]}
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {/* yearly — which month */}
              {current.freq === "YEARLY" ? (
                <div
                  role="radiogroup"
                  aria-label="Month"
                  className="grid grid-cols-6 gap-0.5"
                >
                  {MONTHS_SHORT.map((m, i) => {
                    const on = (current.byMonth ?? [])[0] === i + 1;
                    return (
                      <button
                        key={m}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        {...monthProps(m)}
                        onClick={() => commit({ ...current, byMonth: [i + 1] })}
                        className={cn(
                          "rounded-md py-0.5 text-[11px] transition-colors",
                          on
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {m}
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {/* monthly + yearly — day N / the nth weekday / the last weekday */}
              {current.freq === "MONTHLY" || current.freq === "YEARLY" ? (
                <div
                  role="radiogroup"
                  aria-label="Repeat on"
                  className="flex flex-col gap-0.5"
                >
                  {(
                    [
                      ["day", `on day ${date.getDate()}`],
                      ["nth", `on the ${nthWord} ${anchorWeekday}`],
                      ["last", `on the last ${anchorWeekday}`],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      role="radio"
                      aria-checked={monthlyMode === mode}
                      {...modeProps(mode)}
                      onClick={() =>
                        commit(setMonthlyMode(current, mode, date))
                      }
                      className={cn(
                        "flex items-center gap-2 rounded-md px-1.5 py-0.5 text-left text-[11px] transition-colors hover:bg-accent",
                        monthlyMode === mode
                          ? "text-foreground"
                          : "text-muted-foreground",
                      )}
                    >
                      <span
                        aria-hidden
                        className={cn(
                          "size-2 shrink-0 rounded-full",
                          monthlyMode === mode
                            ? "bg-primary"
                            : "bg-muted-foreground/30",
                        )}
                      />
                      {label}
                    </button>
                  ))}
                </div>
              ) : null}

              <Separator />

              {/* ends — routed through withEnd so COUNT/UNTIL stay exclusive */}
              <Row label="Ends">
                <Segmented
                  label="Ends"
                  value={end.type}
                  options={[
                    { key: "never", label: "Never" },
                    { key: "until", label: "On" },
                    { key: "count", label: "After" },
                  ]}
                  onSelect={(key) => {
                    if (key === "never") return setEnd({ type: "never" });
                    if (key === "count") {
                      return setEnd({
                        type: "count",
                        count: current.count ?? DEFAULT_COUNT,
                      });
                    }
                    setEnd({
                      type: "until",
                      until:
                        current.until ??
                        untilFromDate(defaultUntilDate(date, current.freq)),
                    });
                  }}
                />
              </Row>

              {end.type === "until" ? (
                <Input
                  type="date"
                  size="sm"
                  aria-label="Repeat until"
                  min={untilInputValue({
                    ...current,
                    until: untilFromDate(date),
                  })}
                  value={untilInputValue(current)}
                  onChange={(e) => {
                    const picked = dateFromInputValue(e.target.value);
                    if (!picked) return;
                    setEnd({ type: "until", until: untilFromDate(picked) });
                  }}
                />
              ) : null}

              {end.type === "count" ? (
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    min={1}
                    max={999}
                    size="sm"
                    aria-label="Number of occurrences"
                    className="w-16"
                    value={typing.count ?? String(end.count)}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setTyping((t) => ({ ...t, count: raw }));
                      const n = parseCount(raw);
                      if (n !== null) setEnd({ type: "count", count: n });
                    }}
                    onBlur={() => setTyping((t) => ({ ...t, count: undefined }))}
                  />
                  <span className="text-[11px] text-muted-foreground">
                    {end.count === 1 ? "time" : "times"}
                  </span>
                </div>
              ) : null}

              {/* the whole trick: what people actually read */}
              <p
                aria-live="polite"
                className="rounded-md bg-muted/60 px-2 py-1 text-[11px] text-muted-foreground"
              >
                {liveSummary}
              </p>

              <button
                type="button"
                className="self-start rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                onClick={() => {
                  onChange(undefined);
                  setPage("presets");
                  setOpen(false);
                }}
              >
                Remove recurrence
              </button>
            </div>
          )}
          </div>
        </PopoverPopup>
      </Popover>
    </div>
  );
}
