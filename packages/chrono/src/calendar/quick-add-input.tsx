"use client";

/**
 * quick-add-input — type a sentence, get an event.
 *
 * The detail that makes this feel like magic rather than a guess is that it
 * shows its work *while you type*: every phrase the parser consumed is
 * underlined in place, coloured by what it was understood as. That's only
 * honest because the underline is drawn from the parser's own source offsets
 * (`QuickAddToken.start/end`), so what's highlighted and what was consumed
 * cannot drift — there is no second pass searching the string for "1pm".
 *
 * Mechanically it's the classic two-layer trick: a real `<input>` with
 * transparent text sitting exactly on top of a mirrored, aria-hidden div that
 * draws the same characters with the underlines. Both layers share one font
 * declaration and one padding value, and the mirror's horizontal scroll is
 * slaved to the input's, so a long line stays aligned to the caret.
 */

import { CalendarClock, CornerDownLeft } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import type React from "react";
import { cn } from "../lib/utils";
import {
  highlightSegments,
  quickAddPreview,
  type QuickAddSegment,
} from "../lib/quick-add-view";
import type { QuickAddResult, QuickAddTokenKind } from "../lib/quick-add";
import { Kbd } from "../ui/kbd";

/**
 * One colour per kind, drawn from the same tailwind scale the event palette
 * uses (`EVENT_COLORS`) so the whole product speaks one colour language:
 * date/time are the calendar's own blue and violet, duration green, location
 * amber, people rose. Text stays `currentColor` — only the *decoration* is
 * tinted, so contrast is the input's, not the highlight's.
 */
const KIND_STYLE: Record<QuickAddTokenKind, string> = {
  date: "decoration-blue-500 dark:decoration-blue-400 bg-blue-500/10 dark:bg-blue-400/15",
  time: "decoration-violet-500 dark:decoration-violet-400 bg-violet-500/10 dark:bg-violet-400/15",
  duration:
    "decoration-emerald-500 dark:decoration-emerald-400 bg-emerald-500/10 dark:bg-emerald-400/15",
  location:
    "decoration-amber-500 dark:decoration-amber-400 bg-amber-500/12 dark:bg-amber-400/15",
  attendee: "decoration-rose-500 dark:decoration-rose-400 bg-rose-500/10 dark:bg-rose-400/15",
};

/**
 * Legend swatches. Written out rather than derived from `KIND_STYLE`,
 * because Tailwind only ships classes it can see in the source — a class
 * assembled at runtime is a class that doesn't exist.
 */
const KIND_SWATCH: Record<QuickAddTokenKind, string> = {
  date: "bg-blue-500 dark:bg-blue-400",
  time: "bg-violet-500 dark:bg-violet-400",
  duration: "bg-emerald-500 dark:bg-emerald-400",
  location: "bg-amber-500 dark:bg-amber-400",
  attendee: "bg-rose-500 dark:bg-rose-400",
};

const KIND_LABEL: Record<QuickAddTokenKind, string> = {
  date: "date",
  time: "time",
  duration: "duration",
  location: "location",
  attendee: "person",
};

/** Shared type metrics — the mirror and the input must agree exactly. */
const TYPE = "px-3 py-2 text-base leading-6 font-sans tracking-normal";

export interface QuickAddInputProps {
  value: string;
  onValueChange: (value: string) => void;
  /** Parse of `value` against the caller's clock. */
  result: QuickAddResult;
  /** Clock used for the preview line; the same `now` the parse used. */
  now: Date;
  /** Enter with a non-empty value. */
  onCommit: () => void;
  /** Escape on an already-empty value — "back", not "close". */
  onBack?: () => void;
  autoFocus?: boolean;
}

export function QuickAddInput({
  value,
  onValueChange,
  result,
  now,
  onCommit,
  onBack,
  autoFocus = true,
}: QuickAddInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const mirrorRef = useRef<HTMLDivElement>(null);

  // `confidence === "none"` means nothing was recognised: the whole string is
  // a title, so it gets no highlights at all rather than a lonely stray one.
  const segments: QuickAddSegment[] = useMemo(
    () =>
      result.confidence === "none"
        ? [{ text: value, kind: null }]
        : highlightSegments(value, result.tokens),
    [value, result],
  );

  const preview = useMemo(() => quickAddPreview(result, now), [result, now]);
  const ready = value.trim().length > 0;

  // Slave the mirror's scroll to the input's, so the underline stays under
  // its word once the line outgrows the field.
  useEffect(() => {
    const input = inputRef.current;
    const mirror = mirrorRef.current;
    if (!input || !mirror) return;
    mirror.scrollLeft = input.scrollLeft;
  }, [value]);

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (ready) onCommit();
      return;
    }
    if (e.key === "Escape" && onBack) {
      // A first Escape clears what you typed, a second one steps back out.
      // Stopping propagation is deliberate: without it the surrounding
      // dialog's own Escape would close the whole menu on the first press.
      e.preventDefault();
      e.stopPropagation();
      if (value) onValueChange("");
      else onBack();
    }
  };

  return (
    <div className="flex flex-col">
      <div className="relative px-2.5 py-1.5">
        <div className="relative">
          {/* mirror — same glyphs, same metrics, underlines only */}
          <div
            aria-hidden
            ref={mirrorRef}
            className={cn(
              "pointer-events-none absolute inset-0 select-none overflow-hidden whitespace-pre text-transparent",
              TYPE,
            )}
          >
            {segments.map((s, i) =>
              s.kind ? (
                <span
                  key={i}
                  className={cn(
                    "rounded-[3px] underline decoration-2 underline-offset-4 motion-safe:transition-colors",
                    KIND_STYLE[s.kind],
                  )}
                >
                  {s.text}
                </span>
              ) : (
                <span key={i}>{s.text}</span>
              ),
            )}
          </div>
          <input
            ref={inputRef}
            value={value}
            onChange={(e) => onValueChange(e.target.value)}
            onScroll={() => {
              const mirror = mirrorRef.current;
              if (mirror && inputRef.current)
                mirror.scrollLeft = inputRef.current.scrollLeft;
            }}
            onKeyDown={onKeyDown}
            placeholder="lunch with sam@acme.com tomorrow 1pm at Padella"
            aria-label="Quick add an event"
            aria-describedby="chrono-quick-add-preview"
            autoComplete="off"
            spellCheck={false}
            className={cn(
              "relative w-full bg-transparent text-foreground caret-foreground outline-none placeholder:text-muted-foreground",
              TYPE,
            )}
          />
        </div>
      </div>

      {/* preview — what pressing ↵ will actually create */}
      <div
        id="chrono-quick-add-preview"
        aria-live="polite"
        className="flex min-h-14 flex-col gap-1 border-t px-5 py-3"
      >
        {ready ? (
          <>
            <div className="flex items-baseline gap-2">
              <span className="truncate font-medium text-sm text-foreground">
                {preview.title}
              </span>
              {preview.confidence !== "full" ? (
                <span className="shrink-0 text-[11px] text-muted-foreground">
                  {preview.confidence === "none" ? "no date found" : "partial match"}
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <CalendarClock className="size-3.5" />
                {preview.when ?? "—"}
              </span>
              {preview.chips.map((chip) => (
                <span
                  key={chip}
                  className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground"
                >
                  {chip}
                </span>
              ))}
            </div>
          </>
        ) : (
          <p className="text-xs text-muted-foreground">
            Type a sentence — a date, a time, “for 45 minutes”, “at Padella”,
            or an email address all get picked up.
          </p>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 rounded-b-[calc(var(--radius-2xl)-1px)] border-t px-5 py-3 text-muted-foreground text-xs">
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {(Object.keys(KIND_LABEL) as QuickAddTokenKind[]).map((kind) => (
            <span key={kind} className="inline-flex items-center gap-1.5">
              <span
                className={cn("h-0.5 w-3 rounded-full", KIND_SWATCH[kind])}
              />
              {KIND_LABEL[kind]}
            </span>
          ))}
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          <Kbd>
            <CornerDownLeft className="size-3" />
          </Kbd>
          create
        </span>
      </div>
    </div>
  );
}
