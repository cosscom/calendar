"use client";

/**
 * The demo shell around <Kloq> — wires the async fake server, the
 * design-mode Network section, the dual-timezone gutter slot override, and
 * the failure toast. Everything here is consumer-land code: it only uses
 * the package's public API.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Kloq,
  registerCommands,
  type KloqChange,
  type KloqComponents,
} from "kloq";
import { registerNetworkSim } from "kloq/design-mode";
import { KloqWordmark } from "@/components/kloq-wordmark";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ToastProvider, toastManager } from "@/components/ui/toast";
import { ZonePicker } from "./zone-picker";
import { FakeServer } from "./fake-server";
import {
  loadPreferences,
  preferencesToKloqProps,
  SettingsDemo,
} from "./settings-demo";
import type { KloqPreferences } from "kloq/settings";
import {
  getCalendarSources,
  isVisible,
  subscribeCalendarSources,
  toggleCalendarVisible,
} from "kloq";
import { mockSeedEvents, registerMockAccounts } from "./mock-accounts";

/** ids whose blocks are on the wire for a given change */
const idsOf = (change: KloqChange): string[] => {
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
  const [failureRate, setFailureRate] = useState(0.25);
  /* Zones you can actually pick, rather than a hardcoded UTC column.
     `displayZone` redraws the whole grid; `gutterZones` adds columns beside
     the local one. Empty string = "off" / "local". */
  const [displayZone, setDisplayZone] = useState("");
  const [gutterZones, setGutterZones] = useState<string[]>([]);
  // The calendar sidebar is built and wired, but off by default for now —
  // flip this (or use ⌘K → "Show calendar sidebar") to bring it back.

  /*
   * Preferences live HERE, not in the dialog: "show weekends" and "start week
   * on" are props on <Kloq>, so the only place they can be owned is the host.
   * `loadPreferences` is called lazily (not as an initial value expression)
   * so the server render and the first client render agree — localStorage is
   * read in an effect, the same rule the theme restore script follows.
   */
  const [prefs, setPrefs] = useState<KloqPreferences>(loadPreferences);
  useEffect(() => setPrefs(loadPreferences()), []);
  const prefProps = preferencesToKloqProps(prefs);

  /*
   * The mock accounts. This is the entire "integration": two fake accounts
   * with five calendars, registered from an effect, unregistered on unmount.
   * A real Google/Outlook integration is the same call with different data —
   * the component never learns which it got.
   */
  useEffect(() => registerMockAccounts(), []);

  // Seeds carrying calendarIds, resolved once so a remount doesn't reshuffle.
  const seedEvents = useMemo(() => mockSeedEvents(), []);

  /*
   * ⌘K completeness, the teardown's strongest rule: every calendar's
   * visibility is an action, so every calendar is in ⌘K. Re-registered on
   * every registry change so the checkmarks track the sidebar.
   */
  useEffect(() => {
    let off = () => {};
    const sync = () => {
      off();
      off = registerCommands(
        ...getCalendarSources().map((cal) => ({
          id: `demo:calendar:${cal.id}`,
          label: `Show "${cal.name}" calendar`,
          keywords: "calendar visibility hide show",
          group: "Calendars",
          checked: isVisible(cal),
          run: () => toggleCalendarVisible(cal.id),
        })),
      );
    };
    sync();
    const unsub = subscribeCalendarSources(sync);
    return () => {
      unsub();
      off();
    };
  }, []);

  // the Network section exists only while the async demo is on
  useEffect(() => {
    if (!asyncMode) return;
    server.current?.handle.setFailureRate(failureRate);
    registerNetworkSim(server.current!.handle);
    return () => registerNetworkSim(null);
  }, [asyncMode, failureRate]);

  const onCommit = asyncMode
    ? (change: KloqChange) => {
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
        {/* Async mode was invisible before: 400ms latency and a 0% failure
            rate mean a commit succeeds quietly. The failure rate is the whole
            point of the seam, so it belongs next to the switch rather than
            buried in the design-mode Network panel. */}
        {asyncMode ? (
          <span className="flex items-center gap-1.5">
            <Label htmlFor="demo-fail" className="text-xs whitespace-nowrap">
              Fail
            </Label>
            <select
              id="demo-fail"
              value={String(failureRate)}
              onChange={(e) => {
                const rate = Number(e.target.value);
                setFailureRate(rate);
                server.current?.handle.setFailureRate(rate);
              }}
              className="cursor-pointer rounded-md border bg-background px-1.5 py-0.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="0">0%</option>
              <option value="0.25">25%</option>
              <option value="0.5">50%</option>
              <option value="1">always</option>
            </select>
          </span>
        ) : null}
        <ZonePicker
          id="demo-display-zone"
          label="Show in"
          value={displayZone}
          offLabel="Local"
          onChange={setDisplayZone}
        />
        <ZonePicker
          id="demo-gutter-zone"
          label="2nd column"
          value={gutterZones[0] ?? ""}
          offLabel="None"
          onChange={(z) => setGutterZones(z ? [z] : [])}
        />
      </div>

      <div className="flex h-dvh">
        <div className="flex min-w-0 flex-1 flex-col">
          <Kloq
            // switching persistence needs a fresh internal store — remount
            key={asyncMode ? "async" : "local"}
            defaultEvents={seedEvents}
            displayTimeZone={displayZone || undefined}
            timeZones={gutterZones}
            // the half of the preferences the component has props for today;
            // see `preferencesToKloqProps` for the half it doesn't
            view={prefProps.view}
            weekStartsOn={prefProps.weekStartsOn}
            locale={prefProps.locale}
            persistence={asyncMode ? server.current.adapter : undefined}
            onCommit={onCommit}
            currentUserEmail="sam@example.com"
          >
            {/* <Kloq> renders no chrome of its own — the app bar is composed
                here, in consumer-land, which is the whole point of the
                embeddable split. The parts read shared state via useKloq(). */}
            <Kloq.Toolbar>
              <h1 className="shrink-0">
                <KloqWordmark className="h-5" />
              </h1>
              <div className="flex items-center gap-2">
                <Kloq.Nav />
                <Kloq.Reset />
              </div>
            </Kloq.Toolbar>

            {/* A dialog, so it portals and takes no layout space — but it's
                a child of <Kloq> on purpose, so it can read the live store
                and settings through context. */}
            <SettingsDemo value={prefs} onChange={setPrefs} />
          </Kloq>
        </div>
      </div>
    </ToastProvider>
  );
}
