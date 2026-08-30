"use client";

import { useEffect, useState } from "react";
import {
  EVENT_COLORS,
  Kloq,
  downloadICS,
  formatRange,
  initialsFor,
  parseInstant,
  stepAnchor,
  useIsClient,
  type EventPanelProps,
  type KloqView,
} from "kloq";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CONFERENCE, conferenceDays, programme } from "./data";

const CLOCK = { locale: "en-GB", hour12: false };
const VIEWS: { id: KloqView; label: string }[] = [
  { id: "agenda", label: "Programme" },
  { id: "day", label: "Timetable" },
];
// the details sheet takes the event panel's slot: it opens from every view and replaces the editor
const SLOTS = { EventPanel: SessionSheet };

export default function ConferenceAgendaExample() {
  const [view, setView] = useState<KloqView>("agenda");
  const [date, setDate] = useState(() => conferenceDays()[0]);
  const [events] = useState(() => programme());
  const isClient = useIsClient();

  return (
    <div className="flex h-[34rem] flex-col">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b px-4 py-2.5">
        <div className="flex items-baseline gap-3">
          <span className="font-heading text-sm font-semibold tracking-tight">{CONFERENCE.name}</span>
          <span className="font-mono text-xs text-muted-foreground">
            {CONFERENCE.city} · {CONFERENCE.days} days
          </span>
        </div>
        <div className="flex items-center gap-3">
          {view === "day" && (
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon-xs" aria-label="Previous day" onClick={() => setDate((d) => stepAnchor("day", d, -1))}>‹</Button>
              <span className="min-w-28 text-center font-mono text-xs text-muted-foreground tabular-nums">
                {isClient ? date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : " "}
              </span>
              <Button variant="ghost" size="icon-xs" aria-label="Next day" onClick={() => setDate((d) => stepAnchor("day", d, 1))}>›</Button>
            </div>
          )}
          <div role="group" aria-label="View" className="inline-flex rounded-lg border bg-background p-0.5">
            {VIEWS.map((v) => (
              <button
                key={String(v.id)}
                type="button"
                aria-pressed={view === v.id}
                onClick={() => setView(v.id)}
                className={cn(
                  "rounded-md px-2.5 py-1 font-mono text-xs transition-colors",
                  view === v.id ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {v.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <Kloq
        className="relative"
        view={view}
        onViewChange={setView}
        date={date}
        onDateChange={setDate}
        weekStartsOn={1}
        locale="en-GB"
        hour12={false}
        dayStartHour={8}
        dayEndHour={19}
        workingHours={false}
        events={events}
        components={SLOTS}
        persistence={false}
        designMode={false}
        storage={false}
      />
    </div>
  );
}

function SessionSheet({ event, onClose }: EventPanelProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const session = event.source;
  const day = new Date(parseInstant(event.start)).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <aside
      aria-label="Session details"
      className="absolute inset-y-0 right-0 z-10 flex w-full max-w-sm flex-col gap-4 overflow-y-auto border-l bg-card p-5 shadow-sm"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
          <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: EVENT_COLORS[event.color].solid }} />
          {session.location}
        </p>
        <Button variant="ghost" size="xs" onClick={onClose}>Close</Button>
      </div>
      <h3 className="font-heading text-lg font-semibold tracking-tight text-balance">{session.title}</h3>
      <p className="font-mono text-xs text-muted-foreground tabular-nums">
        {day} · {formatRange(event.startMin, event.endMin, CLOCK)}
      </p>
      {session.description && <p className="text-sm leading-relaxed text-pretty">{session.description}</p>}
      {session.attendees?.length ? (
        <ul className="flex flex-col gap-2 border-t pt-4">
          {session.attendees.map((a) => (
            <li key={a.email} className="flex items-center gap-2.5 text-sm">
              <span className="grid size-6 place-items-center rounded-full border font-mono text-[10px] text-muted-foreground">
                {initialsFor(a)}
              </span>
              {a.name}
            </li>
          ))}
        </ul>
      ) : null}
      <Button variant="outline" size="sm" className="mt-auto self-start" onClick={() => downloadICS(session)}>
        Add to my calendar
      </Button>
    </aside>
  );
}
