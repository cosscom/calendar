"use client";

import { useMemo, useState } from "react";
// the bare core: a time grid and its engine, with nothing optional mounted
import { Kloq, useKloqApp, type KloqPlugin } from "@kloq/kloq/core";
import { agendaView } from "@kloq/kloq/agenda";
import { commandPalette } from "@kloq/kloq/command";
import { contextMenus } from "@kloq/kloq/context-menus";
import { eventPanel } from "@kloq/kloq/event-panel";
import { monthView } from "@kloq/kloq/month";
import { cossParts } from "@kloq/kloq/parts";
import { KloqNav, KloqToolbar } from "@kloq/kloq/toolbar";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Bar } from "../parts";
import { planEvents } from "./data";

/** A plugin of your own is the same plain object: this one adds a strip under the grid. */
function StatusBar() {
  const { events, view, goToday } = useKloqApp();
  return (
    <footer className="flex shrink-0 items-center justify-between border-t px-4 py-2 font-mono text-xs text-muted-foreground">
      <span>
        {events.length} events · {view.days.length} {view.days.length === 1 ? "day" : "days"} on screen
      </span>
      <button type="button" className="cursor-pointer rounded-xs px-1 hover:bg-accent hover:text-foreground" onClick={goToday}>
        Back to today
      </button>
    </footer>
  );
}
const statusBar: KloqPlugin = { name: "status-bar", Overlay: StatusBar };

interface Piece {
  id: string;
  /** the name it goes by in the `plugins` array */
  name: string;
  plugin: KloqPlugin;
  /** what ticking it lets you do */
  hint: string;
}

const GROUPS: { label: string; pieces: Piece[] }[] = [
  {
    label: "views",
    pieces: [
      { id: "month-view", name: "monthView", plugin: monthView, hint: "open the view switcher: Month is now in it" },
      { id: "agenda-view", name: "agendaView", plugin: agendaView, hint: "open the view switcher: Schedule is now in it" },
    ],
  },
  {
    label: "interaction",
    pieces: [
      { id: "event-panel", name: "eventPanel", plugin: eventPanel, hint: "click an event to edit it" },
      { id: "context-menus", name: "contextMenus", plugin: contextMenus, hint: "right-click an event or an empty slot" },
      { id: "command", name: "commandPalette", plugin: commandPalette, hint: "click the grid, then press ⌘K" },
    ],
  },
  {
    label: "yours",
    pieces: [{ id: "status-bar", name: "statusBar", plugin: statusBar, hint: "a strip under the grid, written in this file" }],
  },
];
const PIECES = GROUPS.flatMap((g) => g.pieces);
const CORE_ALONE = "the core alone: day, week and n-day grids, with drag, resize and keys";

export default function ComposePiecesExample() {
  const [events] = useState(() => planEvents(new Date()));
  // in the order they were ticked, so the last one is the one just added
  const [ticked, setTicked] = useState<string[]>([]);
  const [toolbar, setToolbar] = useState(true);

  const mounted = PIECES.filter((p) => ticked.includes(p.id));
  // the calendar keys its work on the array's identity, so it is rebuilt only when a tick changes
  const plugins = useMemo(() => [cossParts, ...PIECES.filter((p) => ticked.includes(p.id)).map((p) => p.plugin)], [ticked]);
  const latest = PIECES.find((p) => p.id === ticked.at(-1));

  return (
    <div className="@container flex flex-col">
      <Bar className="gap-x-8">
        {GROUPS.map((group) => (
          <div key={group.label} role="group" aria-label={group.label} className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span>{group.label}</span>
            {group.pieces.map((p) => (
              <Label key={p.id} size="sm">
                <Checkbox
                  checked={ticked.includes(p.id)}
                  onCheckedChange={(on) => setTicked(on ? [...ticked, p.id] : ticked.filter((id) => id !== p.id))}
                />
                {p.id}
              </Label>
            ))}
          </div>
        ))}
        {/* not a plugin: the bar is a component rendered as a child of `<Kloq>` */}
        <div role="group" aria-label="children" className="flex items-center gap-x-4">
          <span>children</span>
          <Label size="sm">
            <Checkbox checked={toolbar} onCheckedChange={setToolbar} />
            toolbar
          </Label>
        </div>
        {/* what the last tick added, directly under the boxes */}
        <p data-hint aria-live="polite" className="basis-full text-foreground">
          {latest ? `${latest.id}: ${latest.hint}` : CORE_ALONE}
        </p>
      </Bar>

      <div className="h-136">
        <Kloq plugins={plugins} defaultEvents={events} persistence={false} designMode={false} storage={false}>
          {toolbar ? (
            <KloqToolbar>
              <KloqNav />
            </KloqToolbar>
          ) : null}
        </Kloq>
      </div>

      <Bar edge="top">
        <code data-readout className="text-foreground">{`plugins = [${["cossParts", ...mounted.map((p) => p.name)].join(", ")}]`}</code>
      </Bar>
    </div>
  );
}
