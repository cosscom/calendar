"use client";

/**
 * The time-zone editor, opened from the calendar itself — the zone labels in
 * the gutter corner (and ⌘K) are the way in; there is no settings-page
 * section for this. The corner is where the answer shows, so the corner is
 * where the question is asked.
 *
 * Saves are per change and optimistic: this component only reports intent
 * through `onChange`; the caller applies the value to `<Kloq>` immediately,
 * persists it behind the paint, and rolls back on failure.
 */

import { useState } from "react";
import { Plus, X } from "lucide-react";

import { listCommonZones, localZone } from "kloq";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/** How many extra gutter columns the grid can carry before it eats the week. */
const MAX_SECONDARY_ZONES = 3;

export interface TimeZonesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** IANA zone the grid is drawn in; `""` = the device's own. */
  displayTimeZone: string;
  /** Extra IANA zones shown beside the hour axis. */
  secondaryTimeZones: string[];
  /** A change was made. The caller applies it (optimistically) and persists. */
  onChange: (displayTimeZone: string, secondaryTimeZones: string[]) => void;
}

export function TimeZonesDialog({
  open,
  onOpenChange,
  displayTimeZone,
  secondaryTimeZones,
  onChange,
}: TimeZonesDialogProps) {
  /* Zone rows are computed on first open, client-side only (the dialog never
     renders on the server), so `localZone()` is safe here. Local zone first —
     it's the one you most often want back. Saved zones outside the curated
     list still render: they're appended so the selects always show what the
     preference actually holds. */
  const [zones] = useState(() => {
    const local = localZone();
    const common = listCommonZones();
    const ordered = [
      ...common.filter((z) => z.id === local),
      ...common.filter((z) => z.id !== local),
    ];
    const known = new Set(ordered.map((z) => z.id));
    const saved = [displayTimeZone, ...secondaryTimeZones].filter(
      (id) => id && !known.has(id),
    );
    return [...ordered, ...saved.map((id) => ({ id, label: id }))];
  });

  const labelOf = (id: string) => zones.find((z) => z.id === id)?.label ?? id;

  const displayItems = [
    { value: "", label: "Automatic (device)" },
    ...zones.map((z) => ({ value: z.id, label: z.label })),
  ];
  /* A secondary column equal to the main axis would print the axis twice. */
  const addable = zones.filter(
    (z) => !secondaryTimeZones.includes(z.id) && z.id !== displayTimeZone,
  );
  const addItems = [
    { value: "", label: "Add time zone" },
    ...addable.map((z) => ({ value: z.id, label: z.label })),
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>Time zones</DialogTitle>
          <DialogDescription>
            Draw the calendar in another zone, or keep extra zones beside the
            hour axis.
          </DialogDescription>
        </DialogHeader>

        {/* DialogPanel, not a bare div: it owns the body padding, the
            scroll behaviour, and the header's tightened spacing. */}
        <DialogPanel className="flex flex-col gap-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-0.5">
              <p className="text-sm">Calendar time zone</p>
              <p className="text-xs text-muted-foreground">
                What the grid and its hour axis are drawn in.
              </p>
            </div>
            <Select
              items={displayItems}
              value={displayTimeZone}
              onValueChange={(v) =>
                onChange(String(v ?? ""), secondaryTimeZones)
              }
            >
              <SelectTrigger
                className="w-44 shrink-0"
                aria-label="Calendar time zone"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {displayItems.map((it) => (
                  <SelectItem key={it.value} value={it.value}>
                    {it.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex flex-col gap-0.5">
              <p className="text-sm">Secondary time zones</p>
              <p className="text-xs text-muted-foreground">
                Extra columns beside the hour axis — handy when half your
                meetings live somewhere else.
              </p>
            </div>

            {secondaryTimeZones.length > 0 ? (
              <ul role="list" className="flex flex-col gap-1">
                {secondaryTimeZones.map((zone) => (
                  <li
                    key={zone}
                    className="flex items-center justify-between gap-3 rounded-lg border px-3 py-1.5"
                  >
                    <span className="min-w-0 truncate text-sm">
                      {labelOf(zone)}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove ${labelOf(zone)}`}
                      onClick={() =>
                        onChange(
                          displayTimeZone,
                          secondaryTimeZones.filter((z) => z !== zone),
                        )
                      }
                    >
                      <X />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}

            {secondaryTimeZones.length < MAX_SECONDARY_ZONES ? (
              <Select
                items={addItems}
                value=""
                onValueChange={(v) => {
                  const zone = String(v ?? "");
                  if (zone)
                    onChange(displayTimeZone, [...secondaryTimeZones, zone]);
                }}
              >
                <SelectTrigger
                  className="w-44 self-start"
                  aria-label="Add a secondary time zone"
                >
                  <Plus className="size-4" />
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {addItems.map((it) => (
                    <SelectItem key={it.value} value={it.value}>
                      {it.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            ) : (
              <p className="text-xs text-muted-foreground">
                Up to {MAX_SECONDARY_ZONES} secondary zones.
              </p>
            )}
          </div>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
