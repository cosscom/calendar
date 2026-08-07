"use client";

/**
 * Settings — account, calendars (incl. the default-calendar choice), and
 * Google connections. Replaces the old toolbar dialog: connecting, editing
 * the mirrored selection, reconnecting and disconnecting all live here, and
 * the OAuth return (`/settings?connected=google`) drops straight into the
 * calendar picker.
 */

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, LogOut, RefreshCw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Radio, RadioGroup } from "@/components/ui/radio-group";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { ToastProvider, toastManager } from "@/components/ui/toast";
import { KloqWordmark } from "@/components/kloq-wordmark";
import { useUpgradeFlow } from "@/components/upgrade-dialog";
import { authClient, signOut } from "@/lib/auth-client";

import {
  connectCalendarsAction,
  disconnectConnectionAction,
  listConnectableCalendarsAction,
  listGoogleAccountsAction,
  subscribeIcsFeedAction,
  syncNowAction,
  type ConnectableCalendarDTO,
} from "../calendar/connections-actions";
import { setDefaultCalendarAction } from "../welcome/actions";

const CALENDAR_SCOPES = [
  "https://www.googleapis.com/auth/calendar.readonly",
  "https://www.googleapis.com/auth/calendar.events",
];

const UPSELL_DISMISSED_KEY = "kloq-upsell-dismissed:connections";
const CONNECT_GATE_SENTENCE =
  "Pro syncs every calendar account you own — this one included.";

/* Class rule 4: once dismissed, the caption never comes back on this surface.
   A micro-store so the flag reads SSR-safely and updates the caption live. */
const upsellListeners = new Set<() => void>();
const subscribeUpsell = (listener: () => void): (() => void) => {
  upsellListeners.add(listener);
  return () => upsellListeners.delete(listener);
};
const readUpsellDismissed = (): boolean =>
  localStorage.getItem(UPSELL_DISMISSED_KEY) !== null;
const writeUpsellDismissed = (): void => {
  localStorage.setItem(UPSELL_DISMISSED_KEY, "1");
  upsellListeners.forEach((listener) => listener());
};

const DOT: Record<string, string> = {
  blue: "bg-blue-500",
  violet: "bg-violet-500",
  emerald: "bg-emerald-500",
  amber: "bg-amber-500",
  rose: "bg-rose-500",
};

export interface SettingsClientProps {
  user: { name: string; email: string };
  calendars: {
    id: string;
    name: string;
    color: string;
    kind: string;
    isPrimary: boolean;
  }[];
  defaultCalendarId: string;
  connections: {
    id: string;
    provider: string;
    accountId: string | null;
    accountLabel: string;
    status: string;
    calendars: {
      externalCalendarId: string;
      calendarId: string;
      lastSyncedAt: string | null;
    }[];
  }[];
  googleEnabled: boolean;
  /** Authed-account allowance from billing; `null` = unlimited. */
  maxConnections: number | null;
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h2 className="text-sm font-medium text-foreground">{title}</h2>
        {description ? (
          <p className="text-xs text-muted-foreground">{description}</p>
        ) : null}
      </div>
      <div className="rounded-xl border bg-card">{children}</div>
    </section>
  );
}

export function SettingsClient({
  user,
  calendars,
  defaultCalendarId,
  connections,
  googleEnabled,
  maxConnections,
}: SettingsClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [busy, setBusy] = useState<string | null>(null);
  const { openUpgrade, upgradeDialog } = useUpgradeFlow();

  const activeAuthed = connections.filter(
    (c) => c.accountId !== null && c.status !== "revoked",
  ).length;
  const connectGated =
    maxConnections !== null && activeAuthed >= maxConnections;

  const upsellDismissed = useSyncExternalStore(
    subscribeUpsell,
    readUpsellDismissed,
    () => true,
  );
  const dismissUpsell = useCallback(() => writeUpsellDismissed(), []);

  /* picker: which account is being (re)configured, and its choices */
  const [pickerAccount, setPickerAccount] = useState<string | null>(null);
  const [pickerCalendars, setPickerCalendars] = useState<
    ConnectableCalendarDTO[] | null
  >(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const fail = useCallback((title: string, description?: string) => {
    toastManager.add({ title, description });
  }, []);

  const openPicker = useCallback(
    async (accountId: string) => {
      setPickerAccount(accountId);
      setPickerCalendars(null);
      const result = await listConnectableCalendarsAction(accountId);
      if (!result.ok) {
        fail("Couldn't list calendars", result.error.message);
        setPickerAccount(null);
        return;
      }
      setPickerCalendars(result.data);
      setSelected(
        new Set(
          result.data
            .filter((c) => c.mirrored || c.isPrimary)
            .map((c) => c.externalId),
        ),
      );
    },
    [fail],
  );

  /* Back from OAuth: open the picker for the account just linked. */
  useEffect(() => {
    if (searchParams.get("connected") !== "google") return;
    router.replace("/settings", { scroll: false });
    void listGoogleAccountsAction().then((result) => {
      if (!result.ok) return;
      const fresh =
        result.data.find((a) => a.connectionId === null) ?? result.data.at(-1);
      if (fresh) void openPicker(fresh.id);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once per ?connected
  }, [searchParams]);

  const startLink = useCallback(async () => {
    const { error } = await authClient.linkSocial({
      provider: "google",
      callbackURL: "/settings?connected=google",
      scopes: CALENDAR_SCOPES,
    });
    if (error) fail("Couldn't start Google connect", error.message ?? undefined);
  }, [fail]);

  /* Adding a NEW account meets the meter; reconnecting an existing one never
     does (repair, not expansion), so only this path gates. */
  const startAdd = useCallback(() => {
    if (connectGated) {
      openUpgrade(CONNECT_GATE_SENTENCE, dismissUpsell);
      return;
    }
    void startLink();
  }, [connectGated, openUpgrade, dismissUpsell, startLink]);

  const confirmPicker = useCallback(async () => {
    if (!pickerAccount || !pickerCalendars) return;
    setBusy("picker");
    const result = await connectCalendarsAction(
      pickerAccount,
      pickerCalendars
        .filter((c) => selected.has(c.externalId))
        .map((c) => ({ externalId: c.externalId, name: c.name })),
    );
    setBusy(null);
    if (!result.ok) {
      if (result.error.type === "ConnectionLimitReached") {
        setPickerAccount(null);
        setPickerCalendars(null);
        openUpgrade(CONNECT_GATE_SENTENCE, dismissUpsell);
        return;
      }
      fail("Couldn't connect", result.error.message);
      return;
    }
    setPickerAccount(null);
    setPickerCalendars(null);
    toastManager.add({ title: "Calendars updated and synced" });
    router.refresh();
  }, [
    pickerAccount,
    pickerCalendars,
    selected,
    router,
    fail,
    openUpgrade,
    dismissUpsell,
  ]);

  const syncNow = useCallback(
    async (connectionId: string) => {
      setBusy(connectionId);
      const result = await syncNowAction(connectionId);
      setBusy(null);
      if (!result.ok) return fail("Sync failed", result.error.message);
      toastManager.add({ title: "Synced" });
      router.refresh();
    },
    [router, fail],
  );

  const disconnect = useCallback(
    async (connectionId: string) => {
      setBusy(connectionId);
      const result = await disconnectConnectionAction(connectionId);
      setBusy(null);
      if (!result.ok) return fail("Couldn't disconnect", result.error.message);
      toastManager.add({ title: "Disconnected" });
      router.refresh();
    },
    [router, fail],
  );

  const setDefault = useCallback(
    async (calendarId: string) => {
      const result = await setDefaultCalendarAction(calendarId);
      if (!result.ok) return fail("Couldn't set default", result.error.message);
      router.refresh();
    },
    [router, fail],
  );

  const [feedUrl, setFeedUrl] = useState("");
  const [feedName, setFeedName] = useState("");

  const subscribeFeed = useCallback(async () => {
    if (!feedUrl.trim()) return;
    setBusy("feed");
    const result = await subscribeIcsFeedAction(
      feedUrl,
      feedName.trim() || undefined,
    );
    setBusy(null);
    if (!result.ok) {
      fail("Couldn't subscribe", result.error.message);
      return;
    }
    setFeedUrl("");
    setFeedName("");
    toastManager.add({ title: "Feed subscribed and synced" });
    router.refresh();
  }, [feedUrl, feedName, router, fail]);

  const handleSignOut = useCallback(() => {
    void signOut().then(() => {
      router.push("/sign-in");
      router.refresh();
    });
  }, [router]);

  const accounts = connections.filter((c) => c.provider !== "ics");
  const feeds = connections.filter((c) => c.provider === "ics");
  const mirroredIds = new Set(
    accounts.flatMap((c) => c.calendars.map((cc) => cc.calendarId)),
  );
  const feedIds = new Set(
    feeds.flatMap((c) => c.calendars.map((cc) => cc.calendarId)),
  );

  return (
    <ToastProvider position="bottom-center">
      <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-6 py-10">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Back to calendar"
              render={<Link href="/calendar" />}
            >
              <ArrowLeft />
            </Button>
            <h1 className="font-heading text-xl font-semibold tracking-tight">
              Settings
            </h1>
          </div>
          <Link href="/" aria-label="kloq home">
            <KloqWordmark className="h-5" />
          </Link>
        </header>

        <Section title="Account">
          <div className="flex items-center gap-3 p-4">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-medium text-foreground">
              {(user.name || user.email).slice(0, 1).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{user.name}</p>
              <p className="truncate text-xs text-muted-foreground">{user.email}</p>
            </div>
            <Button variant="outline" size="sm" onClick={handleSignOut}>
              <LogOut />
              Sign out
            </Button>
          </div>
        </Section>

        <Section
          title="Calendars"
          description="Where new events land by default. Events in a Google calendar sync both ways; the kloq calendar stays local."
        >
          <RadioGroup
            aria-label="Default calendar"
            value={defaultCalendarId}
            onValueChange={(v) => void setDefault(String(v))}
          >
            <ul role="list" className="flex flex-col">
              {calendars.map((calendar, i) => (
                <li key={calendar.id}>
                  {i > 0 ? <Separator /> : null}
                  <Label className="flex cursor-pointer items-center gap-3 px-4 py-3">
                    <Radio value={calendar.id} aria-label={`Default: ${calendar.name}`} />
                    <span
                      aria-hidden
                      className={`size-2.5 shrink-0 rounded-full ${DOT[calendar.color] ?? "bg-muted-foreground"}`}
                    />
                    <span className="min-w-0 flex-1 truncate text-sm">
                      {calendar.name}
                    </span>
                    {mirroredIds.has(calendar.id) ? (
                      <Badge variant="secondary">Google</Badge>
                    ) : feedIds.has(calendar.id) ? (
                      <Badge variant="secondary">Feed</Badge>
                    ) : calendar.isPrimary ? (
                      <Badge variant="secondary">kloq</Badge>
                    ) : null}
                    {calendar.id === defaultCalendarId ? (
                      <span className="text-[11px] text-muted-foreground">
                        Default
                      </span>
                    ) : null}
                  </Label>
                </li>
              ))}
            </ul>
          </RadioGroup>
        </Section>

        {googleEnabled ? (
          <Section
            title="Connected accounts"
            description="Google Calendars mirrored into kloq. Edits flow both ways."
          >
            <div className="flex flex-col">
              {accounts.length === 0 && !pickerAccount ? (
                <p className="px-4 pt-4 text-sm text-muted-foreground">
                  No accounts connected. kloq works standalone — connecting
                  Google mirrors those events here.
                </p>
              ) : null}

              {accounts.map((connection, i) => (
                <div key={connection.id}>
                  {i > 0 ? <Separator /> : null}
                  <div className="flex flex-wrap items-center gap-2 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        {connection.accountLabel}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {connection.calendars.length}{" "}
                        {connection.calendars.length === 1
                          ? "calendar"
                          : "calendars"}
                        {connection.calendars[0]?.lastSyncedAt
                          ? ` · synced ${timeAgo(connection.calendars[0].lastSyncedAt)}`
                          : ""}
                      </p>
                    </div>
                    {connection.status !== "active" ? (
                      <Badge variant="secondary">{connection.status}</Badge>
                    ) : null}
                    {connection.status === "revoked" ? (
                      <Button size="sm" variant="outline" onClick={startLink}>
                        Reconnect
                      </Button>
                    ) : (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          aria-label={`Sync ${connection.accountLabel} now`}
                          disabled={busy === connection.id}
                          onClick={() => syncNow(connection.id)}
                        >
                          {busy === connection.id ? <Spinner /> : <RefreshCw />}
                          Sync now
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy !== null}
                          onClick={() =>
                            connection.accountId &&
                            void openPicker(connection.accountId)
                          }
                        >
                          Edit calendars
                        </Button>
                      </>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-muted-foreground hover:text-destructive-foreground"
                      disabled={busy === connection.id}
                      onClick={() => disconnect(connection.id)}
                    >
                      Disconnect
                    </Button>
                  </div>
                </div>
              ))}

              {pickerAccount ? (
                <>
                  <Separator />
                  <div className="flex flex-col gap-3 p-4">
                    <p className="text-xs text-muted-foreground">
                      Choose which calendars to mirror into kloq.
                    </p>
                    {pickerCalendars === null ? (
                      <Spinner className="mx-auto" />
                    ) : (
                      <ul role="list" className="flex max-h-64 flex-col gap-2 overflow-y-auto">
                        {pickerCalendars.map((c) => (
                          <li key={c.externalId}>
                            <Label className="flex items-center gap-2">
                              <Checkbox
                                checked={selected.has(c.externalId)}
                                onCheckedChange={(checked) =>
                                  setSelected((prev) => {
                                    const next = new Set(prev);
                                    if (checked === true) next.add(c.externalId);
                                    else next.delete(c.externalId);
                                    return next;
                                  })
                                }
                              />
                              <span className="truncate text-sm">{c.name}</span>
                              {c.isPrimary ? (
                                <Badge variant="secondary">Primary</Badge>
                              ) : null}
                            </Label>
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className="flex justify-end gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={busy === "picker"}
                        onClick={() => {
                          setPickerAccount(null);
                          setPickerCalendars(null);
                        }}
                      >
                        Cancel
                      </Button>
                      <Button
                        size="sm"
                        disabled={
                          busy === "picker" ||
                          pickerCalendars === null ||
                          selected.size === 0
                        }
                        onClick={confirmPicker}
                      >
                        {busy === "picker" ? <Spinner /> : "Save and sync"}
                      </Button>
                    </div>
                  </div>
                </>
              ) : null}

              {!pickerAccount ? (
                <div className="flex flex-col items-start gap-2 p-4">
                  <Button onClick={startAdd}>
                    {accounts.length > 0
                      ? "Connect another account"
                      : "Connect Google Calendar"}
                  </Button>
                  {connectGated && !upsellDismissed ? (
                    <p className="text-xs text-muted-foreground">
                      {maxConnections !== null && maxConnections > 1
                        ? "More accounts are a Pro thing — penciled in at $8/mo."
                        : "Second accounts are a Pro thing — penciled in at $8/mo."}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          </Section>
        ) : null}

        <Section
          title="Calendar feeds"
          description="Subscribe to any public calendar by URL (ICS / webcal) — team calendars, sports, holidays. Read-only, refreshed automatically."
        >
          <div className="flex flex-col">
            {feeds.map((feed, i) => (
              <div key={feed.id}>
                {i > 0 ? <Separator /> : null}
                <div className="flex flex-wrap items-center gap-2 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {feed.accountLabel}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {feed.calendars[0]?.externalCalendarId}
                      {feed.calendars[0]?.lastSyncedAt
                        ? ` · synced ${timeAgo(feed.calendars[0].lastSyncedAt)}`
                        : ""}
                    </p>
                  </div>
                  {feed.status !== "active" ? (
                    <Badge variant="secondary">{feed.status}</Badge>
                  ) : null}
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label={`Refresh ${feed.accountLabel} now`}
                    disabled={busy === feed.id}
                    onClick={() => syncNow(feed.id)}
                  >
                    {busy === feed.id ? <Spinner /> : <RefreshCw />}
                    Refresh
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-muted-foreground hover:text-destructive-foreground"
                    disabled={busy === feed.id}
                    onClick={() => disconnect(feed.id)}
                  >
                    Remove
                  </Button>
                </div>
              </div>
            ))}

            {feeds.length > 0 ? <Separator /> : null}
            <form
              className="flex flex-col gap-2 p-4"
              onSubmit={(e) => {
                e.preventDefault();
                void subscribeFeed();
              }}
            >
              <div className="flex flex-wrap gap-2">
                <Input
                  name="feed-url"
                  type="url"
                  inputMode="url"
                  placeholder="https://… or webcal://… calendar URL"
                  aria-label="Calendar feed URL"
                  className="min-w-56 flex-1"
                  value={feedUrl}
                  onChange={(e) => setFeedUrl(e.target.value)}
                />
                <Input
                  name="feed-name"
                  placeholder="Name (optional)"
                  aria-label="Feed name"
                  className="w-40"
                  value={feedName}
                  onChange={(e) => setFeedName(e.target.value)}
                />
                <Button
                  type="submit"
                  disabled={busy === "feed" || !feedUrl.trim()}
                >
                  {busy === "feed" ? <Spinner /> : "Subscribe"}
                </Button>
              </div>
            </form>
          </div>
        </Section>

        {upgradeDialog}
      </main>
    </ToastProvider>
  );
}

function timeAgo(iso: string): string {
  const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 90) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 36) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}
