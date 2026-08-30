"use client";

import { useState, useSyncExternalStore } from "react";
import {
  Kloq,
  RRuleBuilder,
  describeRRule,
  formatEventWhen,
  formatInstant,
  nextOccurrence,
  parseInstant,
  useIsClient,
  useKloqStore,
} from "kloq";
import { cn } from "@/lib/utils";
import { SERIES } from "./data";

const MASTERS = SERIES.filter((e) => e.rrule).map((e) => e.id);

function SeriesPanel() {
  const store = useKloqStore();
  const events = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
  const isClient = useIsClient();
  const [selectedId, setSelectedId] = useState(MASTERS[0]);

  const masters = MASTERS.map((id) => events.find((e) => e.id === id)).filter((e) => e !== undefined);
  const selected = masters.find((e) => e.id === selectedId);
  const now = isClient ? new Date() : null;

  return (
    <div className="border-b">
      <div className="flex divide-x overflow-x-auto sm:grid sm:grid-cols-3">
        {masters.map((e) => {
          const next = now ? nextOccurrence(e, formatInstant(now)) : null;
          const active = e.id === selectedId;
          return (
            <button
              key={e.id}
              type="button"
              aria-pressed={active}
              onClick={() => setSelectedId(e.id)}
              className={cn(
                "w-60 shrink-0 border-l-2 px-4 py-2.5 text-left transition-colors hover:bg-muted/40 sm:w-auto sm:min-w-0",
                active ? "border-l-red-500" : "border-l-transparent",
              )}
            >
              <span className="block truncate text-sm font-medium text-foreground">{e.title}</span>
              <span className="block text-sm text-muted-foreground">
                {e.rrule ? describeRRule(e.rrule) : "Does not repeat"}
              </span>
              <span className="mt-1.5 block truncate font-mono text-[11px] text-muted-foreground">{e.rrule ?? "—"}</span>
              <span className="block truncate font-mono text-[11px] text-muted-foreground tabular-nums">
                next · {next && now ? formatEventWhen({ ...e, start: next.start, end: next.end }, now) : "—"}
              </span>
            </button>
          );
        })}
      </div>
      {selected ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t px-4 py-1.5">
          <span className="font-mono text-xs text-muted-foreground">
            <span className="text-red-500">edit</span> {selected.title}
          </span>
          <RRuleBuilder
            value={selected.rrule}
            date={new Date(parseInstant(selected.start))}
            onChange={(rule) => store.update(selected.id, { rrule: rule })}
            className="w-72 max-w-full"
          />
          <span className="font-mono text-xs text-muted-foreground">drag any instance to see this / following / all</span>
        </div>
      ) : null}
    </div>
  );
}

export default function RecurringEventsExample() {
  return (
    <div className="h-[38rem]">
      <Kloq defaultEvents={SERIES} persistence={false} designMode={false} storage={false}>
        <Kloq.Toolbar />
        <SeriesPanel />
      </Kloq>
    </div>
  );
}
