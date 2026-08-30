"use client";

import { useState, type DragEvent } from "react";
import {
  Kloq,
  eventsToICS,
  expandRecurrence,
  parseICS,
  rangeOfView,
  useKloq,
  useKloqStore,
  type CalEvent,
  type ICSImportResult,
} from "kloq";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { sampleFeed } from "./data";

// without this the store starts from kloq's sample week
const EMPTY: CalEvent[] = [];

function download(text: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/calendar;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  URL.revokeObjectURL(url);
}

interface Shown {
  label: string;
  text: string;
  result?: ICSImportResult;
  added?: number;
}

function IcsPanel() {
  const store = useKloqStore();
  const k = useKloq();
  const [shown, setShown] = useState<Shown | null>(null);
  const [open, setOpen] = useState(false);
  const [over, setOver] = useState(false);

  const importText = (label: string, text: string) => {
    const result = parseICS(text, { color: "amber" });
    // UIDs become ids, so re-importing the same feed is a no-op rather than a duplicate
    const fresh = result.events.filter((e) => !store.get(e.id));
    store.batch(fresh.map((event) => ({ type: "add" as const, event })));
    setShown({ label, text, result, added: fresh.length });
  };

  const importFile = async (file: File | undefined) => {
    if (file) importText(file.name, await file.text());
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    void importFile(e.dataTransfer.files[0]);
  };

  const exportWeek = () => {
    const range = rangeOfView(k.view);
    const visible = store.getSnapshot().filter((e) => expandRecurrence(e, range).occurrences.length > 0);
    const text = eventsToICS(visible, { prodId: "kloq-docs" });
    setShown({ label: `week.ics · ${visible.length} events`, text });
    setOpen(true);
    if (text) download(text, "week.ics");
  };

  const notes = shown?.result ? [...shown.result.skipped, ...shown.result.warnings] : [];

  return (
    <div
      className="border-b"
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
    >
      <div className={cn("flex flex-wrap items-center gap-2 px-4 py-2.5 transition-colors", over && "bg-red-500/5")}>
        <Button size="sm" variant="outline" onClick={() => importText("sample feed", sampleFeed())}>
          Import sample feed
        </Button>
        <label className={cn(buttonVariants({ size: "sm", variant: "outline" }))}>
          Open your own .ics
          <input
            type="file"
            accept=".ics,text/calendar"
            className="sr-only"
            onChange={(e) => void importFile(e.target.files?.[0])}
          />
        </label>
        <Button size="sm" variant="outline" onClick={exportWeek}>
          Export visible week
        </Button>
        <span className="font-mono text-xs text-muted-foreground">or drop a file on this bar</span>
        {shown ? (
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="ml-auto font-mono text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            {open ? "hide" : "show"} ICS · {shown.label}
          </button>
        ) : null}
      </div>
      {shown?.result ? (
        <div className="border-t px-4 py-2 font-mono text-xs text-muted-foreground" aria-live="polite">
          <span className="text-foreground">
            <span className="text-red-500">✓</span> {shown.added} added
          </span>
          {" · "}
          {shown.result.events.length - (shown.added ?? 0)} already there · {shown.result.skipped.length} skipped ·{" "}
          {shown.result.warnings.length} warnings
          {notes.map((n, i) => (
            <span key={i} className="block">
              <span className="text-foreground">{n.what}</span>
              {n.uid ? ` (${n.uid})` : ""} — {n.reason}
            </span>
          ))}
        </div>
      ) : null}
      {open && shown ? (
        <pre className="max-h-44 overflow-auto border-t bg-muted/40 px-4 py-3 font-mono text-[11px] leading-relaxed text-muted-foreground">
          {shown.text || "nothing in the visible range"}
        </pre>
      ) : null}
    </div>
  );
}

export default function IcsImportExportExample() {
  return (
    <div className="h-[38rem]">
      <Kloq defaultEvents={EMPTY} persistence={false} designMode={false} storage={false}>
        <Kloq.Toolbar />
        <IcsPanel />
      </Kloq>
    </div>
  );
}
