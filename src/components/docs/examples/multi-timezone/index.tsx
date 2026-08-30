"use client";

import { useState } from "react";
import { Kloq, KloqNav, KloqToolbar, localZone, useIsClient, zoneCityLabel, zoneOffsetLabel } from "kloq";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DISPLAY_ZONES, GUTTER_ZONES, teamEvents } from "./data";

export default function MultiTimezoneExample() {
  const [events] = useState(() => teamEvents(new Date()));
  const [zone, setZone] = useState("Europe/London");
  const [columns, setColumns] = useState(GUTTER_ZONES);
  const [pickerOpen, setPickerOpen] = useState(false);
  const isClient = useIsClient();

  const displayTimeZone = zone === "local" ? undefined : zone;
  // the browser's zone is only knowable on the client; the readout waits for it
  const resolvedZone = isClient ? (displayTimeZone ?? localZone()) : null;

  const toggleColumn = (id: string, on: boolean) =>
    setColumns(GUTTER_ZONES.filter((z) => (z === id ? on : columns.includes(z))));

  return (
    <div className="flex h-[30rem] flex-col">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b px-4 py-2.5">
        <label className="flex items-center gap-2">
          <span className="font-mono text-xs text-muted-foreground">display zone</span>
          <Select
            items={DISPLAY_ZONES}
            value={zone}
            onValueChange={(v) => setZone(v ?? "local")}
            open={pickerOpen}
            onOpenChange={setPickerOpen}
          >
            <SelectTrigger size="sm" className="w-32 min-w-0">
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              {DISPLAY_ZONES.map((z) => (
                <SelectItem key={z.value} value={z.value}>
                  {z.label}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </label>

        <div className="flex items-center gap-3">
          <span className="font-mono text-xs text-muted-foreground">gutter</span>
          {GUTTER_ZONES.map((id) => (
            <label key={id} className="flex items-center gap-1.5 text-sm">
              <Checkbox checked={columns.includes(id)} onCheckedChange={(on) => toggleColumn(id, on)} />
              {zoneCityLabel(id)}
            </label>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1">
        <Kloq
          displayTimeZone={displayTimeZone}
          timeZones={columns.filter((z) => z !== displayTimeZone)}
          onTimeZonesClick={() => setPickerOpen(true)}
          defaultEvents={events}
          defaultView={3}
          persistence={false}
          designMode={false}
          storage={false}
        >
          <KloqToolbar>
            <KloqNav />
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
              {resolvedZone ? `${resolvedZone} · UTC${zoneOffsetLabel(Date.now(), resolvedZone)}` : ""}
            </span>
          </KloqToolbar>
        </Kloq>
      </div>
    </div>
  );
}
