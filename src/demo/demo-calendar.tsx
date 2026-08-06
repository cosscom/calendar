"use client";

/**
 * The demo shell around <Chrono> — wires the async fake server, the
 * design-mode Network section, the dual-timezone gutter slot override, and
 * the failure toast. Everything here is consumer-land code: it only uses
 * the package's public API.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Chrono,
  type ChronoChange,
  type ChronoComponents,
} from "@sean-brydon/chrono";
import { registerNetworkSim } from "@sean-brydon/chrono/design-mode";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ToastProvider, toastManager } from "@/components/ui/toast";
import { DualTZGutter } from "./dual-tz-gutter";
import { FakeServer } from "./fake-server";

/** ids whose blocks are on the wire for a given change */
const idsOf = (change: ChronoChange): string[] => {
  switch (change.type) {
    case "add":
      return [change.event.id];
    case "update":
      return [change.id];
    default:
      return []; // removed blocks are gone; reset has no single target
  }
};

const setSyncing = (id: string, on: boolean) => {
  document
    .querySelectorAll<HTMLElement>(`[data-cal-event="${CSS.escape(id)}"]`)
    .forEach((el) =>
      on ? el.setAttribute("data-syncing", "") : el.removeAttribute("data-syncing"),
    );
};

export function DemoCalendar() {
  const server = useRef<FakeServer | null>(null);
  if (server.current === null) server.current = new FakeServer();
  const [asyncMode, setAsyncMode] = useState(false);
  const [dualTz, setDualTz] = useState(false);

  // the Network section exists only while the async demo is on
  useEffect(() => {
    if (!asyncMode) return;
    registerNetworkSim(server.current!.handle);
    return () => registerNetworkSim(null);
  }, [asyncMode]);

  const components = useMemo<Partial<ChronoComponents> | undefined>(
    () => (dualTz ? { TimeGutter: DualTZGutter } : undefined),
    [dualTz],
  );

  const onCommit = asyncMode
    ? (change: ChronoChange) => {
        const ids = idsOf(change);
        ids.forEach((id) => setSyncing(id, true));
        return server
          .current!.commit(change)
          .catch((err) => {
            toastManager.add({
              title: "Couldn't save",
              description: "The change was reverted.",
            });
            throw err; // rejection is what triggers the revert spring
          })
          .finally(() => ids.forEach((id) => setSyncing(id, false)));
      }
    : undefined;

  return (
    <ToastProvider position="bottom-center">
      {/* demo controls — floating, consumer-land */}
      <div
        data-craft="optimistic-revert"
        className="fixed right-4 top-14 z-50 flex items-center gap-4 rounded-full border bg-card/90 px-3.5 py-1.5 text-xs shadow-sm backdrop-blur"
      >
        <span className="flex items-center gap-1.5">
          <Switch
            id="demo-async"
            checked={asyncMode}
            onCheckedChange={(v) => setAsyncMode(v === true)}
          />
          <Label htmlFor="demo-async" className="text-xs">
            Async server
          </Label>
        </span>
        <span className="flex items-center gap-1.5">
          <Switch
            id="demo-tz"
            checked={dualTz}
            onCheckedChange={(v) => setDualTz(v === true)}
          />
          <Label htmlFor="demo-tz" className="text-xs">
            Dual TZ
          </Label>
        </span>
      </div>

      <Chrono
        // switching persistence needs a fresh internal store — remount
        key={asyncMode ? "async" : "local"}
        persistence={asyncMode ? server.current.adapter : undefined}
        onCommit={onCommit}
        components={components}
      />
    </ToastProvider>
  );
}
