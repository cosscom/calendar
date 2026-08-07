import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import {
  Calendar,
  CalendarCheck,
  FileText,
  Mail,
  RefreshCw,
  Video,
} from "lucide-react";
import { getSession } from "@/server/identity";
import { Button } from "@/components/ui/button";
import { SiteHeader, SiteFooter } from "@/components/landing/site-chrome";
import { MiniEvent } from "@/components/landing/mini-event";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "kloq — integrations",
  description:
    "Google Calendar and Meet, Cal.com, Zoom, and Outlook — the tools on kloq's invite list, and where each RSVP stands.",
};

/* roadmap status, in RSVP language */
type Rsvp = "accepted" | "tentative" | "invited";

const RSVP_STYLES: Record<Rsvp, string> = {
  accepted:
    "bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/16 dark:text-emerald-300",
  tentative:
    "bg-amber-500/12 text-amber-700 dark:bg-amber-400/16 dark:text-amber-300",
  invited: "border border-dashed border-muted-foreground/40 text-muted-foreground",
};

const RSVP_LABELS: Record<Rsvp, string> = {
  accepted: "Accepted — being built now",
  tentative: "Tentative — next up",
  invited: "Invited — on the list",
};

function Stage({ children }: { children: ReactNode }) {
  return (
    <div
      aria-hidden
      className="relative h-28 overflow-hidden rounded-lg border bg-background"
    >
      <div className="absolute inset-x-0 top-9 border-t" />
      <div className="absolute inset-x-0 top-19 border-t" />
      {children}
    </div>
  );
}

function GoogleStage() {
  return (
    <Stage>
      <MiniEvent
        color="blue"
        title="Design review"
        time="Joins with Google Meet"
        className="absolute left-10 right-10 top-6 h-11"
      />
      <span className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full border bg-card px-2.5 py-1 text-[10px] font-medium text-muted-foreground shadow-xs">
        <RefreshCw aria-hidden className="size-3" />
        Synced · just now
      </span>
    </Stage>
  );
}

function CalStage() {
  return (
    <Stage>
      <div className="absolute left-10 right-10 top-6 h-11 rounded-md border border-dashed border-muted-foreground/40" />
      <MiniEvent
        color="violet"
        title="Intro call"
        time="Booked via Cal.com"
        className="absolute left-10 right-10 top-6 h-11 motion-safe:group-hover:animate-demo-pop"
      />
    </Stage>
  );
}

function ZoomStage() {
  return (
    <Stage>
      <MiniEvent
        color="sky"
        title="Standup"
        time="9 AM – 9:30 AM"
        className="absolute left-10 right-10 top-6 h-11"
      />
      <span className="absolute bottom-3 right-3 rounded-md bg-primary px-2.5 py-1 text-[10px] font-medium text-primary-foreground shadow-xs">
        Join Zoom
      </span>
    </Stage>
  );
}

function OutlookStage() {
  return (
    <Stage>
      <MiniEvent
        color="amber"
        title="Board meeting"
        time="From Microsoft 365"
        className="absolute left-10 right-10 top-6 h-11"
      />
      <span className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full border bg-card px-2.5 py-1 text-[10px] font-medium text-muted-foreground shadow-xs">
        Outlook · both ways
      </span>
    </Stage>
  );
}

const INTEGRATIONS: {
  icon: typeof Calendar;
  name: string;
  rsvp: Rsvp;
  body: string;
  stage: ReactNode;
}[] = [
  {
    icon: Calendar,
    name: "Google Calendar & Meet",
    rsvp: "accepted",
    body: "Two-way sync with your Google calendars, honestly optimistic — changes land instantly and own it if Google declines. Meet links ride along on every event.",
    stage: <GoogleStage />,
  },
  {
    icon: CalendarCheck,
    name: "Cal.com",
    rsvp: "tentative",
    body: "Bookings land on your kloq calendar the moment they're made — with the attendee, the notes, and the link already on the block.",
    stage: <CalStage />,
  },
  {
    icon: Video,
    name: "Zoom",
    rsvp: "tentative",
    body: "A call link created when the event is, and a Join button that shows up exactly when you need it — not buried in a description.",
    stage: <ZoomStage />,
  },
  {
    icon: Mail,
    name: "Outlook",
    rsvp: "invited",
    body: "Microsoft 365 calendars, synced with the same spring-loaded honesty. The enterprise deserves nice things too.",
    stage: <OutlookStage />,
  },
];

const CITIES: { name: string; time: string; offset: string }[] = [
  { name: "San Francisco", time: "4:04 AM", offset: "UTC−7" },
  { name: "New York", time: "7:04 AM", offset: "UTC−4" },
  { name: "London", time: "12:04 PM", offset: "UTC+1" },
  { name: "Berlin", time: "1:04 PM", offset: "UTC+2" },
  { name: "Tokyo", time: "8:04 PM", offset: "UTC+9" },
  { name: "Sydney", time: "9:04 PM", offset: "UTC+10" },
];

export default async function IntegrationsPage() {
  const session = await getSession();
  const signedIn = session !== null;

  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader signedIn={signedIn} />

      <main className="flex flex-1 flex-col">
        {/* Hero */}
        <section className="pt-16 sm:pt-24">
          <div className="mx-auto flex max-w-3xl flex-col items-center px-6 text-center">
            <p className="landing-rise rounded-full border bg-card px-3 py-1 text-sm text-muted-foreground shadow-xs">
              Integrations
            </p>
            <h1 className="landing-rise mt-6 font-heading text-5xl font-semibold tracking-tight text-balance [animation-delay:80ms] sm:text-6xl">
              Your tools, on the invite list.
            </h1>
            <p className="landing-rise mt-6 max-w-xl text-pretty text-lg text-muted-foreground [animation-delay:160ms]">
              kloq wants to be where your time already lives. Here&apos;s who
              we&apos;ve invited, and where each RSVP stands.
            </p>
          </div>
        </section>

        {/* Integration cards */}
        <section className="pt-14">
          <div className="mx-auto max-w-6xl px-6">
            <ul role="list" className="landing-rise grid gap-6 [animation-delay:240ms] sm:grid-cols-2">
              {INTEGRATIONS.map(({ icon: Icon, name, rsvp, body, stage }) => (
                <li
                  key={name}
                  className="group rounded-xl border bg-card p-4 shadow-xs transition duration-300 hover:shadow-md motion-safe:hover:-translate-y-0.5"
                >
                  {stage}
                  <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 px-2">
                    <span className="flex size-8 items-center justify-center rounded-lg border bg-muted/40">
                      <Icon aria-hidden className="size-4 text-foreground" />
                    </span>
                    <h2 className="font-medium">{name}</h2>
                    <span
                      className={cn(
                        "ml-auto rounded-full px-2.5 py-0.5 text-xs font-medium",
                        RSVP_STYLES[rsvp],
                      )}
                    >
                      {RSVP_LABELS[rsvp].split(" — ")[0]}
                    </span>
                  </div>
                  <p className="mt-2.5 px-2 pb-2 text-pretty text-base text-muted-foreground sm:text-sm">
                    {body}
                  </p>
                </li>
              ))}
            </ul>
            <p className="mt-6 text-base text-muted-foreground sm:text-sm">
              RSVP key: {RSVP_LABELS.accepted} · {RSVP_LABELS.tentative} ·{" "}
              {RSVP_LABELS.invited}.
            </p>
          </div>
        </section>

        {/* Contacts + meeting notes */}
        <section className="pt-24 sm:pt-32">
          <div className="mx-auto grid max-w-6xl items-center gap-6 px-6 lg:grid-cols-2 lg:gap-16">
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="max-w-[20ch] font-heading text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
                  Meet contacts.
                </h2>
                <span
                  className={cn(
                    "rounded-full px-2.5 py-0.5 text-xs font-medium",
                    RSVP_STYLES.tentative,
                  )}
                >
                  Tentative
                </span>
              </div>
              <p className="mt-4 max-w-xl text-pretty text-lg text-muted-foreground">
                A calendar knows who you actually spend time with. Contacts
                turns that into a page per person — every meeting you&apos;ve
                shared, the next one coming, and your notes from Granola or
                wherever you take them, imported and pinned to the meeting
                they came from.
              </p>
              <ul role="list" className="mt-6 flex flex-col gap-3 text-muted-foreground">
                {[
                  "Every meeting with a person, in one timeline",
                  "Notes imported from Granola and other note apps",
                  "The next shared block, one glance away",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <span
                      aria-hidden
                      className="mt-2.5 size-1.5 shrink-0 rounded-full bg-foreground/60"
                    />
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <div aria-hidden className="rounded-2xl border bg-card p-5 shadow-lg">
              <div className="flex items-center gap-3">
                <span className="flex size-10 items-center justify-center rounded-full bg-foreground text-sm font-semibold text-background">
                  SP
                </span>
                <div className="min-w-0">
                  <p className="truncate font-medium">Sam Peters</p>
                  <p className="truncate text-sm text-muted-foreground">
                    Acme · Lisbon · UTC+1
                  </p>
                </div>
                <span className="ml-auto rounded-full border bg-muted/40 px-2.5 py-0.5 text-xs text-muted-foreground">
                  12 meetings
                </span>
              </div>

              <p className="mt-5 text-xs font-medium text-muted-foreground">
                Notes
              </p>
              <ul role="list" className="mt-2 flex flex-col gap-2">
                {[
                  ["Pricing debrief", "imported from Granola"],
                  ["Q3 planning", "imported from Apple Notes"],
                ].map(([title, source]) => (
                  <li
                    key={title}
                    className="flex items-center gap-2.5 rounded-lg border bg-background px-3 py-2"
                  >
                    <FileText
                      aria-hidden
                      className="size-4 shrink-0 text-muted-foreground"
                    />
                    <span className="truncate text-sm font-medium">{title}</span>
                    <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                      {source}
                    </span>
                  </li>
                ))}
              </ul>

              <p className="mt-5 text-xs font-medium text-muted-foreground">
                Next up
              </p>
              <div className="relative mt-2 h-14">
                <MiniEvent
                  color="violet"
                  title="1:1 with Sam"
                  time="Tuesday · 9:30 AM – 10 AM"
                  className="absolute inset-0"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Timezone map */}
        <section className="py-24 sm:py-32">
          <div className="mx-auto max-w-6xl px-6">
            <h2 className="max-w-[20ch] font-heading text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
              And one integration with the planet.
            </h2>
            <p className="mt-4 max-w-xl text-pretty text-lg text-muted-foreground">
              Timezones aren&apos;t a plugin — they&apos;re the substrate.
              Every event is stored as an absolute instant, so your 9 AM is
              their 5 PM without anyone doing arithmetic.
            </p>

            <div className="relative mt-12 overflow-hidden rounded-2xl border bg-card shadow-xs">
              <div className="grid grid-cols-3 sm:grid-cols-6">
                {CITIES.map((c, i) => (
                  <div
                    key={c.name}
                    className={cn(
                      "flex flex-col gap-1 border-dashed px-4 pt-6 pb-14 max-sm:border-b sm:pt-8",
                      i > 0 && "border-l",
                      i >= 3 && "max-sm:border-b-0",
                    )}
                  >
                    <span className="truncate text-xs font-medium text-muted-foreground">
                      {c.name}
                    </span>
                    <span className="font-heading text-xl font-semibold tabular-nums tracking-tight sm:text-2xl">
                      {c.time}
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      {c.offset}
                    </span>
                  </div>
                ))}
              </div>
              <div aria-hidden className="absolute inset-x-0 bottom-6">
                <div className="h-px bg-red-500" />
                <div className="absolute left-4 top-1/2 size-1.5 -translate-y-1/2 rounded-full bg-red-500" />
                <span className="absolute right-4 -top-1.5 -translate-y-full text-[9px] font-semibold text-red-500">
                  now — the same everywhere
                </span>
              </div>
            </div>
            <p className="mt-4 text-base text-muted-foreground sm:text-sm">
              Pictured: 4:04, somewhere. It&apos;s always 4:04 somewhere.
            </p>
          </div>
        </section>

        {/* CTA */}
        <section className="border-t bg-muted/30 py-24 sm:py-32">
          <div className="mx-auto flex max-w-6xl flex-col items-center px-6 text-center">
            <h2 className="landing-reveal font-heading text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
              Missing one? Send an invite.
            </h2>
            <p className="landing-reveal mt-4 max-w-md text-pretty text-lg text-muted-foreground">
              The RSVP list above is a plan, not a promise ranking. Tell us
              what your calendar can&apos;t live without.
            </p>
            <div className="landing-reveal mt-8 flex items-center gap-3">
              {signedIn ? (
                <Button render={<Link href="/calendar" />}>Open my calendar</Button>
              ) : (
                <Button render={<Link href="/sign-up" />}>Get started</Button>
              )}
              <Button
                variant="outline"
                render={
                  <a
                    href="https://github.com/sean-brydon/chrono/issues"
                    target="_blank"
                    rel="noreferrer"
                  />
                }
              >
                Request an integration
              </Button>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
