"use client";

/**
 * The sidebar calendar list — accounts grouped, each calendar a colour dot, a
 * name and a visibility toggle, with a Default badge and a lock on read-only
 * feeds. The surface Notion Calendar's sidebar has, drawn off
 * `lib/calendar-sources.ts`.
 *
 * **Standalone by construction.** The sidebar it eventually belongs in
 * doesn't exist yet (roadmap item 2 splits the app chrome out of the
 * component), so this renders anywhere: drop it in a `<aside>`, a popover, or
 * a settings dialog and it works. It reads the registry by default and takes
 * `accounts`/`sources` props when a host would rather own the data — the same
 * controlled/uncontrolled split the store uses.
 *
 * Nothing renders when nothing is registered, matching the network-sim rule:
 * a component with no calendar sources should look exactly like it does today.
 */

import * as React from "react";
import { Check, Lock } from "lucide-react";
import { cn } from "../lib/utils";
import { EVENT_COLORS } from "./event-block";
import {
  groupByAccount,
  isVisible,
  setCalendarVisible,
  setDefaultCalendar,
  useCalendarSources,
  type CalendarAccount,
  type CalendarSource,
} from "../lib/calendar-sources";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

export interface CalendarListProps {
  /** Accounts to render. Omit to read the registry. */
  accounts?: CalendarAccount[];
  /** Calendars to render. Omit to read the registry. */
  sources?: CalendarSource[];
  /**
   * A calendar's visibility was toggled. Omit and the list writes straight
   * back to the registry, which is what makes it work with no wiring at all.
   */
  onToggleVisible?: (id: string, visible: boolean) => void;
  /** A calendar was made the default. Omit → the registry. */
  onSetDefault?: (id: string) => void;
  /**
   * Show the "make default" affordance on writable calendars. Off for a
   * read-only host that has its own settings surface for it.
   */
  allowSetDefault?: boolean;
  /** Section heading; pass `null` for none. Default "Calendars". */
  heading?: React.ReactNode;
  /** Rendered when nothing is registered. Default: render nothing at all. */
  empty?: React.ReactNode;
  className?: string;
}

export function CalendarList({
  accounts,
  sources,
  onToggleVisible,
  onSetDefault,
  allowSetDefault = true,
  heading = "Calendars",
  empty = null,
  className,
}: CalendarListProps): React.ReactElement | null {
  // Always subscribe: a conditional hook isn't allowed, and an unused
  // subscription to an empty registry costs one closure.
  const registry = useCalendarSources();
  const resolvedAccounts = accounts ?? registry.accounts;
  const resolvedSources = sources ?? registry.sources;

  const groups = React.useMemo(
    () => groupByAccount(resolvedAccounts, resolvedSources),
    [resolvedAccounts, resolvedSources],
  );

  const toggle = React.useCallback(
    (cal: CalendarSource) => {
      const next = !isVisible(cal);
      if (onToggleVisible) onToggleVisible(cal.id, next);
      else setCalendarVisible(cal.id, next);
    },
    [onToggleVisible],
  );

  const makeDefault = React.useCallback(
    (cal: CalendarSource) => {
      if (onSetDefault) onSetDefault(cal.id);
      else setDefaultCalendar(cal.id);
    },
    [onSetDefault],
  );

  if (groups.length === 0) return empty === null ? null : <>{empty}</>;

  return (
    <div
      data-craft="calendar-list"
      data-craft-label="Accounts → calendars"
      className={cn("flex flex-col gap-3 text-sm", className)}
    >
      {heading !== null && (
        <h2 className="font-heading px-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {heading}
        </h2>
      )}

      {groups.map((group) => (
        <section key={group.account.id} aria-label={group.account.label}>
          <header className="flex items-baseline justify-between gap-2 px-1 pb-1">
            <span className="truncate text-xs font-medium text-foreground">
              {group.account.label}
            </span>
            <span className="shrink-0 text-[10px] text-muted-foreground uppercase">
              {group.account.provider}
            </span>
          </header>

          {group.calendars.length === 0 ? (
            <p className="px-1 py-1 text-xs text-muted-foreground">
              No calendars
            </p>
          ) : (
            <ul className="flex flex-col">
              {group.calendars.map((cal) => (
                <CalendarRow
                  key={cal.id}
                  calendar={cal}
                  onToggle={toggle}
                  onMakeDefault={allowSetDefault ? makeDefault : undefined}
                />
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}

function CalendarRow({
  calendar,
  onToggle,
  onMakeDefault,
}: {
  calendar: CalendarSource;
  onToggle: (cal: CalendarSource) => void;
  onMakeDefault?: (cal: CalendarSource) => void;
}): React.ReactElement {
  const visible = isVisible(calendar);
  const swatch = EVENT_COLORS[calendar.color];

  return (
    <li className="group/cal flex items-center gap-1">
      {/*
        The whole row is the toggle. `role="checkbox"` rather than a Switch:
        a list of eight switches reads as a settings form, and the affordance
        people expect here — the one every calendar app ships — is a colour
        dot that empties out when the calendar is off.
      */}
      <button
        type="button"
        role="checkbox"
        aria-checked={visible}
        onClick={() => onToggle(calendar)}
        className={cn(
          "flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-1 py-1 text-left outline-none transition-colors",
          "hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring",
        )}
      >
        <span
          aria-hidden
          className={cn(
            "flex size-3.5 shrink-0 items-center justify-center rounded-[4px] border transition-colors",
            visible ? "border-transparent" : "bg-transparent",
          )}
          style={{
            // the palette key resolved through the same table event blocks
            // use, so a calendar's colour is exactly its events' colour
            backgroundColor: visible ? swatch.solid : undefined,
            borderColor: visible ? undefined : swatch.solid,
          }}
        >
          {visible && (
            <Check className="size-2.5 text-white" strokeWidth={3.5} />
          )}
        </span>

        <span
          className={cn(
            "truncate transition-colors",
            visible ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {calendar.name}
        </span>

        {calendar.readOnly && (
          <Tooltip>
            <TooltipTrigger
              render={
                <span className="shrink-0 text-muted-foreground">
                  <Lock className="size-3" aria-label="Read-only" />
                </span>
              }
            />
            <TooltipPopup>Read-only — events can't be edited here</TooltipPopup>
          </Tooltip>
        )}
      </button>

      {calendar.isDefault ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <span className="shrink-0 rounded-full border px-1.5 py-px text-[10px] text-muted-foreground">
                Default
              </span>
            }
          />
          <TooltipPopup>New events land here</TooltipPopup>
        </Tooltip>
      ) : (
        onMakeDefault &&
        !calendar.readOnly && (
          <button
            type="button"
            onClick={() => onMakeDefault(calendar)}
            // present for keyboard and screen readers at all times; only
            // *visible* on hover/focus, so the list stays quiet at rest
            className="shrink-0 cursor-pointer rounded-full px-1.5 py-px text-[10px] text-muted-foreground opacity-0 transition-opacity outline-none hover:bg-accent hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring group-hover/cal:opacity-100"
          >
            Set default
          </button>
        )
      )}
    </li>
  );
}
