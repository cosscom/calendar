"use client";

/**
 * quick-add-input — type a sentence, get an event. Parsed phrases are underlined in place
 * via a mirrored, aria-hidden div under a transparent-text `<input>`.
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

const KIND_STYLE: Record<QuickAddTokenKind, string> = {
  date: "decoration-blue-500 dark:decoration-blue-400 bg-blue-500/10 dark:bg-blue-400/15",
  time: "decoration-violet-500 dark:decoration-violet-400 bg-violet-500/10 dark:bg-violet-400/15",
  duration:
    "decoration-emerald-500 dark:decoration-emerald-400 bg-emerald-500/10 dark:bg-emerald-400/15",
  location:
    "decoration-amber-500 dark:decoration-amber-400 bg-amber-500/12 dark:bg-amber-400/15",
  attendee: "decoration-rose-500 dark:decoration-rose-400 bg-rose-500/10 dark:bg-rose-400/15",
};

// written out, not derived: Tailwind only ships classes it can see in source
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

// the mirror and the input must share these metrics exactly
const TYPE = "px-3 py-2 text-base leading-6 font-sans tracking-normal";

interface QuickAddInputProps {
  value: string;
  onValueChange: (value: string) => void;
  /** Parse of `value` against the caller's clock. */
  result: QuickAddResult;
  /** Clock used for the preview line; the same `now` the parse used. */
  now: Date;
  /** Enter with a non-empty value. */
  onCommit: () => void;
  /** Escape on an already-empty value. */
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

  const segments: QuickAddSegment[] = useMemo(
    () =>
      result.confidence === "none"
        ? [{ text: value, kind: null }]
        : highlightSegments(value, result.tokens),
    [value, result],
  );

  const preview = useMemo(() => quickAddPreview(result, now), [result, now]);
  const ready = value.trim().length > 0;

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
      // stopPropagation: otherwise the surrounding dialog's Escape closes the whole menu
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
            aria-describedby="kloq-quick-add-preview"
            autoComplete="off"
            spellCheck={false}
            className={cn(
              "relative w-full bg-transparent text-foreground caret-foreground outline-none placeholder:text-muted-foreground",
              TYPE,
            )}
          />
        </div>
      </div>

      <div
        id="kloq-quick-add-preview"
        aria-live="polite"
        // a fixed height, not a minimum: the preview rewrites itself on every
        // keystroke, and a growing box shifts everything below it
        className="flex h-17 flex-col gap-1 overflow-hidden border-t px-5 py-3"
      >
        {ready ? (
          <>
            <div className="flex items-baseline gap-2">
              {/* flex-1: the title's box stays put as the text rewrites, so the
                  confidence note beside it never moves */}
              <span className="min-w-0 flex-1 truncate font-medium text-sm text-foreground">
                {preview.title}
              </span>
              {preview.confidence !== "full" ? (
                <span className="shrink-0 text-[11px] text-muted-foreground">
                  {preview.confidence === "none" ? "no date found" : "partial match"}
                </span>
              ) : null}
            </div>
            {/* one line that scrolls, never a second line that grows the box */}
            <div className="flex items-center gap-x-2 overflow-x-auto text-xs text-muted-foreground [scrollbar-width:none]">
              <span className="inline-flex shrink-0 items-center gap-1.5">
                <CalendarClock className="size-3.5" />
                {preview.when ?? "—"}
              </span>
              {preview.chips.map((chip) => (
                <span
                  key={chip}
                  className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground"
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
