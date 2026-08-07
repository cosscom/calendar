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
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ToastProvider, toastManager } from "@/components/ui/toast";
import { CalendarSidebar } from "./calendar-sidebar";
import { DualTZGutter } from "./dual-tz-gutter";
import { FakeServer } from "./fake-server";
import { SchedulingDemo } from "./scheduling-demo";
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
  const [dualTz, setDualTz] = useState(false);
  // The calendar sidebar is built and wired, but off by default for now —
  // flip this (or use ⌘K → "Show calendar sidebar") to bring it back.
  const [sidebar, setSidebar] = useState(false);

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
        {
          id: "demo:sidebar",
          label: "Show calendar sidebar",
          group: "Demo",
          checked: sidebar,
          run: () => setSidebar((v) => !v),
        },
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
  }, [sidebar]);

  // the Network section exists only while the async demo is on
  useEffect(() => {
    if (!asyncMode) return;
    registerNetworkSim(server.current!.handle);
    return () => registerNetworkSim(null);
  }, [asyncMode]);

  const components = useMemo<Partial<KloqComponents> | undefined>(
    () => (dualTz ? { TimeGutter: DualTZGutter } : undefined),
    [dualTz],
  );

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
        <span className="flex items-center gap-1.5">
          <Switch
            id="demo-sidebar"
            checked={sidebar}
            onCheckedChange={(v) => setSidebar(v === true)}
          />
          <Label htmlFor="demo-sidebar" className="text-xs">
            Calendars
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

      <div className="flex h-dvh">
        {sidebar && <CalendarSidebar />}
        <div className="flex min-w-0 flex-1 flex-col">
          <Kloq
            // switching persistence needs a fresh internal store — remount
            key={asyncMode ? "async" : "local"}
            defaultEvents={seedEvents}
            // the half of the preferences the component has props for today;
            // see `preferencesToKloqProps` for the half it doesn't
            view={prefProps.view}
            weekStartsOn={prefProps.weekStartsOn}
            locale={prefProps.locale}
            persistence={asyncMode ? server.current.adapter : undefined}
            onCommit={onCommit}
            components={components}
            currentUserEmail="sam@example.com"
          >
            {/* <Kloq> renders no chrome of its own — the app bar is composed
                here, in consumer-land, which is the whole point of the
                embeddable split. The parts read shared state via useKloq(). */}
            <Kloq.Toolbar>
              <h1 className="font-heading shrink-0 text-sm font-semibold tracking-tight">
                Kloq
              </h1>
              <div className="flex items-center gap-2">
                <Kloq.Nav />
                <Kloq.Reset />
              </div>
            </Kloq.Toolbar>

            {/* Both are dialogs, so they portal and take no layout space —
                but they're children of <Kloq> on purpose: the scheduling
                panel reads the LIVE event store through useKloqStore(), which
                is what makes its availability real rather than illustrative. */}
            <SettingsDemo value={prefs} onChange={setPrefs} />
            <SchedulingDemo />
          </Kloq>
        </div>
      </div>
    </ToastProvider>
  );
}
