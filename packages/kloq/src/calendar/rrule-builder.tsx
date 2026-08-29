"use client";

/**
 * rrule-builder — the recurrence control, a thin shell over `lib/rrule.ts`.
 * The rule string is the state: every control commits through `onChange`.
 */

import { Check, ChevronDown, ChevronLeft, Repeat } from "lucide-react";
import { Button } from "../ui/button";
import { useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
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
import { pad2 } from "../lib/date-math";
import { useEscapeCapture } from "../lib/use-escape-capture";

type MonthlyMode = "day" | "nth" | "last";

export const DEFAULT_COUNT = 10;

/** Which occurrence of its weekday `date` is, counting forward (1–5); never the `-1` reading. */
export const forwardNth = (date: Date): number => Math.ceil(date.getDate() / 7);

export const monthlyModeOf = (parts: RRuleParts): MonthlyMode => {
  const ordinal = parts.byDay?.[0]?.ordinal ?? parts.bySetPos?.[0];
  if (ordinal === undefined) return "day";
  return ordinal < 0 ? "last" : "nth";
};

const bare = (parts: RRuleParts): RRuleParts => {
  const next: RRuleParts = { ...parts };
  delete next.byDay;
  delete next.byMonthDay;
  delete next.byMonth;
  delete next.bySetPos;
  return next;
};

// `BYSETPOS` is never emitted: `isExpressible` rejects rules carrying both spellings.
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

const carriedMode = (parts: RRuleParts): MonthlyMode =>
  parts.freq === "MONTHLY" || parts.freq === "YEARLY"
    ? monthlyModeOf(parts)
    : "day";

export const defaultPartsFor = (date: Date): RRuleParts => ({
  freq: "WEEKLY",
  byDay: [{ weekday: weekdayCodeOf(date) }],
});

// Emptying BYDAY is a no-op: bare FREQ=WEEKLY repeats on the start day anyway.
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

export const parseInterval = (raw: string): number | null => {
  if (!/^\d+$/.test(raw.trim())) return null;
  const n = Number(raw.trim());
  return n >= 1 && n <= 999 ? n : null;
};

export const parseCount = parseInterval;

export const defaultUntilDate = (date: Date, freq: RRuleFreq): Date => {
  const out = new Date(date);
  out.setHours(0, 0, 0, 0);
  const months = { DAILY: 1, WEEKLY: 3, MONTHLY: 12, YEARLY: 60 }[freq];
  out.setMonth(out.getMonth() + months);
  return out;
};

export const untilInputValue = (parts: RRuleParts): string => {
  const until = parts.until;
  if (!until) return "";
  return `${String(until.year).padStart(4, "0")}-${pad2(until.month)}-${pad2(until.day)}`;
};

// Parsed field-wise: `new Date("YYYY-MM-DD")` is UTC midnight, the previous day west of GMT.
export const dateFromInputValue = (value: string): Date | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const [, y, mo, d] = m;
  const date = new Date(Number(y), Number(mo) - 1, Number(d));
  return Number.isNaN(date.getTime()) ? null : date;
};

const GHOST_ROW = cn(
  "flex w-full items-center gap-2 rounded-lg border border-transparent bg-transparent",
  "px-2 py-1 text-left text-xs transition-[background-color,border-color] duration-150",
  "hover:border-input hover:bg-background dark:hover:bg-transparent dark:hover:bg-input/32",
  "focus-visible:border-input focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/24",
);

const SEGMENT = cn(
  "flex-1 cursor-pointer rounded-[calc(var(--radius-md)-2px)] px-2 py-1 text-center text-[11px] leading-4",
  "text-muted-foreground transition-colors hover:text-foreground",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
  "aria-checked:bg-background aria-checked:text-foreground aria-checked:shadow-(--shadow-xs)",
);

const PILL = cn(
  "size-7 rounded-full text-[11px] transition-colors",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-popover",
);
const PILL_ON = "bg-primary text-primary-foreground";
const PILL_OFF = "bg-muted text-muted-foreground hover:bg-accent hover:text-foreground";

const ORDINAL_WORDS = ["first", "second", "third", "fourth", "fifth"] as const;

const MONTHS_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

const WEEKDAY_INITIALS = ["S", "M", "T", "W", "T", "F", "S"] as const;
const WEEKDAY_NAMES = [
  "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday",
] as const;

function Row({
  label,
  align = "center",
  children,
}: {
  label?: string;
  align?: "center" | "start";
  children: ReactNode;
}) {
  return (
    <div className={cn("flex gap-2", align === "center" ? "items-center" : "items-start")}>
      <span
        className={cn(
          "w-12 shrink-0 text-[11px] leading-4 text-muted-foreground",
          align === "start" && "pt-1.5",
        )}
      >
        {label}
      </span>
      <div className="flex min-w-0 flex-1 items-center gap-1.5">{children}</div>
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
        "flex min-w-0 flex-1 items-center gap-0.5 rounded-md bg-muted p-0.5",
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

export interface RRuleBuilderProps {
  /** The event's `RRULE` (no `RRULE:` prefix needed), or absent for none. */
  value?: string;
  /** The event's start — the anchor preset labels and default by-parts derive from. */
  date: Date;
  /** Commit. `undefined` clears recurrence entirely. */
  onChange: (rule: string | undefined) => void;
  /** Renders the summary as static text with no controls. */
  readOnly?: boolean;
  /** Forwarded to `describeRRule` / `presetsFor` for non-en-US hosts. */
  describeOptions?: PresetOptions;
  /** Lets the panel focus the trigger after revealing the row. */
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
  const [typing, setTyping] = useState<{ interval?: string; count?: string }>({});
  const rootRef = useRef<HTMLDivElement>(null);

  // `date` is re-created by the caller per render, so memos key on its epoch value.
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
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const current = useMemo(() => parts ?? defaultPartsFor(date), [parts, dateMs]);
  const liveSummary = useMemo(
    () => describeRRule(current, describeOptions),
    [current, describeOptions],
  );

  const commit = (next: RRuleParts) => onChange(serializeRRule(next));
  const monthlyMode = monthlyModeOf(current);

  // Groups that commit-and-close use manual activation; cheap commits follow focus.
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

  // Escape must be caught in the capture phase to beat the panel's `window` listener.
  useEscapeCapture(open, () => {
    setOpen(false);
    triggerRef?.current?.focus();
  });

  // A rule the builder can't round-trip is shown read-only, never rewritten.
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

  const end = endOf(current);
  const setEnd = (next: RRuleEnd) => commit(withEnd(current, next));

  const pickPreset = (id: string, rule: string | null) => {
    if (id === "custom") {
      // The custom page edits a real rule, so opening it commits one.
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

        <PopoverPopup
          side="right"
          align="center"
          sideOffset={12}
          collisionAvoidance={{ side: "flip", align: "shift" }}
          className="w-80"
        >
          <div className="-m-2 flex max-h-[min(30rem,80vh)] flex-col overflow-y-auto">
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
            <div className="flex flex-col gap-2.5 p-1.5">
              <div className="flex items-center gap-1.5">
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Back to repeat presets"
                  className="-ms-1 shrink-0 text-muted-foreground"
                  onClick={() => setPage("presets")}
                >
                  <ChevronLeft aria-hidden />
                </Button>
                <span className="text-xs font-medium text-foreground">
                  Custom recurrence
                </span>
              </div>

              <Row label="Every">
                <Input
                  type="number"
                  min={1}
                  max={999}
                  size="sm"
                  aria-label="Repeat interval"
                  className="w-12 shrink-0"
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
              </Row>

              {current.freq === "WEEKLY" ? (
                <Row label="On">
                  <div
                    className="flex flex-1 items-center justify-between"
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
                          className={cn(PILL, on ? PILL_ON : PILL_OFF)}
                        >
                          {WEEKDAY_INITIALS[i]}
                        </button>
                      );
                    })}
                  </div>
                </Row>
              ) : null}

              {current.freq === "YEARLY" ? (
                <Row label="In" align="start">
                  <div
                    role="radiogroup"
                    aria-label="Month"
                    className="grid flex-1 grid-cols-6 gap-1"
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
                            "rounded-md py-1 text-[11px] leading-4 transition-colors",
                            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            on ? PILL_ON : PILL_OFF,
                          )}
                        >
                          {m}
                        </button>
                      );
                    })}
                  </div>
                </Row>
              ) : null}

              {current.freq === "MONTHLY" || current.freq === "YEARLY" ? (
                <Row label="On" align="start">
                  <div
                    role="radiogroup"
                    aria-label="Repeat on"
                    className="flex flex-1 flex-col overflow-hidden rounded-md border"
                  >
                    {(
                      [
                        ["day", `Day ${date.getDate()}`],
                        ["nth", `The ${nthWord} ${anchorWeekday}`],
                        ["last", `The last ${anchorWeekday}`],
                      ] as const
                    ).map(([mode, label]) => {
                      const on = monthlyMode === mode;
                      return (
                        <button
                          key={mode}
                          type="button"
                          role="radio"
                          aria-checked={on}
                          {...modeProps(mode)}
                          onClick={() =>
                            commit(setMonthlyMode(current, mode, date))
                          }
                          className={cn(
                            "flex items-center gap-2 px-2 py-1.5 text-left text-[11px] leading-4 transition-colors",
                            "not-first:border-t focus-visible:relative focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                            on
                              ? "bg-accent/70 text-foreground"
                              : "text-muted-foreground hover:bg-accent/40 hover:text-foreground",
                          )}
                        >
                          <Check
                            aria-hidden
                            className={cn("size-3 shrink-0", !on && "opacity-0")}
                          />
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </Row>
              ) : null}

              {/* routed through withEnd so COUNT/UNTIL stay exclusive */}
              <Row label="Ends">
                <Segmented
                  label="Ends"
                  value={end.type}
                  options={[
                    { key: "never", label: "Never" },
                    { key: "until", label: "On date" },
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
                <Row>
                  <Input
                    type="date"
                    size="sm"
                    aria-label="Repeat until"
                    className="flex-1"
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
                </Row>
              ) : null}

              {end.type === "count" ? (
                <Row>
                  <Input
                    type="number"
                    min={1}
                    max={999}
                    size="sm"
                    aria-label="Number of occurrences"
                    className="w-14 shrink-0"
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
                    {end.count === 1 ? "occurrence" : "occurrences"}
                  </span>
                </Row>
              ) : null}

              <Separator className="mt-0.5" />

              <div className="flex items-center gap-2">
                <Repeat aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                <p
                  aria-live="polite"
                  className="min-w-0 flex-1 truncate text-xs text-foreground"
                >
                  {liveSummary}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2">
                <Button
                  variant="ghost"
                  size="xs"
                  className="-ms-1.5 font-normal text-muted-foreground hover:text-destructive-foreground"
                  onClick={() => {
                    onChange(undefined);
                    setPage("presets");
                    setOpen(false);
                  }}
                >
                  Remove recurrence
                </Button>
                <Button
                  size="xs"
                  onClick={() => {
                    setOpen(false);
                    triggerRef?.current?.focus();
                  }}
                >
                  Done
                </Button>
              </div>
            </div>
          )}
          </div>
        </PopoverPopup>
      </Popover>
    </div>
  );
}
