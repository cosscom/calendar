"use client";

/**
 * move-to-input — "where should this event go?" in plain language.
 *
 * Deliberately smaller than `QuickAddInput`: quick add has to show you an
 * event being *composed* (title, guests, location), whereas a move has exactly
 * one thing to preview — the new time. So this shows the resolved destination
 * and what it inherited, and nothing else.
 *
 * The inherited part is the bit worth showing. Typing "3pm" keeps the date and
 * typing "next tuesday" keeps the time of day, and neither is obvious until
 * you see the answer, so the preview says which half moved.
 */

import { ArrowRight, CalendarClock } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { parseMoveTarget, type MoveTarget } from "../lib/move-to";
import { formatEventWhen } from "../lib/event-search";
import type { CalEvent } from "../lib/calendar-types";
import { useKloqSettings } from "./settings-context";
import { cn } from "../lib/utils";
import { Kbd } from "../ui/kbd";
import { eventTitle } from "../lib/event-text";

export interface MoveToInputProps {
  value: string;
  onValueChange: (value: string) => void;
  /** the event being moved */
  event: CalEvent;
  now: Date;
  /** called with the resolved destination when the user commits */
  onCommit: (target: MoveTarget) => void;
  onBack: () => void;
  autoFocus?: boolean;
}

export function MoveToInput({
  value,
  onValueChange,
  event,
  now,
  onCommit,
  onBack,
  autoFocus = true,
}: MoveToInputProps) {
  const g = useKloqSettings();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  const target = useMemo(() => {
    const start = new Date(g.toDisplay?.(event.start) ?? Date.parse(event.start));
    const end = new Date(g.toDisplay?.(event.end) ?? Date.parse(event.end));
    return parseMoveTarget(value, { start, end }, now);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, event.start, event.end, now]);

  const inherited = target
    ? target.relative
      ? null
      : !target.changed.date
        ? "same day"
        : !target.changed.time
          ? "same time"
          : null
    : null;

  return (
    <div className="flex flex-col gap-2 p-3">
      <input
        ref={inputRef}
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && target) {
            e.preventDefault();
            onCommit(target);
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            onBack();
          }
        }}
        placeholder="next tuesday · 3pm · +2h · a day later"
        aria-label={`Move ${eventTitle(event)} to`}
        className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground/60"
      />

      <div
        className="flex items-center gap-2 text-xs"
        aria-live="polite"
        suppressHydrationWarning
      >
        <CalendarClock aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="truncate text-muted-foreground line-through">
          {formatEventWhen(event, now)}
        </span>
        <ArrowRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground/60" />
        <span
          className={cn(
            "truncate font-medium",
            target ? "text-foreground" : "text-muted-foreground/60",
          )}
        >
          {target
            ? `${g.formatRange(
                target.start.getHours() * 60 + target.start.getMinutes(),
                target.end.getHours() * 60 + target.end.getMinutes(),
              )} · ${target.start.toLocaleDateString(g.locale, {
                weekday: "short",
                day: "numeric",
                month: "short",
              })}`
            : "—"}
        </span>
        {inherited ? (
          <span className="shrink-0 rounded bg-muted px-1 py-0.5 text-[10px] text-muted-foreground">
            {inherited}
          </span>
        ) : null}
      </div>

      <div className="flex items-center gap-3 border-t pt-2 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1">
          <Kbd>↵</Kbd> move
        </span>
        <span className="flex items-center gap-1">
          <Kbd>esc</Kbd> back
        </span>
        <span className="ms-auto">duration is kept</span>
      </div>
    </div>
  );
}
