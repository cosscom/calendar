"use client";

/**
 * The Google-connect surface: list connections (status, sync now, reconnect,
 * disconnect) and the two-step connect flow — `linkSocial` with calendar
 * scopes, then a calendar picker for the freshly linked account. Returning
 * from OAuth lands on `/calendar?connected=google`, which auto-opens the
 * picker for the account that has no connection yet.
 */

import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarSync } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogHeader,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { toastManager } from "@/components/ui/toast";
import { authClient } from "@/lib/auth-client";

import {
  connectCalendarsAction,
  disconnectConnectionAction,
  listConnectableCalendarsAction,
  listConnectionsAction,
  listGoogleAccountsAction,
  syncNowAction,
  type ConnectableCalendarDTO,
  type ConnectionDTO,
} from "./connections-actions";
import { setDefaultCalendarAction } from "../welcome/actions";
import { Radio, RadioGroup } from "@/components/ui/radio-group";

const CALENDAR_SCOPES = [
  "https://www.googleapis.com/auth/calendar.readonly",
  // Requested now so milestone 4 (outbound) needs no re-consent.
  "https://www.googleapis.com/auth/calendar.events",
];

export function ConnectionsDialog({ googleEnabled }: { googleEnabled: boolean }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [open, setOpen] = useState(false);
  const [connections, setConnections] = useState<ConnectionDTO[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  /* picker state: the account being connected + its calendars */
  const [pickerAccount, setPickerAccount] = useState<string | null>(null);
  const [pickerCalendars, setPickerCalendars] = useState<
    ConnectableCalendarDTO[] | null
  >(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  /* post-connect: offer moving the default into a mirrored calendar */
  const [defaultChoices, setDefaultChoices] = useState<
    Array<{ calendarId: string; label: string }> | null
  >(null);
  const [defaultChoice, setDefaultChoice] = useState<string>("keep");

  const refresh = useCallback(async () => {
    const result = await listConnectionsAction();
    if (result.ok) setConnections(result.data);
  }, []);

  const handleOpenChange = useCallback(
    (next: boolean) => {
      setOpen(next);
      if (next) void refresh();
      else setDefaultChoices(null);
    },
    [refresh],
  );

  const openPicker = useCallback(async (accountId: string) => {
    setPickerAccount(accountId);
    setPickerCalendars(null);
    const result = await listConnectableCalendarsAction(accountId);
    if (!result.ok) {
      toastManager.add({
        title: "Couldn't list calendars",
        description: result.error.message,
      });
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
  }, []);

  /* Returning from OAuth: open the picker for the account just linked. */
  useEffect(() => {
    if (searchParams.get("connected") !== "google") return;
    router.replace("/calendar", { scroll: false });
    void listGoogleAccountsAction().then((result) => {
      if (!result.ok) return;
      const fresh =
        result.data.find((a) => a.connectionId === null) ?? result.data.at(-1);
      if (!fresh) return;
      setOpen(true);
      void refresh();
      void openPicker(fresh.id);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once per ?connected
  }, [searchParams]);

  const startLink = useCallback(async () => {
    const { error } = await authClient.linkSocial({
      provider: "google",
      callbackURL: "/calendar?connected=google",
      scopes: CALENDAR_SCOPES,
    });
    if (error) {
      toastManager.add({
        title: "Couldn't start Google connect",
        description: error.message ?? "Please try again.",
      });
    }
  }, []);

  const confirmSelection = useCallback(async () => {
    if (!pickerAccount || !pickerCalendars) return;
    setBusy("connect");
    const selections = pickerCalendars
      .filter((c) => selected.has(c.externalId))
      .map((c) => ({ externalId: c.externalId, name: c.name }));
    const result = await connectCalendarsAction(pickerAccount, selections);
    setBusy(null);
    if (!result.ok) {
      toastManager.add({
        title: "Couldn't connect",
        description: result.error.message,
      });
      return;
    }
    setPickerAccount(null);
    setPickerCalendars(null);
    toastManager.add({ title: "Google Calendar connected" });
    await refresh();
    router.refresh();

    // New events land in the DEFAULT calendar, and only mirrored calendars
    // push to Google — so offer moving the default now, like onboarding does.
    const connections = await listConnectionsAction();
    const mirrored = connections.ok
      ? (connections.data
          .find((c) => c.id === result.data.connectionId)
          ?.calendars.map((cc) => ({
            calendarId: cc.calendarId,
            label:
              selections.find((s) => s.externalId === cc.externalCalendarId)
                ?.name ?? cc.externalCalendarId,
          })) ?? [])
      : [];
    if (mirrored.length > 0) {
      setDefaultChoice("keep");
      setDefaultChoices(mirrored);
    }
  }, [pickerAccount, pickerCalendars, selected, refresh, router]);

  const confirmDefault = useCallback(async () => {
    if (defaultChoice !== "keep") {
      const result = await setDefaultCalendarAction(defaultChoice);
      if (!result.ok) {
        toastManager.add({
          title: "Couldn't set the default calendar",
          description: result.error.message,
        });
        return;
      }
      router.refresh();
    }
    setDefaultChoices(null);
  }, [defaultChoice, router]);

  const syncNow = useCallback(
    async (connectionId: string) => {
      setBusy(connectionId);
      const result = await syncNowAction(connectionId);
      setBusy(null);
      if (!result.ok) {
        toastManager.add({ title: "Sync failed", description: result.error.message });
        return;
      }
      toastManager.add({ title: "Synced" });
      await refresh();
      router.refresh();
    },
    [refresh, router],
  );

  const disconnect = useCallback(
    async (connectionId: string) => {
      setBusy(connectionId);
      const result = await disconnectConnectionAction(connectionId);
      setBusy(null);
      if (!result.ok) {
        toastManager.add({
          title: "Couldn't disconnect",
          description: result.error.message,
        });
        return;
      }
      await refresh();
      router.refresh();
    },
    [refresh, router],
  );

  if (!googleEnabled) return null;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger
        render={
          <Button variant="ghost" size="icon-sm" aria-label="Calendar connections" />
        }
      >
        <CalendarSync />
      </DialogTrigger>
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>Calendar connections</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-4 px-6 pb-6">
          {defaultChoices ? (
            <>
              <p className="text-sm font-medium">Where should new events go?</p>
              <p className="text-sm text-muted-foreground">
                Only events in a Google calendar sync to Google. Your current
                default is the kloq calendar, which stays local.
              </p>
              <RadioGroup
                aria-label="Default calendar"
                value={defaultChoice}
                onValueChange={(v) => setDefaultChoice(String(v))}
              >
                <Label className="flex items-center gap-2">
                  <Radio value="keep" />
                  <span className="text-sm">Keep the kloq calendar (local only)</span>
                </Label>
                {defaultChoices.map((c) => (
                  <Label key={c.calendarId} className="flex items-center gap-2">
                    <Radio value={c.calendarId} />
                    <span className="truncate text-sm">{c.label}</span>
                    <Badge variant="secondary">Google</Badge>
                  </Label>
                ))}
              </RadioGroup>
              <Button onClick={confirmDefault}>Done</Button>
            </>
          ) : pickerAccount ? (
            <PickerStep
              calendars={pickerCalendars}
              selected={selected}
              onToggle={(id, checked) =>
                setSelected((prev) => {
                  const next = new Set(prev);
                  if (checked) next.add(id);
                  else next.delete(id);
                  return next;
                })
              }
              busy={busy === "connect"}
              onCancel={() => {
                setPickerAccount(null);
                setPickerCalendars(null);
              }}
              onConfirm={confirmSelection}
            />
          ) : (
            <>
              {connections === null ? (
                <Spinner className="mx-auto" />
              ) : connections.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No calendars connected. kloq works standalone — connecting
                  Google mirrors those events here.
                </p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {connections.map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{c.accountLabel}</p>
                        <p className="text-xs text-muted-foreground">
                          {c.calendars.length}{" "}
                          {c.calendars.length === 1 ? "calendar" : "calendars"}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {c.status !== "active" && (
                          <Badge variant="secondary">{c.status}</Badge>
                        )}
                        {c.status === "revoked" ? (
                          <Button size="sm" variant="outline" onClick={startLink}>
                            Reconnect
                          </Button>
                        ) : (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy === c.id}
                              onClick={() => syncNow(c.id)}
                            >
                              {busy === c.id ? <Spinner /> : "Sync now"}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy === c.id}
                              onClick={() => openPicker(c.accountId)}
                            >
                              Edit calendars
                            </Button>
                          </>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy === c.id}
                          onClick={() => disconnect(c.id)}
                        >
                          Disconnect
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <Button onClick={startLink}>Connect Google Calendar</Button>
            </>
          )}
        </div>
      </DialogPopup>
    </Dialog>
  );
}

function PickerStep({
  calendars,
  selected,
  onToggle,
  busy,
  onCancel,
  onConfirm,
}: {
  calendars: ConnectableCalendarDTO[] | null;
  selected: Set<string>;
  onToggle: (id: string, checked: boolean) => void;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  if (calendars === null) return <Spinner className="mx-auto" />;

  return (
    <>
      <p className="text-sm text-muted-foreground">
        Choose which calendars to mirror into kloq.
      </p>
      <ul className="flex max-h-64 flex-col gap-2 overflow-y-auto">
        {calendars.map((c) => (
          <li key={c.externalId}>
            <Label className="flex items-center gap-2">
              <Checkbox
                checked={selected.has(c.externalId)}
                onCheckedChange={(checked) =>
                  onToggle(c.externalId, checked === true)
                }
              />
              <span className="truncate text-sm">{c.name}</span>
              {c.isPrimary && <Badge variant="secondary">Primary</Badge>}
            </Label>
          </li>
        ))}
      </ul>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button onClick={onConfirm} disabled={busy || selected.size === 0}>
          {busy ? <Spinner /> : "Connect"}
        </Button>
      </div>
    </>
  );
}
