"use client";

/**
 * The onboarding steps: connect Google (or skip) → pick calendars to mirror →
 * choose where new events land. Returning from OAuth lands back here with
 * `?connected=google`, which jumps straight to the picker.
 */

import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Radio, RadioGroup } from "@/components/ui/radio-group";
import { Spinner } from "@/components/ui/spinner";
import { KloqWordmark } from "@/components/kloq-wordmark";
import { authClient } from "@/lib/auth-client";

import {
  connectCalendarsAction,
  listConnectableCalendarsAction,
  listConnectionsAction,
  listGoogleAccountsAction,
  type ConnectableCalendarDTO,
} from "../calendar/connections-actions";
import { completeOnboardingAction, setDefaultCalendarAction } from "./actions";

const CALENDAR_SCOPES = [
  "https://www.googleapis.com/auth/calendar.readonly",
  "https://www.googleapis.com/auth/calendar.events",
];

type Step =
  | { name: "start" }
  | { name: "picker"; accountId: string; calendars: ConnectableCalendarDTO[] | null }
  | { name: "default"; choices: Array<{ calendarId: string; label: string }> };

export function WelcomeClient({
  name,
  primaryCalendarId,
  googleEnabled,
}: {
  name: string;
  primaryCalendarId: string;
  googleEnabled: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [step, setStep] = useState<Step>({ name: "start" });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [defaultChoice, setDefaultChoice] = useState(primaryCalendarId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const finish = useCallback(async () => {
    setBusy(true);
    await completeOnboardingAction();
    router.replace("/calendar");
  }, [router]);

  const startConnect = useCallback(async () => {
    setError(null);
    const { error: linkError } = await authClient.linkSocial({
      provider: "google",
      callbackURL: "/welcome?connected=google",
      scopes: CALENDAR_SCOPES,
    });
    if (linkError) setError(linkError.message ?? "Couldn't start Google connect.");
  }, []);

  /* Back from OAuth: open the picker for the account just linked. */
  useEffect(() => {
    if (searchParams.get("connected") !== "google") return;
    router.replace("/welcome", { scroll: false });
    void (async () => {
      const accounts = await listGoogleAccountsAction();
      if (!accounts.ok) return;
      const fresh =
        accounts.data.find((a) => a.connectionId === null) ?? accounts.data.at(-1);
      if (!fresh) return;

      setStep({ name: "picker", accountId: fresh.id, calendars: null });
      const calendars = await listConnectableCalendarsAction(fresh.id);
      if (!calendars.ok) {
        setError(calendars.error.message);
        setStep({ name: "start" });
        return;
      }
      setSelected(
        new Set(calendars.data.filter((c) => c.isPrimary).map((c) => c.externalId)),
      );
      setStep({ name: "picker", accountId: fresh.id, calendars: calendars.data });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once per ?connected
  }, [searchParams]);

  const confirmPicker = useCallback(async () => {
    if (step.name !== "picker" || !step.calendars) return;
    setBusy(true);
    setError(null);

    const selections = step.calendars
      .filter((c) => selected.has(c.externalId))
      .map((c) => ({ externalId: c.externalId, name: c.name }));
    const connected = await connectCalendarsAction(step.accountId, selections);
    if (!connected.ok) {
      setBusy(false);
      setError(connected.error.message);
      return;
    }

    // Selection names + the connection's externalId→calendarId mapping give
    // the default-calendar choices.
    const connections = await listConnectionsAction();
    const mirrored = connections.ok
      ? (connections.data
          .find((c) => c.id === connected.data.connectionId)
          ?.calendars.map((cc) => ({
            calendarId: cc.calendarId,
            label:
              selections.find((s) => s.externalId === cc.externalCalendarId)
                ?.name ?? cc.externalCalendarId,
          })) ?? [])
      : [];

    setBusy(false);
    setStep({ name: "default", choices: mirrored });
  }, [step, selected]);

  const confirmDefault = useCallback(async () => {
    setBusy(true);
    if (defaultChoice !== primaryCalendarId) {
      const result = await setDefaultCalendarAction(defaultChoice);
      if (!result.ok) {
        setBusy(false);
        setError(result.error.message);
        return;
      }
    }
    await finish();
  }, [defaultChoice, primaryCalendarId, finish]);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-8 px-6 py-12">
      <KloqWordmark className="h-6" />

      {step.name === "start" && (
        <>
          <div className="flex flex-col gap-2">
            <h1 className="font-heading text-2xl font-semibold tracking-tight">
              Welcome, {name.split(" ")[0]}
            </h1>
            <p className="text-sm text-muted-foreground">
              Your calendar is ready. kloq works standalone — connecting Google
              mirrors those events here, and you can do it any time later from
              the calendar.
            </p>
          </div>
          <div className="flex flex-col gap-3">
            {googleEnabled && (
              <Button onClick={startConnect} disabled={busy}>
                Connect Google Calendar
              </Button>
            )}
            <Button variant={googleEnabled ? "ghost" : "default"} onClick={finish} disabled={busy}>
              {busy ? <Spinner /> : googleEnabled ? "Skip for now" : "Get started"}
            </Button>
          </div>
        </>
      )}

      {step.name === "picker" && (
        <>
          <div className="flex flex-col gap-2">
            <h1 className="font-heading text-2xl font-semibold tracking-tight">
              Choose calendars to mirror
            </h1>
            <p className="text-sm text-muted-foreground">
              These stay in sync from Google. You can change the selection later.
            </p>
          </div>
          {step.calendars === null ? (
            <Spinner className="mx-auto" />
          ) : (
            <ul className="flex max-h-72 flex-col gap-2 overflow-y-auto">
              {step.calendars.map((c) => (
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
                    {c.isPrimary && <Badge variant="secondary">Primary</Badge>}
                  </Label>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-col gap-3">
            <Button
              onClick={confirmPicker}
              disabled={busy || step.calendars === null || selected.size === 0}
            >
              {busy ? <Spinner /> : "Connect and sync"}
            </Button>
            <Button variant="ghost" onClick={finish} disabled={busy}>
              Skip for now
            </Button>
          </div>
        </>
      )}

      {step.name === "default" && (
        <>
          <div className="flex flex-col gap-2">
            <h1 className="font-heading text-2xl font-semibold tracking-tight">
              Where should new events go?
            </h1>
            <p className="text-sm text-muted-foreground">
              Quick-create and drag-create land here unless you pick a calendar.
            </p>
          </div>
          <RadioGroup
            aria-label="Default calendar"
            value={defaultChoice}
            onValueChange={(v) => setDefaultChoice(String(v))}
          >
            <Label className="flex items-center gap-2">
              <Radio value={primaryCalendarId} />
              <span className="text-sm">kloq Calendar</span>
            </Label>
            {step.choices.map((c) => (
              <Label key={c.calendarId} className="flex items-center gap-2">
                <Radio value={c.calendarId} />
                <span className="truncate text-sm">{c.label}</span>
                <Badge variant="secondary">Google</Badge>
              </Label>
            ))}
          </RadioGroup>
          <Button onClick={confirmDefault} disabled={busy}>
            {busy ? <Spinner /> : "Finish"}
          </Button>
        </>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}
    </main>
  );
}
