"use client";

/**
 * reminder-field — the panel's alert control (PLAN.md Tier 3 item 14).
 *
 * A thin shell over `lib/reminders.ts`, built to the same three rules the
 * recurrence builder follows:
 *
 * 1. **The list is the state.** There's no draft copy of the reminders —
 *    every control commits through `onChange` immediately, so undo/redo,
 *    persistence and the `onCommit` seam cover alerts for free. The only
 *    local state is the custom field's uncommitted text, which has to be
 *    allowed to be empty mid-typing.
 * 2. **Nothing here delivers anything.** This edits data. A host reads
 *    `nextReminderAt(event)` and owns the timer — see `lib/reminders.ts`.
 * 3. **Collapsed is a sentence.** The trigger row is the ghost-field shape
 *    the rest of the panel uses: an icon, `describeReminders`, a chevron.
 */

import { Bell, ChevronDown, Plus, X } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { Input } from "../ui/input";
import { cn } from "../lib/utils";
import {
  addReminder,
  describeReminder,
  describeReminders,
  MAX_REMINDERS,
  normalizeReminders,
  parseReminderAmount,
  removeReminder,
  REMINDER_PRESETS,
  REMINDER_UNITS,
  type ReminderUnit,
} from "../lib/reminders";
import type { Reminder } from "../lib/calendar-types";

const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";

const reduced = () =>
  typeof matchMedia === "function" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Same ghost-row treatment as `rrule-builder`; they're deliberately twins. */
const GHOST_ROW = cn(
  "flex w-full items-center gap-2 rounded-lg border border-transparent bg-transparent",
  "px-2 py-1 text-left text-xs transition-[background-color,border-color] duration-150",
  "hover:border-input hover:bg-background dark:hover:bg-input/32",
  "focus-visible:border-input focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/24",
);

function revealBody(el: HTMLElement | null) {
  if (!el || reduced() || el.dataset.revealed !== undefined) return;
  el.dataset.revealed = "";
  el.animate(
    [
      { opacity: 0, transform: "translateY(-4px)" },
      { opacity: 1, transform: "none" },
    ],
    { duration: 160, easing: EASE },
  );
}

const UNIT_LABEL: Record<ReminderUnit, string> = {
  minutes: "min",
  hours: "hours",
  days: "days",
  weeks: "weeks",
};

export interface ReminderFieldProps {
  /** The event's reminders. Normalised on every commit, never in place. */
  value?: readonly Reminder[];
  /** Commit. Always receives a canonical list; `[]` means "no reminders". */
  onChange: (next: Reminder[]) => void;
  /** Renders the summary as static text with no controls. */
  readOnly?: boolean;
  /** So the panel's add-a-field row can focus the trigger after revealing it. */
  triggerRef?: RefObject<HTMLButtonElement | null>;
  className?: string;
}

export function ReminderField({
  value,
  onChange,
  readOnly = false,
  triggerRef,
  className,
}: ReminderFieldProps) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [unit, setUnit] = useState<ReminderUnit>("minutes");
  const rootRef = useRef<HTMLDivElement>(null);

  const reminders = normalizeReminders(value);
  const summary = describeReminders(reminders);
  const full = reminders.length >= MAX_REMINDERS;

  // Escape closes this, not the panel. The panel's listener is on `window`,
  // so the intercept has to be in the capture phase to win — same trick the
  // recurrence builder uses.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const root = rootRef.current;
      if (!root || !root.contains(e.target as Node)) return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      triggerRef?.current?.focus();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [open, triggerRef]);

  if (readOnly) {
    if (reminders.length === 0) return null;
    return (
      <div className={cn("flex items-center gap-2 px-2 py-1 text-xs", className)}>
        <Bell aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate text-foreground">{summary}</span>
      </div>
    );
  }

  /** Add or remove — a preset row is a toggle, so one tap always does something. */
  const toggle = (minutesBefore: number) => {
    const present = reminders.some(
      (r) => r.minutesBefore === minutesBefore && !r.method,
    );
    if (present) {
      onChange(removeReminder(reminders, { minutesBefore }));
      return;
    }
    const next = addReminder(reminders, { minutesBefore });
    if (next) onChange(next);
  };

  const commitCustom = () => {
    const minutes = parseReminderAmount(amount, unit);
    if (minutes === null) return;
    const next = addReminder(reminders, { minutesBefore: minutes });
    if (next) onChange(next);
    setAmount("");
  };

  const customValid = parseReminderAmount(amount, unit) !== null;

  return (
    <div ref={rootRef} className={cn("flex flex-col gap-1", className)}>
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-label={`Reminders — ${summary}`}
        className={cn(GHOST_ROW, "group")}
        onClick={() => setOpen((v) => !v)}
      >
        <Bell aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        <span
          className={cn(
            "min-w-0 flex-1 truncate",
            reminders.length ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {summary}
        </span>
        <ChevronDown
          aria-hidden
          className={cn(
            "size-3 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none",
            open && "rotate-180",
          )}
        />
      </button>

      {open ? (
        <div
          ref={revealBody}
          // The panel is hand-positioned and clamps its y against the card's
          // measured height, so this scrolls internally rather than growing
          // the card off the bottom of the viewport.
          className="max-h-[min(18rem,40vh)] overflow-y-auto rounded-lg border bg-background/40 p-1.5 dark:bg-input/16"
        >
          {/* what's already on the event — including custom offsets, which
              have no preset row to un-toggle */}
          {reminders.length ? (
            <ul className="mb-1 flex flex-col">
              {reminders.map((r) => (
                <li
                  key={`${r.minutesBefore}:${r.method ?? "popup"}`}
                  className="flex items-center gap-2 rounded-md px-2 py-1 text-xs text-foreground"
                >
                  <span className="min-w-0 flex-1 truncate">
                    {describeReminder(r, { withMethod: true })}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove reminder ${describeReminder(r)}`}
                    className="-me-1 inline-flex size-5 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                    onClick={() => onChange(removeReminder(reminders, r))}
                  >
                    <X aria-hidden className="size-3" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          <div
            role="group"
            aria-label="Reminder presets"
            className="flex flex-col border-t pt-1"
          >
            {REMINDER_PRESETS.map((p) => {
              const on = reminders.some(
                (r) => r.minutesBefore === p.minutesBefore && !r.method,
              );
              return (
                <button
                  key={p.minutesBefore}
                  type="button"
                  aria-pressed={on}
                  disabled={!on && full}
                  onClick={() => toggle(p.minutesBefore)}
                  className={cn(
                    "flex items-center gap-2 rounded-md px-2 py-1 text-left text-xs transition-colors",
                    "text-foreground hover:bg-accent disabled:pointer-events-none disabled:opacity-48",
                    on && "bg-accent/60",
                  )}
                >
                  <Bell
                    aria-hidden
                    className={cn(
                      "size-3 shrink-0 text-muted-foreground",
                      !on && "opacity-0",
                    )}
                  />
                  <span className="min-w-0 flex-1 truncate">{p.label}</span>
                </button>
              );
            })}
          </div>

          {/* custom offset — the escape hatch from the ladder */}
          <div className="mt-1 flex items-center gap-1.5 border-t px-1 pt-2">
            <Input
              type="number"
              min={0}
              size="sm"
              aria-label="Custom reminder amount"
              aria-invalid={amount.trim() !== "" && !customValid ? true : undefined}
              placeholder="15"
              className="w-14"
              value={amount}
              disabled={full}
              onChange={(e) => setAmount(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || e.metaKey || e.ctrlKey) return;
                e.preventDefault();
                commitCustom();
              }}
            />
            <select
              aria-label="Custom reminder unit"
              className="h-7 rounded-md border bg-transparent px-1 text-[11px] text-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/24"
              value={unit}
              disabled={full}
              onChange={(e) => setUnit(e.target.value as ReminderUnit)}
            >
              {REMINDER_UNITS.map((u) => (
                <option key={u.unit} value={u.unit}>
                  {UNIT_LABEL[u.unit]}
                </option>
              ))}
            </select>
            <span className="text-[11px] text-muted-foreground">before</span>
            <button
              type="button"
              aria-label="Add custom reminder"
              disabled={!customValid || full}
              onClick={commitCustom}
              className="ms-auto inline-flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-48"
            >
              <Plus aria-hidden className="size-3.5" />
            </button>
          </div>

          {full ? (
            <p className="px-2 pt-1.5 text-[10px] text-muted-foreground">
              {MAX_REMINDERS} reminders is the limit — remove one to add another.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
