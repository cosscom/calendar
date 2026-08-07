"use client";

/**
 * The demo's left sidebar — the multi-calendar surface, end to end, with no
 * OAuth anywhere in it.
 *
 * Three things live here and all three are consumer-land:
 *  - `<CalendarList>` reading the mock accounts out of the registry
 *  - "Add calendar account", which deliberately does nothing but explain the
 *    rule it's demonstrating
 *  - an ICS import that runs the parser against a real file you pick and
 *    reports exactly what it kept and what it refused to guess at
 *
 * The import panel *previews* rather than inserts: `<Kloq>` runs uncontrolled
 * here (so the app bar's Reset and localStorage persistence keep working), and
 * an uncontrolled store has no injection seam. Wiring the parsed events into a
 * controlled `events` prop is a two-line change for a host that owns its data.
 */

import * as React from "react";
import { parseInstant, type CalEvent } from "kloq";
import { toastManager } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import {
  CalendarList,
  defaultCalendar,
  parseICS,
  useCalendarSources,
  type ICSImportResult,
} from "./kloq-sources";

export function CalendarSidebar(): React.ReactElement {
  return (
    <aside className="flex w-64 shrink-0 flex-col gap-4 overflow-y-auto border-r p-3">
      <CalendarList />
      <AddAccountButton />
      <ICSImportPanel />
    </aside>
  );
}

function AddAccountButton(): React.ReactElement {
  return (
    <Button
      variant="outline"
      size="sm"
      className="w-full"
      onClick={() =>
        toastManager.add({
          title: "Mock accounts only",
          description:
            "kloq never owns Google/Outlook/CalDAV auth — a host registers what it connected through registerCalendarSources().",
        })
      }
    >
      Add calendar account
    </Button>
  );
}

const whenOf = (e: CalEvent) =>
  e.allDay
    ? `${e.start} → ${e.end}`
    : new Date(parseInstant(e.start)).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });

function ICSImportPanel(): React.ReactElement {
  const { sources } = useCalendarSources();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [result, setResult] = React.useState<ICSImportResult | null>(null);

  const onFile = async (file: File) => {
    const target = defaultCalendar(sources);
    const parsed = parseICS(await file.text(), {
      calendarId: target?.id,
      color: target?.color ?? "blue",
      idPrefix: "ics:",
    });
    setResult(parsed);
    toastManager.add({
      title: `${parsed.events.length} event${parsed.events.length === 1 ? "" : "s"} parsed`,
      description:
        parsed.skipped.length || parsed.warnings.length
          ? `${parsed.skipped.length} skipped, ${parsed.warnings.length} approximated — see the sidebar.`
          : "Nothing skipped.",
    });
  };

  return (
    <section className="flex flex-col gap-2 border-t pt-3">
      <h2 className="font-heading px-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
        Import
      </h2>

      <input
        ref={inputRef}
        type="file"
        accept=".ics,text/calendar"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void onFile(file);
          // reset so re-picking the same file fires change again
          e.target.value = "";
        }}
      />
      <Button
        variant="outline"
        size="sm"
        className="w-full"
        onClick={() => inputRef.current?.click()}
      >
        Import .ics…
      </Button>

      {result && (
        <div className="flex flex-col gap-2 text-xs">
          <ul className="flex flex-col gap-1">
            {result.events.slice(0, 8).map((e) => (
              <li key={e.id} className="truncate">
                <span className="text-foreground">{e.title}</span>{" "}
                <span className="text-muted-foreground">{whenOf(e)}</span>
              </li>
            ))}
            {result.events.length > 8 && (
              <li className="text-muted-foreground">
                +{result.events.length - 8} more
              </li>
            )}
          </ul>

          {[
            ["Skipped", result.skipped],
            ["Approximated", result.warnings],
          ].map(([label, list]) =>
            (list as ICSImportResult["skipped"]).length === 0 ? null : (
              <details key={label as string}>
                <summary className="cursor-pointer text-muted-foreground">
                  {label as string} ({(list as ICSImportResult["skipped"]).length})
                </summary>
                <ul className="mt-1 flex flex-col gap-1 text-muted-foreground">
                  {(list as ICSImportResult["skipped"]).map((s, i) => (
                    <li key={i}>
                      <code>{s.what}</code> — {s.reason}
                    </li>
                  ))}
                </ul>
              </details>
            ),
          )}
        </div>
      )}
    </section>
  );
}
