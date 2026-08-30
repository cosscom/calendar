"use client";

import { useMemo, useRef, useState } from "react";
import {
  Kloq,
  formatInstant,
  highlightSegments,
  newEventId,
  parseQuickAdd,
  quickAddPreview,
  toDateOnlyString,
  useKloq,
  useKloqStore,
  type CalEvent,
} from "kloq";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";
import { EVENTS, PHRASES } from "./data";

// the input and the mirror under it must share these metrics exactly
const TYPE = "px-4 py-2.5 font-sans text-sm leading-6 tracking-normal";

const dayAfter = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);

function Planner() {
  const store = useKloqStore();
  const k = useKloq();
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [added, setAdded] = useState<string | null>(null);

  const { result, preview } = useMemo(() => {
    const now = new Date();
    const result = parseQuickAdd(text, now, { defaultDurationMin: 60 });
    return { result, preview: quickAddPreview(result, now) };
  }, [text]);
  const segments = highlightSegments(text, result.tokens);

  const commit = () => {
    if (!result.start || !result.end) return;
    const base = {
      id: newEventId(),
      title: preview.title,
      color: "emerald" as const,
      ...(result.location ? { location: result.location } : {}),
      ...(result.attendees.length ? { attendees: result.attendees.map((email) => ({ email })) } : {}),
    };
    // the parser's all-day `end` is the inclusive last day; the store's is exclusive
    const event: CalEvent = result.allDay
      ? { ...base, allDay: true, start: toDateOnlyString(result.start), end: toDateOnlyString(dayAfter(result.end)) }
      : { ...base, start: formatInstant(result.start), end: formatInstant(result.end) };
    store.add(event);
    k.goToDate(result.start);
    setAdded(`${preview.title} · ${preview.when}`);
    setText("");
  };

  return (
    <div className="border-b">
      <div className="relative">
        <div
          aria-hidden
          className={cn("pointer-events-none absolute inset-0 overflow-hidden whitespace-pre text-transparent", TYPE)}
        >
          {segments.map((s, i) => (
            <span
              key={i}
              className={cn(s.kind && "rounded-[3px] bg-red-500/10 underline decoration-red-500 decoration-2 underline-offset-4")}
            >
              {s.text}
            </span>
          ))}
        </div>
        <input
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              commit();
            } else if (e.key === "Escape") setText("");
          }}
          placeholder="What are you planning? — “gym tomorrow morning for 45 mins”"
          aria-label="Plan an event in plain English"
          autoComplete="off"
          spellCheck={false}
          className={cn("relative w-full bg-transparent text-foreground caret-red-500 outline-none placeholder:text-muted-foreground", TYPE)}
        />
      </div>
      <div className="flex min-h-9 flex-wrap items-center gap-x-4 gap-y-1 border-t px-4 py-1.5 font-mono text-xs text-muted-foreground tabular-nums">
        {text.trim() ? (
          <>
            <span className="text-foreground">{preview.title}</span>
            <span>{preview.when}</span>
            {preview.chips.map((chip) => (
              <span key={chip}>· {chip}</span>
            ))}
            {result.tokens.map((t) => (
              <span key={t.start}>
                {t.kind} <span className="text-foreground">“{t.text}”</span>
              </span>
            ))}
            <span className="ml-auto inline-flex items-center gap-1.5">
              <Kbd>↵</Kbd> add
            </span>
          </>
        ) : (
          <>
            {PHRASES.map((phrase) => (
              <button
                key={phrase}
                type="button"
                onClick={() => {
                  setText(phrase);
                  inputRef.current?.focus();
                }}
                className="whitespace-nowrap rounded-md border px-2 py-0.5 transition-colors hover:text-foreground"
              >
                {phrase}
              </button>
            ))}
            {added ? (
              <span className="ml-auto truncate text-foreground" aria-live="polite">
                <span className="text-red-500">✓</span> {added}
              </span>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

export default function QuickAddPlannerExample() {
  return (
    <div className="h-[34rem]">
      <Kloq defaultEvents={EVENTS} persistence={false} designMode={false} storage={false}>
        <Kloq.Toolbar />
        <Planner />
      </Kloq>
    </div>
  );
}
