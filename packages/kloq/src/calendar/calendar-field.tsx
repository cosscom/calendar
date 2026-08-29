"use client";

/**
 * calendar-field — which calendar an event lives on. Picking commits through
 * `onChange` immediately; renders nothing when no sources are registered.
 */

import { Check, ChevronDown, Lock } from "lucide-react";
import { useRef, useState, type RefObject } from "react";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { useRovingRadioGroup } from "./use-roving-radiogroup";
import { cn } from "../lib/utils";
import { EVENT_COLORS } from "../lib/event-palette";
import {
  findCalendar,
  groupByAccount,
  useCalendarSources,
  type CalendarAccount,
  type CalendarAccountGroup,
  type CalendarSource,
} from "../lib/calendar-sources";
import { useEscapeCapture } from "../lib/use-escape-capture";

const GHOST_ROW = cn(
  "flex w-full items-center gap-2 rounded-lg border border-transparent bg-transparent",
  "px-2 py-1 text-left text-xs transition-[background-color,border-color] duration-150",
  "hover:border-input hover:bg-background dark:hover:bg-input/32",
  "focus-visible:border-input focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/24",
);

// Read-only calendars are dropped unless the event is already on one (it must stay checked).
export function calendarChoices(
  accounts: readonly CalendarAccount[],
  sources: readonly CalendarSource[],
  current?: string,
): CalendarAccountGroup[] {
  const offerable = sources.filter((s) => !s.readOnly || s.id === current);
  return groupByAccount(accounts, offerable).filter(
    (g) => g.calendars.length > 0,
  );
}

export function calendarSummary(calendar: CalendarSource | undefined): string {
  return calendar?.name ?? "No calendar";
}

export interface CalendarFieldProps {
  /** The event's `calendarId`. Unset, or unregistered, reads as unassigned. */
  value?: string;
  /** Commit. Always a registered, writable calendar — the whole source, since callers need the name. */
  onChange: (calendar: CalendarSource) => void;
  /** Renders the current calendar as static text with no controls. */
  readOnly?: boolean;
  /** Lets the panel focus the trigger after revealing the row. */
  triggerRef?: RefObject<HTMLButtonElement | null>;
  /** Accounts to offer. Omit to read the registry. */
  accounts?: readonly CalendarAccount[];
  /** Calendars to offer. Omit to read the registry. */
  sources?: readonly CalendarSource[];
  className?: string;
}

export function CalendarField({
  value,
  onChange,
  readOnly = false,
  triggerRef,
  accounts,
  sources,
  className,
}: CalendarFieldProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const registry = useCalendarSources();
  const resolvedAccounts = accounts ?? registry.accounts;
  const resolvedSources = sources ?? registry.sources;

  const current = findCalendar(resolvedSources, value);
  const groups = calendarChoices(resolvedAccounts, resolvedSources, value);

  /* Roving tabindex across the whole list (disabled read-only rows are
     skipped). Manual activation: picking closes the popover, so arrows only
     move focus and Enter/Space commits via the button's own click. */
  const optionProps = useRovingRadioGroup({
    values: groups.flatMap((g) =>
      g.calendars.filter((c) => !c.readOnly).map((c) => c.id),
    ),
    checked: value ?? null,
    orientation: "vertical",
    select: "manual",
  });

  // Escape must be caught in the capture phase to beat the panel's `window` listener.
  useEscapeCapture(open, () => {
    setOpen(false);
    triggerRef?.current?.focus();
  });

  if (groups.length === 0) return null;

  const summary = calendarSummary(current);

  if (readOnly) {
    if (!current) return null;
    return (
      <div className={cn("flex items-center gap-2 px-2 py-1 text-xs", className)}>
        <CalendarDot color={current.color} />
        <span className="min-w-0 flex-1 truncate text-foreground">{summary}</span>
      </div>
    );
  }

  const pick = (calendar: CalendarSource) => {
    setOpen(false);
    triggerRef?.current?.focus();
    // Re-picking the current calendar is a close, not a commit: no-op writes still push undo.
    if (calendar.id !== value) onChange(calendar);
  };

  return (
    <div ref={rootRef} className={cn("flex flex-col gap-1", className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          ref={triggerRef}
          aria-label={`Calendar — ${summary}`}
          className={cn(GHOST_ROW, "group w-full")}
        >
          {current ? (
            <CalendarDot color={current.color} />
          ) : (
            <span
              aria-hidden
              className="size-2.5 shrink-0 rounded-full border border-muted-foreground/50"
            />
          )}
          <span
            className={cn(
              "min-w-0 flex-1 truncate",
              current ? "text-foreground" : "text-muted-foreground",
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
        </PopoverTrigger>

        {/* A portaled popover rather than an inline reveal — growing the
            panel taller pushed everything below out from under the pointer.
            The reminder field and rrule builder share the pattern. */}
        <PopoverPopup
          side="bottom"
          align="start"
          className="w-60"
        >
          <div
            role="radiogroup"
            aria-label="Calendar"
            className="-m-2 flex max-h-[min(18rem,40vh)] flex-col overflow-y-auto"
          >
            {groups.map((group) => (
            <div key={group.account.id} className="flex flex-col">
              {/* The account heading is presentational: a `group` inside a
                  `radiogroup` isn't a shape screen readers are asked to
                  handle, so the account name rides along on each option's
                  label instead and this is decoration. */}
              <span
                aria-hidden
                className="truncate px-2 pt-1 pb-0.5 text-[10px] font-medium tracking-wide text-muted-foreground uppercase"
              >
                {group.account.label}
              </span>
              {group.calendars.map((cal) => {
                const on = cal.id === value;
                return (
                  <button
                    key={cal.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={`${cal.name} — ${group.account.label}`}
                    disabled={cal.readOnly}
                    {...(cal.readOnly ? null : optionProps(cal.id))}
                    onClick={() => pick(cal)}
                    className={cn(
                      "flex items-center gap-2 rounded-md px-2 py-1 text-left text-xs transition-colors",
                      "text-foreground hover:bg-accent disabled:pointer-events-none disabled:opacity-48",
                      on && "bg-accent/60",
                    )}
                  >
                    <CalendarDot color={cal.color} />
                    <span className="min-w-0 flex-1 truncate">{cal.name}</span>
                    {cal.readOnly ? (
                      <Lock aria-hidden className="size-3 shrink-0 text-muted-foreground" />
                    ) : null}
                    <Check
                      aria-hidden
                      className={cn(
                        "size-3 shrink-0 text-muted-foreground",
                        !on && "opacity-0",
                      )}
                    />
                  </button>
                );
              })}
            </div>
          ))}
          </div>
        </PopoverPopup>
      </Popover>
    </div>
  );
}

function CalendarDot({ color }: { color: CalendarSource["color"] }) {
  return (
    <span
      aria-hidden
      className="size-2.5 shrink-0 rounded-full"
      style={{ backgroundColor: EVENT_COLORS[color].solid }}
    />
  );
}
