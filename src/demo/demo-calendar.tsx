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
} from "kloq";
import { registerNetworkSim } from "kloq/design-mode";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { KloqWordmark } from "@/components/kloq-wordmark";
import { ToastProvider, toastManager } from "@/components/ui/toast";
import { OnboardingDemo } from "./onboarding";
import { FakeServer } from "./fake-server";
import {
  loadPreferences,
  preferencesToKloqProps,
  savePreferences,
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

export interface DemoCalendarProps {
  /**
   * Whether the visitor already has a session, which decides whether the
   * toolbar offers them the app or the sign-up. Resolved by the route (a
   * Server Component) and passed down — the demo itself has no business
   * calling an auth client.
   */
  signedIn?: boolean;
}

export function DemoCalendar({ signedIn = false }: DemoCalendarProps) {
  const server = useRef<FakeServer | null>(null);
  if (server.current === null) server.current = new FakeServer();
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
  const changePrefs = (next: KloqPreferences) => {
    setPrefs(next);
    savePreferences(next);
  };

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

  /* Registered from mount and left registered. The sim starts disabled and
     design mode's Network section switches it — which is the whole reason
     `setEnabled` exists: registering on a toggle meant the panel only showed
     up after you'd already turned the thing on somewhere else. */
  useEffect(() => {
    registerNetworkSim(server.current!.handle);
    return () => registerNetworkSim(null);
  }, []);

  /* Always wired. The server is inert while the sim is disabled — no delay,
     no failure — so this is the local path until design mode says otherwise. */
  const onCommit = (change: KloqChange) => {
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
  };

  return (
    <ToastProvider position="bottom-center">
      <OnboardingDemo
        prefs={prefs}
        onPrefsChange={changePrefs}
        displayZone={displayZone}
        onDisplayZoneChange={setDisplayZone}
        gutterZone={gutterZones[0] ?? ""}
        onGutterZoneChange={(z) => setGutterZones(z ? [z] : [])}
      />

      <div className="flex h-dvh">
        <div className="flex min-w-0 flex-1 flex-col">
          <Kloq
            defaultEvents={seedEvents}
            displayTimeZone={displayZone || undefined}
            timeZones={gutterZones}
            // the half of the preferences the component has props for today;
            // see `preferencesToKloqProps` for the half it doesn't
            /* `defaultView`, not `view`: passing `view` makes the calendar
               CONTROLLED, and this demo has nowhere to put an `onViewChange`
               — so the switcher reported every press and nothing ever moved.
               A preference seeds the view; the switcher owns it after that. */
            defaultView={prefProps.view}
            onViewChange={(v) => {
              // keep the weekends preference honest when the user picks a
              // 7-day week (or leaves one) from the switcher
              if (v === "week" && !prefs.showWeekends)
                changePrefs({ ...prefs, showWeekends: true });
              else if (v === 5 && prefs.showWeekends)
                changePrefs({ ...prefs, showWeekends: false });
            }}
            weekStartsOn={prefProps.weekStartsOn}
            locale={prefProps.locale}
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
                {/* The one line that says this is a product and not only a
                    package: everything above this point is the demo store in
                    localStorage, everything past it is a real account. */}
                <Separator orientation="vertical" className="mx-1 h-5" />
                {signedIn ? (
                  <Button size="sm" render={<Link href="/calendar" />}>
                    Open my calendar
                  </Button>
                ) : (
                  <>
                    <Button
                      size="sm"
                      variant="ghost"
                      render={<Link href="/sign-in" />}
                    >
                      Sign in
                    </Button>
                    <Button size="sm" render={<Link href="/sign-up" />}>
                      Get started
                    </Button>
                  </>
                )}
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
