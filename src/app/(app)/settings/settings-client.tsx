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
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs";
import { ToastProvider, toastManager } from "@/components/ui/toast";
import { KloqWordmark } from "@/components/kloq-wordmark";
import { useUpgradeFlow } from "@/components/upgrade-dialog";
import { authClient, signOut } from "@/lib/auth-client";

import {
  connectCalendarsAction,
  disconnectConnectionAction,
  listConnectableCalendarsAction,
  installApiKeyAppAction,
  listGoogleAccountsAction,
  setInstallKindsAction,
  subscribeIcsFeedAction,
  syncNowAction,
  type ConnectableCalendarDTO,
} from "../calendar/connections-actions";
import { setDefaultCalendarAction } from "../welcome/actions";
import { AppGlyph } from "./app-glyph";
import { PreferencesPanel, type PreferencesPanelProps } from "./preferences-panel";
import { RegistryTokenPanel, type RegistryTokenPanelProps } from "./registry-token-panel";
import { linkErrorMessage } from "../link-error";

const CALENDAR_SCOPES = [
  "https://www.googleapis.com/auth/calendar.readonly",
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/contacts.readonly",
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

/** The page's panes. Order is display order; ids are the `?tab=` values. */
const TABS = [
  { id: "account", label: "Account" },
  { id: "calendars", label: "Calendars" },
  { id: "apps", label: "Apps" },
  { id: "preferences", label: "Preferences" },
  { id: "developer", label: "Developer" },
] as const;
type SettingsTab = (typeof TABS)[number]["id"];
const isSettingsTab = (v: string): v is SettingsTab =>
  TABS.some((t) => t.id === v);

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
    /** Null = all of the app's kinds are on. */
    enabledKinds: string[] | null;
    calendars: {
      externalCalendarId: string;
      calendarId: string;
      lastSyncedAt: string | null;
    }[];
  }[];
  /** The app directory — serialized `APP_CATALOG`. */
  catalog: {
    id: string;
    name: string;
    description: string;
    kinds: string[];
    auth: string;
    authHelp: string | null;
    authFields: { key: string; label: string; secret: boolean }[] | null;
    metered: boolean;
  }[];
  googleEnabled: boolean;
  /** Authed-account allowance from billing; `null` = unlimited. */
  maxConnections: number | null;
  /** The Preferences pane's data — week shape + keymap, from the server. */
  preferences: PreferencesPanelProps["value"];
  /** The Developer pane's data — registry-token state + entitlement. */
  registry: RegistryTokenPanelProps;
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
  catalog,
  googleEnabled,
  maxConnections,
  preferences,
  registry,
}: SettingsClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [busy, setBusy] = useState<string | null>(null);

  /* Which pane is open. Owned as state and MIRRORED to `?tab=` so a pane is
     linkable — the OAuth return (`?connected=google`) is an Apps-tab event
     whatever the URL says, because that's where the picker it opens lives. */
  const [tab, setTab] = useState<SettingsTab>(() => {
    const q = searchParams.get("tab");
    if (q && isSettingsTab(q)) return q;
    return searchParams.get("connected") || searchParams.get("error")
      ? "apps"
      : "account";
  });
  const changeTab = useCallback(
    (next: SettingsTab) => {
      setTab(next);
      router.replace(`/settings?tab=${next}`, { scroll: false });
    },
    [router],
  );
  const { openUpgrade, upgradeDialog } = useUpgradeFlow();

  const activeAuthed = connections.filter((c) => {
    const app = catalog.find((a) => a.id === c.provider);
    return (app?.metered ?? c.accountId !== null) && c.status !== "revoked";
  }).length;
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

  /* Back from a failed OAuth link: surface Better Auth's code readably. */
  useEffect(() => {
    const code = searchParams.get("error");
    if (!code) return;
    router.replace("/settings?tab=apps", { scroll: false });
    fail("Couldn't connect Google", linkErrorMessage(code));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once per ?error
  }, [searchParams]);

  /* Back from OAuth: open the picker for the account just linked. */
  useEffect(() => {
    if (searchParams.get("connected") !== "google") return;
    router.replace("/settings?tab=apps", { scroll: false });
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
      errorCallbackURL: "/settings",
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

  const toggleKind = useCallback(
    async (
      install: SettingsClientProps["connections"][number],
      kind: string,
      on: boolean,
    ) => {
      const app = catalog.find((a) => a.id === install.provider);
      const current = install.enabledKinds ?? app?.kinds ?? [];
      const next = on
        ? [...new Set([...current, kind])]
        : current.filter((k) => k !== kind);
      setBusy(install.id);
      const result = await setInstallKindsAction(install.id, next);
      setBusy(null);
      if (!result.ok)
        return fail("Couldn't update", result.error.message);
      router.refresh();
    },
    [catalog, router, fail],
  );

  const [apiKeyValues, setApiKeyValues] = useState<Record<string, string>>({});

  const installApiKey = useCallback(
    async (app: SettingsClientProps["catalog"][number]) => {
      if (app.metered && connectGated) {
        openUpgrade(CONNECT_GATE_SENTENCE, dismissUpsell);
        return;
      }
      const values = Object.fromEntries(
        (app.authFields ?? []).map((f) => [
          f.key,
          (apiKeyValues[`${app.id}:${f.key}`] ?? "").trim(),
        ]),
      );
      setBusy(`install-${app.id}`);
      const result = await installApiKeyAppAction(app.id, values);
      setBusy(null);
      if (!result.ok) {
        if (result.error.type === "InstallLimitReached") {
          openUpgrade(CONNECT_GATE_SENTENCE, dismissUpsell);
          return;
        }
        return fail(`Couldn't connect ${app.name}`, result.error.message);
      }
      setApiKeyValues({});
      toastManager.add({ title: `${app.name} connected` });
      router.refresh();
    },
    [apiKeyValues, connectGated, openUpgrade, dismissUpsell, router, fail],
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

        <Tabs
          value={tab}
          onValueChange={(v) => changeTab(v as SettingsTab)}
          className="gap-8"
        >
          <TabsList className="w-full sm:w-fit">
            {TABS.map((t) => (
              <TabsTab key={t.id} value={t.id}>
                {t.label}
              </TabsTab>
            ))}
          </TabsList>

          <TabsPanel value="account">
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
          </TabsPanel>

          <TabsPanel value="calendars">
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
          </TabsPanel>

          <TabsPanel value="apps">
        <Section
          title="Apps"
          description="Connect the tools your calendar lives around. Feeds are free; connected accounts count toward your plan."
        >
          <div className="flex flex-col">
            {connections.map((install, i) => {
              const app = catalog.find((a) => a.id === install.provider);
              const isFeed = install.provider === "ics";
              const isCalendarApp = app?.kinds.includes("calendar") ?? true;
              return (
                <div key={install.id}>
                  {i > 0 ? <Separator /> : null}
                  <div className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <AppGlyph appId={install.provider} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        {install.accountLabel}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {!isCalendarApp
                          ? app?.kinds
                              .map((k) => KIND_LABEL[k] ?? k)
                              .join(" · ")
                          : isFeed
                            ? install.calendars[0]?.externalCalendarId
                            : `${install.calendars.length} ${
                                install.calendars.length === 1
                                  ? "calendar"
                                  : "calendars"
                              }`}
                        {install.calendars[0]?.lastSyncedAt
                          ? ` · synced ${timeAgo(install.calendars[0].lastSyncedAt)}`
                          : ""}
                      </p>
                    </div>
                    {install.status !== "active" ? (
                      <Badge variant="secondary">{install.status}</Badge>
                    ) : null}
                    {install.status === "revoked" && !isFeed ? (
                      <Button size="sm" variant="outline" onClick={startLink}>
                        Reconnect
                      </Button>
                    ) : isCalendarApp ? (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          aria-label={`Sync ${install.accountLabel} now`}
                          disabled={busy === install.id}
                          onClick={() => syncNow(install.id)}
                        >
                          {busy === install.id ? <Spinner /> : <RefreshCw />}
                          {isFeed ? "Refresh" : "Sync now"}
                        </Button>
                        {!isFeed ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy !== null}
                            onClick={() =>
                              install.accountId &&
                              void openPicker(install.accountId)
                            }
                          >
                            Edit calendars
                          </Button>
                        ) : null}
                      </>
                    ) : null}
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-muted-foreground hover:text-destructive-foreground"
                      disabled={busy === install.id}
                      onClick={() => disconnect(install.id)}
                    >
                      {isFeed ? "Remove" : "Disconnect"}
                    </Button>
                    {app && app.kinds.length > 1 && install.status !== "revoked" ? (
                      <div className="flex w-full items-center gap-4 pl-11">
                        {app.kinds.map((kind) => (
                          <Label
                            key={kind}
                            className="flex items-center gap-1.5 text-xs text-muted-foreground"
                          >
                            <Checkbox
                              checked={
                                install.enabledKinds === null ||
                                install.enabledKinds.includes(kind)
                              }
                              disabled={busy === install.id}
                              onCheckedChange={(checked) =>
                                toggleKind(install, kind, checked === true)
                              }
                            />
                            {KIND_LABEL[kind] ?? kind}
                          </Label>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}

            {pickerAccount ? (
              <>
                {connections.length > 0 ? <Separator /> : null}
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

            {/* the directory */}
            {!pickerAccount ? (
              <>
                {connections.length > 0 ? <Separator /> : null}
                <div className="grid gap-3 p-4 sm:grid-cols-2">
                  {catalog
                    .filter((app) => app.id !== "google" || googleEnabled)
                    .map((app) => (
                      <div
                        key={app.id}
                        className="flex flex-col gap-2.5 rounded-lg border bg-background/40 p-3 dark:bg-input/16"
                      >
                        <div className="flex items-start gap-2.5">
                          <AppGlyph appId={app.id} />
                          <div className="min-w-0 flex-1">
                            <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                              {app.name}
                              {connections.filter((c) => c.provider === app.id)
                                .length > 0 ? (
                                <span className="text-[11px] font-normal text-muted-foreground">
                                  {connections.filter((c) => c.provider === app.id).length}{" "}
                                  connected
                                </span>
                              ) : null}
                            </p>
                            <div className="mt-1 flex flex-wrap gap-1">
                              {app.kinds.map((kind) => (
                                <Badge key={kind} variant="secondary">
                                  {KIND_LABEL[kind] ?? kind}
                                </Badge>
                              ))}
                            </div>
                          </div>
                        </div>
                        <p className="flex-1 text-xs text-muted-foreground">
                          {app.description}
                        </p>

                        {app.auth === "oauth" ? (
                          <div className="flex flex-col items-start gap-2">
                            <Button size="sm" onClick={startAdd}>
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

                        {app.auth === "apiKey" ? (
                          <form
                            className="flex flex-col gap-2"
                            onSubmit={(e) => {
                              e.preventDefault();
                              void installApiKey(app);
                            }}
                          >
                            {(app.authFields ?? []).map((field) => (
                              <Input
                                key={field.key}
                                name={`${app.id}-${field.key}`}
                                type={field.secret ? "password" : "text"}
                                autoComplete="off"
                                placeholder={field.label}
                                aria-label={`${app.name} ${field.label}`}
                                value={apiKeyValues[`${app.id}:${field.key}`] ?? ""}
                                onChange={(e) =>
                                  setApiKeyValues((prev) => ({
                                    ...prev,
                                    [`${app.id}:${field.key}`]: e.target.value,
                                  }))
                                }
                              />
                            ))}
                            <div className="flex items-center gap-2">
                              <Button
                                type="submit"
                                size="sm"
                                disabled={
                                  busy === `install-${app.id}` ||
                                  (app.authFields ?? []).some(
                                    (f) =>
                                      !(
                                        apiKeyValues[`${app.id}:${f.key}`] ?? ""
                                      ).trim(),
                                  )
                                }
                              >
                                {busy === `install-${app.id}` ? (
                                  <Spinner />
                                ) : (
                                  `Connect ${app.name}`
                                )}
                              </Button>
                            </div>
                            {app.authHelp ? (
                              <p className="text-xs text-muted-foreground">
                                {app.authHelp}
                              </p>
                            ) : null}
                          </form>
                        ) : null}

                        {app.auth === "url" ? (
                          <form
                            className="flex flex-col gap-2"
                            onSubmit={(e) => {
                              e.preventDefault();
                              void subscribeFeed();
                            }}
                          >
                            <Input
                              name="feed-url"
                              type="url"
                              inputMode="url"
                              placeholder="https://… or webcal://… URL"
                              aria-label="Calendar feed URL"
                              value={feedUrl}
                              onChange={(e) => setFeedUrl(e.target.value)}
                            />
                            <div className="flex gap-2">
                              <Input
                                name="feed-name"
                                placeholder="Name (optional)"
                                aria-label="Feed name"
                                className="min-w-0 flex-1"
                                value={feedName}
                                onChange={(e) => setFeedName(e.target.value)}
                              />
                              <Button
                                type="submit"
                                size="sm"
                                disabled={busy === "feed" || !feedUrl.trim()}
                              >
                                {busy === "feed" ? <Spinner /> : "Subscribe"}
                              </Button>
                            </div>
                          </form>
                        ) : null}
                      </div>
                    ))}
                </div>
              </>
            ) : null}
          </div>
        </Section>
          </TabsPanel>

          <TabsPanel value="preferences">
            <PreferencesPanel value={preferences} onError={fail} />
          </TabsPanel>

          <TabsPanel value="developer">
            <Section
              title="shadcn registry"
              description="kloq blocks installed straight into your codebase — the Pro ones authenticate with this token."
            >
              <RegistryTokenPanel {...registry} />
            </Section>
          </TabsPanel>
        </Tabs>

        {upgradeDialog}
      </main>
    </ToastProvider>
  );
}

const KIND_LABEL: Record<string, string> = {
  calendar: "Calendar",
  contacts: "Contacts",
  notes: "Notes",
  conferencing: "Meetings",
  scheduling: "Scheduling",
  tasks: "Tasks",
};

function timeAgo(iso: string): string {
  const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 90) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 36) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}
