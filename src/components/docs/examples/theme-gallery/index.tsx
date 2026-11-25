"use client";

import { useState } from "react";
import { Kloq, type CalEvent } from "@kloq/kloq";
import { THEMES, type KloqTheme } from "@kloq/kloq/themes";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { Bar } from "../parts";
import { themedEvents } from "./data";

type Family = KloqTheme["family"];
/** `"auto"` leaves the `scheme` prop out, so every calendar follows the page it sits on. */
type Scheme = "auto" | "light" | "dark";

const FAMILIES: { id: Family; label: string }[] = [
  { id: "coss", label: "Coss" },
  { id: "editor", label: "Editor ports" },
  { id: "saas", label: "Product looks" },
];
const SCHEMES: { id: Scheme; label: string }[] = [
  { id: "auto", label: "Auto" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
];

// a last row that is short of cells: its final calendar takes the space, so the grid never ends on a hole
const TILE =
  "flex min-w-0 flex-col border-r border-b @xl:max-@3xl:last:odd:col-span-2 @3xl:last:nth-[3n+1]:col-span-3 @3xl:last:nth-[3n+2]:col-span-2";

export default function ThemeGalleryExample() {
  // one list of events behind every calendar: move an event in one theme and it moves in all of them
  const [events, setEvents] = useState<CalEvent[]>(() => themedEvents(new Date()));
  const [family, setFamily] = useState<Family>("coss");
  const [scheme, setScheme] = useState<Scheme>("auto");

  return (
    <div className="@container flex flex-col">
      <Bar className="justify-between">
        <SegmentedControl size="sm" aria-label="Theme family" value={family} onValueChange={(next) => setFamily(next as Family)}>
          {FAMILIES.map((f) => (
            <SegmentedControlItem key={f.id} value={f.id}>
              {f.label}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
        <SegmentedControl size="sm" aria-label="Colour scheme" value={scheme} onValueChange={(next) => setScheme(next as Scheme)}>
          {SCHEMES.map((s) => (
            <SegmentedControlItem key={s.id} value={s.id}>
              {s.label}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
      </Bar>

      {/* each cell rules its right and bottom edge; the negative margins tuck the outermost rules under the frame */}
      <div className="overflow-hidden">
        <ul className="-mr-px -mb-px grid @xl:grid-cols-2 @3xl:grid-cols-3">
          {THEMES.filter((t) => t.family === family).map((theme) => (
            <li key={theme.id} className={TILE}>
              <p className="flex items-baseline justify-between gap-3 border-b px-3 py-2 font-mono text-xs">
                <span className="truncate text-foreground">{theme.name}</span>
                <code className="shrink-0 text-muted-foreground">{`theme="${theme.id}"`}</code>
              </p>
              <div className="h-85">
                <Kloq
                  theme={theme.id}
                  scheme={scheme === "auto" ? undefined : scheme}
                  events={events}
                  onEventsChange={setEvents}
                  view="day"
                  dayStartHour={8}
                  dayEndHour={17}
                  hourHeight={30}
                  workingHours={false}
                  responsive={false}
                  persistence={false}
                  designMode={false}
                  storage={false}
                />
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
