"use client";

/**
 * The onboarding steps: connect Google (or skip) → pick calendars to mirror →
 * choose where new events land → the set-up screen (notes import, invite).
 * Returning from OAuth lands back here with `?connected=google`, which jumps
 * straight to the picker. The right-hand preview reacts to every choice.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, Copy } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Radio, RadioGroup } from "@/components/ui/radio-group";
import { Spinner } from "@/components/ui/spinner";
import { KloqWordmark } from "@/components/kloq-wordmark";
import type { MiniEventColor } from "@/components/landing/mini-event";
import { authClient } from "@/lib/auth-client";
import { linkErrorMessage } from "../link-error";
import { cn } from "@/lib/utils";

import {
  connectCalendarsAction,
  listConnectableCalendarsAction,
  listConnectionsAction,
  listGoogleAccountsAction,
  type ConnectableCalendarDTO,
} from "../calendar/connections-actions";
import { importNotesAction } from "../people-actions";
import { completeOnboardingAction, setDefaultCalendarAction } from "./actions";
import { WelcomePreview } from "./preview";

const CALENDAR_SCOPES = [
  "https://www.googleapis.com/auth/calendar.readonly",
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/contacts.readonly",
];

/** Mirrors the connect use case's palette rotation. */
const MIRROR_COLORS: MiniEventColor[] = ["blue", "violet", "emerald", "amber", "rose"];

type Step =
  | { name: "start" }
  | { name: "picker"; accountId: string; calendars: ConnectableCalendarDTO[] | null }
  | { name: "default"; choices: Array<{ calendarId: string; label: string }> }
  | { name: "done"; connected: boolean };

const STEP_INDEX: Record<Step["name"], number> = {
  start: 0,
  picker: 1,
  default: 2,
  done: 3,
};

export function WelcomeClient({
  name,
  primaryCalendarId,
  googleEnabled,
  contactsEnabled,
  showProHint,
}: {
  name: string;
  primaryCalendarId: string;
  googleEnabled: boolean;
  contactsEnabled: boolean;
  showProHint: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [step, setStep] = useState<Step>({ name: "start" });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [defaultChoice, setDefaultChoice] = useState(primaryCalendarId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [importedNotes, setImportedNotes] = useState<string[]>([]);
  const [importSummary, setImportSummary] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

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
      errorCallbackURL: "/welcome",
      scopes: CALENDAR_SCOPES,
    });
    if (linkError) setError(linkError.message ?? "Couldn't start Google connect.");
  }, []);

  /* Back from a failed OAuth link: surface Better Auth's code readably. */
  useEffect(() => {
    const code = searchParams.get("error");
    if (!code) return;
    router.replace("/welcome", { scroll: false });
    void Promise.resolve().then(() => setError(linkErrorMessage(code)));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once per ?error
  }, [searchParams]);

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
    if (step.name !== "default") return;
    setBusy(true);
    if (defaultChoice !== primaryCalendarId) {
      const result = await setDefaultCalendarAction(defaultChoice);
      if (!result.ok) {
        setBusy(false);
        setError(result.error.message);
        return;
      }
    }
    setBusy(false);
    setStep({ name: "done", connected: true });
  }, [step, defaultChoice, primaryCalendarId]);

  const importFiles = useCallback(async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    setBusy(true);
    setError(null);
    const files = await Promise.all(
      [...list].map(async (f) => ({ filename: f.name, content: await f.text() })),
    );
    const result = await importNotesAction(files);
    setBusy(false);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    setImportedNotes((prev) => [
      ...prev,
      ...files.map((f) => f.filename.replace(/\.(md|txt)$/i, "")),
    ]);
    const { imported, attached, duplicates } = result.data;
    setImportSummary(
      `${imported} imported · ${attached} attached · ${duplicates} duplicate${duplicates === 1 ? "" : "s"}.`,
    );
  }, []);

  const copyInvite = useCallback(async () => {
    await navigator.clipboard.writeText("https://kloq.dev");
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, []);

  /* preview state */
  const mirroredColors: MiniEventColor[] =
    step.name === "picker" && step.calendars
      ? step.calendars
          .filter((c) => selected.has(c.externalId))
          .slice(0, 4)
          .map((_, i) => MIRROR_COLORS[i % MIRROR_COLORS.length])
      : step.name === "default" || (step.name === "done" && step.connected)
        ? Array.from(
            { length: Math.min(step.name === "default" ? step.choices.length : 2, 4) },
            (_, i) => MIRROR_COLORS[i % MIRROR_COLORS.length],
          )
        : [];

  const ghostColor: MiniEventColor | null =
    step.name === "default"
      ? defaultChoice === primaryCalendarId
        ? "blue"
        : MIRROR_COLORS[
            Math.min(
              step.choices.findIndex((c) => c.calendarId === defaultChoice),
              MIRROR_COLORS.length - 1,
            )
          ] ?? "blue"
      : null;

  const caption =
    step.name === "start"
      ? "Your week, ready when you are."
      : step.name === "picker"
        ? selected.size === 0
          ? "Pick a calendar and watch it land."
          : `${selected.size} calendar${selected.size === 1 ? "" : "s"} will mirror here.`
        : step.name === "default"
          ? "New events land in the tinted slot."
          : importedNotes.length > 0
            ? "Notes wait in the review tray."
            : "Synced, set, and ticking.";

  return (
    <div className="flex min-h-dvh">
      <div className="flex w-full flex-col px-6 py-8 sm:px-10 lg:w-120 lg:shrink-0">
        <KloqWordmark className="h-5 self-start" />

        <div className="flex flex-1 flex-col justify-center gap-8 py-10">
          <div className="flex gap-1.5" aria-hidden>
            {[0, 1, 2, 3].map((i) => (
              <span
                key={i}
                className={cn(
                  "h-1 w-6 rounded-full transition-colors duration-300",
                  i <= STEP_INDEX[step.name] ? "bg-foreground" : "bg-border",
                )}
              />
            ))}
          </div>

          <div key={step.name} className="flex flex-col gap-8">
            {step.name === "start" && (
              <>
                <div className="landing-rise flex flex-col gap-2">
                  <h1 className="font-heading text-2xl font-semibold tracking-tight">
                    Welcome, {name.split(" ")[0]}
                  </h1>
                  <p className="text-sm text-muted-foreground">
                    Your calendar is ready. kloq works standalone — connecting
                    Google mirrors those events here, and you can do it any
                    time later from settings.
                  </p>
                </div>
                <div className="landing-rise flex flex-col gap-3 [animation-delay:100ms]">
                  {googleEnabled && (
                    <Button onClick={startConnect} disabled={busy}>
                      Connect Google Calendar
                    </Button>
                  )}
                  <Button
                    variant={googleEnabled ? "ghost" : "default"}
                    onClick={() => setStep({ name: "done", connected: false })}
                    disabled={busy}
                  >
                    {googleEnabled ? "Skip for now" : "Get started"}
                  </Button>
                </div>
              </>
            )}

            {step.name === "picker" && (
              <>
                <div className="landing-rise flex flex-col gap-2">
                  <h1 className="font-heading text-2xl font-semibold tracking-tight">
                    Choose calendars to mirror
                  </h1>
                  <p className="text-sm text-muted-foreground">
                    These stay in sync from Google. You can change the
                    selection later.
                  </p>
                </div>
                {step.calendars === null ? (
                  <Spinner className="mx-auto" />
                ) : (
                  <ul className="landing-rise flex max-h-72 flex-col gap-2 overflow-y-auto [animation-delay:80ms]">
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
                <div className="landing-rise flex flex-col gap-3 [animation-delay:160ms]">
                  <Button
                    onClick={confirmPicker}
                    disabled={busy || step.calendars === null || selected.size === 0}
                  >
                    {busy ? <Spinner /> : "Connect and sync"}
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => setStep({ name: "done", connected: false })}
                    disabled={busy}
                  >
                    Skip for now
                  </Button>
                </div>
              </>
            )}

            {step.name === "default" && (
              <>
                <div className="landing-rise flex flex-col gap-2">
                  <h1 className="font-heading text-2xl font-semibold tracking-tight">
                    Where should new events go?
                  </h1>
                  <p className="text-sm text-muted-foreground">
                    Quick-create and drag-create land here unless you pick a
                    calendar.
                  </p>
                </div>
                <RadioGroup
                  aria-label="Default calendar"
                  className="landing-rise [animation-delay:80ms]"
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
                <Button
                  className="landing-rise [animation-delay:160ms]"
                  onClick={confirmDefault}
                  disabled={busy}
                >
                  {busy ? <Spinner /> : "Continue"}
                </Button>
              </>
            )}

            {step.name === "done" && (
              <>
                <div className="landing-rise flex flex-col gap-2">
                  <h1 className="font-heading text-2xl font-semibold tracking-tight">
                    You&apos;re set, {name.split(" ")[0]}.
                  </h1>
                  <p className="text-sm text-muted-foreground">
                    {step.connected
                      ? "Google is syncing in the background — events show up as they land."
                      : "kloq works standalone. Connect Google any time from settings."}
                  </p>
                </div>

                {contactsEnabled && (
                  <div className="landing-rise flex flex-col gap-2 rounded-xl border p-4 [animation-delay:80ms]">
                    <p className="text-sm font-medium">Bring your meeting notes</p>
                    <p className="text-sm text-muted-foreground">
                      Granola exports, markdown, plain text — they attach to
                      meetings as your calendar fills in.
                    </p>
                    <input
                      ref={fileInput}
                      type="file"
                      accept=".md,.txt"
                      multiple
                      hidden
                      onChange={(e) => {
                        void importFiles(e.target.files);
                        e.target.value = "";
                      }}
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      className="self-start"
                      disabled={busy}
                      onClick={() => fileInput.current?.click()}
                    >
                      {busy ? <Spinner /> : "Choose files"}
                    </Button>
                    {importSummary && (
                      <p className="text-sm text-muted-foreground">{importSummary}</p>
                    )}
                  </div>
                )}

                <div className="landing-rise flex flex-col gap-3 [animation-delay:160ms]">
                  <Button onClick={finish} disabled={busy}>
                    {busy ? <Spinner /> : "Open my calendar"}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={copyInvite}>
                    {copied ? <Check /> : <Copy />}
                    {copied ? "Copied" : "Share kloq with a teammate"}
                  </Button>
                </div>

                {showProHint && (
                  <p className="landing-rise text-sm text-muted-foreground [animation-delay:240ms]">
                    You&apos;re on Free — everything included. Pro exists for
                    more accounts and contacts, whenever you care.
                  </p>
                )}
              </>
            )}
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
      </div>

      <div className="hidden flex-1 items-center justify-center border-l bg-muted/30 p-12 lg:flex">
        <WelcomePreview
          mirroredColors={mirroredColors}
          ghostColor={ghostColor}
          showNow={step.name === "done"}
          notes={importedNotes}
          caption={caption}
        />
      </div>
    </div>
  );
}
