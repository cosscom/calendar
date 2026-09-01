"use client";

import { useMemo, useState } from "react";
import { Plus, Search, X } from "lucide-react";
import {
  formatInZone,
  listAllZones,
  localZone,
  searchZones,
  zoneAbbr,
  zoneCityLabel,
  zoneOffsetLabel,
  zoneOffsetMinutes,
} from "kloq";
import { cn } from "@/lib/utils";
import { useNow } from "./use-now";

/**
 * A day/night map of the world, drawn in time rather than geography.
 *
 * Every row is one zone's next 24 hours on a shared timeline, so the night
 * band steps across the rows the way a terminator sweeps a globe — and the
 * columns where everybody is awake are the answer to "when can we all meet".
 *
 * All of it comes out of kloq's zone layer (`zoneOffsetMinutes`, `zoneAbbr`,
 * `formatInZone`), which is pure Intl underneath: no zone database shipped, no
 * offsets hard-coded, and DST handled because the platform handles it.
 */

const HOURS = 24;
const DEFAULT_ZONES = ["America/Los_Angeles", "America/New_York", "Europe/London", "Asia/Kolkata", "Asia/Tokyo"];

/** Working hours, and the bands either side of them. */
const WORK_START = 9;
const WORK_END = 17;

type Band = "night" | "fringe" | "work";

function bandOf(hour: number): Band {
  if (hour >= WORK_START && hour < WORK_END) return "work";
  if (hour >= 7 && hour < 22) return "fringe";
  return "night";
}

const BAND_CLASS: Record<Band, string> = {
  night: "bg-slate-800 dark:bg-slate-900",
  fringe: "bg-amber-200/70 dark:bg-amber-500/25",
  work: "bg-emerald-300 dark:bg-emerald-500/45",
};

export function TimezoneMap() {
  const now = useNow(30_000);
  const [zones, setZones] = useState<string[]>(DEFAULT_ZONES);
  const [query, setQuery] = useState("");
  const [picking, setPicking] = useState(false);
  const [hover, setHover] = useState<number | null>(null);

  const allZones = useMemo(() => listAllZones(), []);
  const matches = useMemo(
    () => (query.trim() ? searchZones(query, allZones).slice(0, 8) : []),
    [query, allZones],
  );

  // put the reader's own zone first, once we know it
  const rows = useMemo(() => {
    if (!now) return [];
    const home = localZone();
    return [home, ...zones.filter((z) => z !== home)];
  }, [zones, now]);

  /**
   * The 24 columns: hourly instants starting at midnight *today in the
   * reader's own zone*, so the strip lines up with the day they are living in.
   */
  const columns = useMemo(() => {
    if (!now) return [];
    const midnight = new Date(now);
    midnight.setHours(0, 0, 0, 0);
    return Array.from({ length: HOURS }, (_, i) => new Date(midnight.getTime() + i * 3_600_000));
  }, [now]);

  /** Local hour for each (row, column), and whether every row is at work in that column. */
  const grid = useMemo(() => {
    if (!columns.length) return { cells: [], overlap: [] as boolean[] };
    const cells = rows.map((zone) =>
      columns.map((instant) => {
        const offset = zoneOffsetMinutes(instant, zone);
        // wall-clock hour in the zone, derived from the offset so half-hour
        // zones (Kolkata, Kathmandu, Chatham) land in the right band
        const utcMinutes = instant.getUTCHours() * 60 + instant.getUTCMinutes();
        const local = ((utcMinutes + offset) % 1440 + 1440) % 1440;
        const hour = Math.floor(local / 60);
        return { hour, minute: local % 60, band: bandOf(hour) };
      }),
    );
    const overlap = columns.map((_, i) => cells.every((row) => row[i].band === "work"));
    return { cells, overlap };
  }, [rows, columns]);

  const nowColumn = now ? now.getHours() : null;
  const overlapCount = grid.overlap.filter(Boolean).length;

  const add = (id: string) => {
    setZones((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setQuery("");
    setPicking(false);
  };

  if (!now) {
    return (
      <div className="flex h-96 items-center justify-center rounded-xl border bg-card font-mono text-xs text-muted-foreground">
        reading the clock…
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-px overflow-hidden rounded-xl border bg-border">
      {/* the map */}
      <div className="overflow-x-auto bg-card p-6">
        <div className="min-w-[52rem]">
          {/* hour ruler, in the reader's own zone */}
          <div className="grid grid-cols-[11rem_1fr] items-end gap-3">
            <span className="pb-1 font-mono text-[11px] text-muted-foreground">
              your day, hour by hour
            </span>
            <div className="grid grid-cols-24 gap-px">
              {columns.map((c, i) => (
                <span
                  key={i}
                  className={cn(
                    "text-center font-mono text-[10px] tabular-nums",
                    i === nowColumn ? "text-red-500" : "text-muted-foreground",
                  )}
                >
                  {i % 3 === 0 ? String(i).padStart(2, "0") : " "}
                </span>
              ))}
            </div>
          </div>

          {/* one row per zone */}
          <div className="mt-2 flex flex-col gap-1.5">
            {rows.map((zone, r) => (
              <div key={zone} className="group grid grid-cols-[11rem_1fr] items-center gap-3">
                <div className="flex min-w-0 items-baseline gap-2">
                  <span className="truncate text-sm">{zoneCityLabel(zone)}</span>
                  <span className="shrink-0 font-mono text-[10px] text-muted-foreground tabular-nums">
                    {zoneOffsetLabel(now, zone)}
                  </span>
                  {r > 0 && (
                    <button
                      type="button"
                      onClick={() => setZones((prev) => prev.filter((z) => z !== zone))}
                      aria-label={`Remove ${zoneCityLabel(zone)}`}
                      className="ml-auto shrink-0 text-muted-foreground opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100"
                    >
                      <X className="size-3.5" aria-hidden />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-24 gap-px overflow-hidden rounded-md">
                  {grid.cells[r]?.map((cell, i) => (
                    <button
                      key={i}
                      type="button"
                      onMouseEnter={() => setHover(i)}
                      onMouseLeave={() => setHover(null)}
                      onFocus={() => setHover(i)}
                      onBlur={() => setHover(null)}
                      aria-label={`${zoneCityLabel(zone)} ${String(cell.hour).padStart(2, "0")}:${String(cell.minute).padStart(2, "0")}`}
                      className={cn(
                        "relative h-8 transition-[opacity,box-shadow]",
                        BAND_CLASS[cell.band],
                        hover !== null && hover !== i && "opacity-55",
                        i === nowColumn && "ring-1 ring-inset ring-red-500",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                      )}
                    >
                      {(hover === i || (hover === null && i === nowColumn)) && (
                        <span
                          className={cn(
                            "pointer-events-none absolute inset-0 grid place-items-center font-mono text-[9px] leading-none tabular-nums",
                            cell.band === "night" ? "text-slate-200" : "text-slate-900",
                          )}
                        >
                          {String(cell.hour).padStart(2, "0")}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* where everyone is awake */}
          <div className="mt-3 grid grid-cols-[11rem_1fr] items-center gap-3">
            <span className="font-mono text-[11px] text-muted-foreground">everyone at work</span>
            <div className="grid grid-cols-24 gap-px">
              {grid.overlap.map((ok, i) => (
                <span
                  key={i}
                  className={cn("h-1.5 rounded-full", ok ? "bg-red-500" : "bg-border")}
                />
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* the readout */}
      <div className="grid gap-6 bg-card p-6 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div>
          <span className="font-mono text-xs text-muted-foreground">
            {hover === null ? "right now" : `at ${String(hover).padStart(2, "0")}:00 your time`}
          </span>
          <ul className="mt-3 grid gap-x-8 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3">
            {rows.map((zone) => {
              const instant = hover === null ? now : columns[hover];
              return (
                <li key={zone} className="flex items-baseline justify-between gap-3 border-b py-1 last:border-b-0">
                  <span className="truncate text-sm text-muted-foreground">{zoneCityLabel(zone)}</span>
                  <span className="shrink-0 font-mono text-sm tabular-nums">
                    {formatInZone(instant, zone, { hour: "2-digit", minute: "2-digit", hour12: false })}
                    <span className="ml-1.5 text-[10px] text-muted-foreground">{zoneAbbr(instant, zone)}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="flex flex-col items-start gap-2 sm:items-end">
          <span className="font-mono text-xs text-muted-foreground">overlapping work hours</span>
          <span className="font-heading text-3xl font-semibold tabular-nums">
            {overlapCount}
            <span className="ml-1 text-base font-normal text-muted-foreground">
              {overlapCount === 1 ? "hour" : "hours"}
            </span>
          </span>
          <p className="max-w-56 text-xs text-muted-foreground sm:text-right">
            {overlapCount === 0
              ? "No hour of the day has all of these zones inside 09:00–17:00. Somebody is taking this one early or late."
              : `Hours where every zone above is between 09:00 and 17:00 — the red band on the map.`}
          </p>
        </div>
      </div>

      {/* the picker */}
      <div className="bg-card p-6">
        {picking ? (
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2 rounded-lg border bg-background px-3 py-2 focus-within:ring-[3px] focus-within:ring-ring/24">
              <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search 400+ zones — try Lagos, Auckland, Kathmandu"
                aria-label="Search time zones"
                className="w-full bg-transparent text-sm outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  setPicking(false);
                  setQuery("");
                }}
                aria-label="Close search"
                className="shrink-0 text-muted-foreground hover:text-foreground"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>
            {matches.length > 0 && (
              <ul className="flex flex-wrap gap-1.5">
                {matches.map((zone) => (
                  <li key={zone.id}>
                    <button
                      type="button"
                      onClick={() => add(zone.id)}
                      className="rounded-md border px-2.5 py-1 font-mono text-[11px] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/24"
                    >
                      {zone.label}
                      <span className="ml-1.5 opacity-60">{zoneOffsetLabel(now, zone.id)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => setPicking(true)}
              className="flex items-center gap-2 rounded-md border px-3 py-1.5 font-mono text-xs text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/24"
            >
              <Plus className="size-3.5" aria-hidden />
              Add a zone
            </button>
            <p className="flex flex-wrap items-center gap-x-4 gap-y-2 font-mono text-[11px] text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-[3px] bg-emerald-300 dark:bg-emerald-500/45" aria-hidden />
                09–17
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-[3px] bg-amber-200/70 dark:bg-amber-500/25" aria-hidden />
                07–09, 17–22
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-[3px] bg-slate-800 dark:bg-slate-900" aria-hidden />
                asleep
              </span>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
