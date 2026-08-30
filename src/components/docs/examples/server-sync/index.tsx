"use client";

import { useState, useSyncExternalStore } from "react";
import { buildSeedEvents, Kloq, type KloqChange } from "kloq";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { FakeServer } from "./data";

const idsOf = (change: KloqChange): string[] => {
  switch (change.type) {
    case "add":
      return [change.event.id];
    case "update":
      return [change.id];
    case "batch":
      return change.changes.flatMap(idsOf);
    default:
      return [];
  }
};

/** Every block renders `data-cal-event="<id>"`; kloq.css pulses the ones carrying `data-syncing`. */
function markSyncing(ids: string[], on: boolean) {
  for (const id of ids)
    for (const el of document.querySelectorAll(`[data-cal-event="${CSS.escape(id)}"]`))
      if (on) el.setAttribute("data-syncing", "");
      else el.removeAttribute("data-syncing");
}

export default function ServerSyncExample() {
  const [server] = useState(() => new FakeServer());
  const [seeds] = useState(() => buildSeedEvents());
  const { latency, reject, inFlight, log } = useSyncExternalStore(
    server.subscribe,
    server.getState,
    server.getState,
  );

  const onCommit = (change: KloqChange) => {
    const ids = idsOf(change);
    markSyncing(ids, true);
    return server.commit(change).finally(() => markSyncing(ids, false));
  };

  return (
    <div className="flex flex-col">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b px-4 py-3 font-mono text-xs text-muted-foreground">
        <span className="flex items-center gap-3">
          latency
          <Slider
            aria-label="Latency"
            className="w-40"
            min={0}
            max={2000}
            step={100}
            value={latency}
            onValueChange={(v) => server.setLatency(v as number)}
          />
          <span className="min-w-16 whitespace-nowrap tabular-nums text-foreground">{latency} ms</span>
        </span>
        <Label className="gap-3 font-mono text-xs font-normal text-muted-foreground">
          reject writes
          <Switch checked={reject} onCheckedChange={(on) => server.setReject(on)} />
        </Label>
        <span className="ml-auto inline-flex items-center gap-2 tabular-nums">
          <span
            className={cn(
              "size-1.5 rounded-full",
              inFlight > 0 ? "bg-red-500 motion-safe:animate-pulse" : "bg-border",
            )}
          />
          {inFlight > 0 ? `syncing ${inFlight}…` : "idle"}
        </span>
      </div>

      <div className="h-[26rem]">
        <Kloq
          defaultEvents={seeds}
          onCommit={onCommit}
          persistence={false}
          storage={false}
          designMode={false}
          responsive={false}
        >
          <Kloq.Toolbar />
        </Kloq>
      </div>

      <ol className="min-h-24 space-y-1 border-t px-4 py-2 font-mono text-xs text-muted-foreground tabular-nums">
        {log.length === 0 && <li>no commits yet — drag an event, then flip the switch and drag again</li>}
        {log.map((entry) => (
          <li key={entry.id} className="flex gap-3">
            <span>#{entry.id}</span>
            <span className="text-foreground">{entry.label}</span>
            <span className={cn(!entry.ok && "text-red-500")}>{entry.ok ? "ok" : "rejected → reverted"}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
