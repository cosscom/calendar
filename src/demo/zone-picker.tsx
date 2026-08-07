"use client";

/**
 * A minimal zone picker for the demo shell.
 *
 * Consumer-land on purpose: `displayTimeZone` and `timeZones` are plain
 * props, so choosing a zone is the host's UI problem, not the calendar's.
 * `listCommonZones()` is exported precisely so a host doesn't have to ship
 * its own list of 400 IANA ids.
 */

import { listCommonZones, localZone } from "kloq";
import { useMemo } from "react";
import { Label } from "@/components/ui/label";

export interface ZonePickerProps {
  id: string;
  label: string;
  /** "" means off / local */
  value: string;
  offLabel: string;
  onChange: (zone: string) => void;
}

export function ZonePicker({
  id,
  label,
  value,
  offLabel,
  onChange,
}: ZonePickerProps) {
  // The browser's own zone first — it's the one you most often want back.
  const zones = useMemo(() => {
    const local = localZone();
    const common = listCommonZones();
    const rest = common.filter((z) => z.id !== local);
    const mine = common.find((z) => z.id === local);
    return mine ? [mine, ...rest] : rest;
  }, []);

  return (
    <span className="flex items-center gap-1.5">
      <Label htmlFor={id} className="text-xs whitespace-nowrap">
        {label}
      </Label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="max-w-36 cursor-pointer truncate rounded-md border bg-background px-1.5 py-0.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <option value="">{offLabel}</option>
        {zones.map((z) => (
          <option key={z.id} value={z.id}>
            {z.label}
          </option>
        ))}
      </select>
    </span>
  );
}
