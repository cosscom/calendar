"use client";

import { useMemo, useState } from "react";
import {
  parseQuickAdd,
  quickAddPreview,
  QuickAddInput,
  type QuickAddPreview,
} from "kloq";
import { Dot, Live, LiveFrame, StatusBar, StatusText } from "./ui/live-frame";

const PHRASES = [
  "standup tomorrow 9:30am",
  "review 1-2pm with sam@acme.com",
  "dinner @ Padella friday 7pm",
  "offsite all day next friday",
];

export function QuickAddInputDemo() {
  const [now] = useState(() => new Date());
  const [value, setValue] = useState("");
  const [created, setCreated] = useState<QuickAddPreview[]>([]);

  const result = useMemo(() => parseQuickAdd(value, now), [value, now]);

  return (
    <LiveFrame>
      <StatusBar>
        <StatusText>
          <Live />
          <Dot />
          <span>QuickAddInput</span>
          <Dot />
          <span>nothing is saved</span>
        </StatusText>
        <StatusText className="max-sm:hidden">↵ creates below</StatusText>
      </StatusBar>
      <div className="flex flex-wrap items-center gap-1.5 border-b px-3.5 py-2 font-mono text-[11px] text-muted-foreground">
        <span className="me-1">try</span>
        {PHRASES.map((phrase) => (
          <button
            key={phrase}
            type="button"
            onClick={() => setValue(phrase)}
            className="rounded-full border px-2 py-0.5 transition-colors hover:bg-muted hover:text-foreground"
          >
            {phrase}
          </button>
        ))}
      </div>
      <div className="bg-background">
        <QuickAddInput
          value={value}
          onValueChange={setValue}
          result={result}
          now={now}
          autoFocus={false}
          onCommit={() => {
            if (!result.start || !result.end) return;
            setCreated((c) => [quickAddPreview(result, now), ...c].slice(0, 3));
            setValue("");
          }}
        />
      </div>
      {created.length > 0 ? (
        <ol className="border-t bg-card px-5 py-2.5 text-xs text-muted-foreground">
          {created.map((p, i) => (
            <li key={i} className="flex min-w-0 items-baseline gap-2 py-1">
              <span className="shrink-0 font-medium text-foreground">{p.title}</span>
              {p.when ? <span className="truncate">{p.when}</span> : null}
              {p.chips.map((chip) => (
                <span
                  key={chip}
                  className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px]"
                >
                  {chip}
                </span>
              ))}
            </li>
          ))}
        </ol>
      ) : null}
    </LiveFrame>
  );
}
