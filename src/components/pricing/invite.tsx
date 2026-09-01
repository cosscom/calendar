"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { CalendarClock, Check, MapPin, Users } from "lucide-react";
import { Kloq, KloqToolbar, attendeeStatus, setAttendeeStatus, type CalEvent } from "kloq";
import { Button } from "@/components/ui/button";
import { CHECKOUT_HREF, PRICE } from "@/components/landing/tiers";
import { localInstant } from "@/lib/local-instant";
import { cn } from "@/lib/utils";
import { useMediaQuery } from "@/hooks/use-media-query";

export const ME = "you@yourteam.dev";
const HOST = "hello@kloq.dev";
const ID = "kloq-source";

let clientNow: Date | null = null;
const noop = () => () => {};
const useNow = () => useSyncExternalStore(noop, () => (clientNow ??= new Date()), () => null);

/** Around here it's always 4:04. */
function invite(now: Date): CalEvent {
  const start = new Date(now);
  start.setHours(16, 4, 0, 0);
  const end = new Date(start);
  end.setMinutes(34);
  return {
    id: ID,
    title: "kloq Source — your copy lands",
    color: "emerald",
    start: localInstant(start),
    end: localInstant(end),
    location: "components/kloq/",
    meetingUrl: new URL(CHECKOUT_HREF, window.location.origin).href,
    description:
      "The whole calendar as files in your repo: engine, views, themes, ⌘K, design mode. One shadcn command, about a minute.",
    attendees: [
      { email: HOST, name: "kloq", status: "accepted" },
      { email: ME, name: "You" },
    ],
  };
}

type Rsvp = "pending" | "accepted" | "tentative" | "declined";

const OUTCOME: Record<Exclude<Rsvp, "pending">, { title: string; body: string; cta: string; href: string }> = {
  accepted: {
    title: "You're in.",
    body: "Checkout takes a minute; the CLI takes another. Then components/kloq/ is yours to edit.",
    cta: "Continue to checkout",
    href: CHECKOUT_HREF,
  },
  tentative: {
    title: "Fair enough.",
    body: "Try the live demo first — drag things around, press ⌥D. The invite keeps.",
    cta: "Open the live demo",
    href: "/demo",
  },
  declined: {
    title: "No hard feelings.",
    body: "npm is free, forever, with every feature. Come back when you want to bend it.",
    cta: "npm install kloq",
    href: "/docs/installation",
  },
};

export function Invite() {
  const now = useNow();
  const [events, setEvents] = useState<CalEvent[] | null>(null);
  const seeded = useMemo(() => (now ? [invite(now)] : null), [now]);
  const list = events ?? seeded;
  const event = list?.find((e) => e.id === ID) ?? null;
  const me = event?.attendees?.find((a) => a.email === ME);
  const rsvp: Rsvp = me ? attendeeStatus(me) : "pending";

  const answer = (status: Exclude<Rsvp, "pending">) => {
    if (!event) return;
    const next = setAttendeeStatus(event.attendees ?? [], ME, status);
    if (next) setEvents([{ ...event, attendees: next }]);
  };

  // desktop: three days with today in the middle; phone: today's day view, so the invite is on screen
  const phone = useMediaQuery("max-sm");
  const anchor = useMemo(() => {
    if (!now) return undefined;
    const d = new Date(now);
    if (!phone) d.setDate(d.getDate() - 1);
    return d;
  }, [now, phone]);

  return (
    <div className="grid divide-y lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:divide-x lg:divide-y-0">
      {/* the invite, on a real calendar — open it, RSVP in the panel, the card follows */}
      <div className="h-[26rem] bg-card [&_[data-craft=edge-scroll]]:overscroll-auto">
        {now && list && (
          <Kloq
            key={phone ? "day" : "3"}
            events={list}
            onEventsChange={setEvents}
            currentUserEmail={ME}
            defaultView={phone ? "day" : 3}
            defaultDate={anchor}
            dayStartHour={14}
            dayEndHour={19}
            persistence={false}
            designMode={false}
          >
            <KloqToolbar />
          </Kloq>
        )}
      </div>

      {/* the invite card — kloq's event-panel anatomy, with the RSVP doing the buying */}
      <div className="flex flex-col p-6 sm:p-8">
        <p className="font-mono text-xs text-muted-foreground">invitation</p>
        <h2 className="mt-2 flex items-start gap-2.5 font-heading text-2xl font-semibold tracking-tight">
          <span aria-hidden className="mt-2 h-5 w-1 shrink-0 rounded-full bg-emerald-500" />
          kloq Source — your copy lands
        </h2>
        <dl className="mt-5 flex flex-col gap-2.5 text-sm">
          <div className="flex items-center gap-2.5">
            <CalendarClock aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <dt className="sr-only">When</dt>
            <dd>
              Today · 4:04 PM – 4:34 PM <span className="text-muted-foreground">· it takes about a minute</span>
            </dd>
          </div>
          <div className="flex items-center gap-2.5">
            <MapPin aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <dt className="sr-only">Where</dt>
            <dd className="font-mono text-[13px]">components/kloq/</dd>
          </div>
          <div className="flex items-start gap-2.5">
            <Users aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <dt className="sr-only">Guests</dt>
            <dd className="flex flex-wrap gap-x-3 gap-y-1">
              <span>
                kloq <span className="text-muted-foreground">· organizer</span>
              </span>
              <span>
                You <span className="text-muted-foreground">· {rsvp}</span>
              </span>
            </dd>
          </div>
        </dl>

        <div className="mt-6 border-t pt-5">
          {rsvp === "pending" ? (
            <>
              <p className="text-sm font-medium">Going?</p>
              <div className="mt-3 grid gap-2" role="group" aria-label="Your RSVP">
                <button
                  type="button"
                  onClick={() => answer("accepted")}
                  className="flex items-center justify-between gap-3 rounded-lg border border-primary bg-primary px-4 py-3 text-left text-primary-foreground shadow-xs transition hover:bg-primary/90"
                >
                  <span className="font-medium">Yes — license the source</span>
                  <span className="font-mono text-xs tabular-nums opacity-80">
                    {PRICE.currency}
                    {PRICE.amount} · {PRICE.cadence} · {PRICE.scope}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => answer("tentative")}
                  className="flex items-center justify-between gap-3 rounded-lg border bg-card px-4 py-3 text-left transition hover:bg-accent/50"
                >
                  <span className="font-medium">Maybe — try the demo first</span>
                  <span className="font-mono text-xs text-muted-foreground">free</span>
                </button>
                <button
                  type="button"
                  onClick={() => answer("declined")}
                  className="flex items-center justify-between gap-3 rounded-lg border bg-card px-4 py-3 text-left transition hover:bg-accent/50"
                >
                  <span className="font-medium">No — stay on npm</span>
                  <span className="font-mono text-xs text-muted-foreground">free, forever</span>
                </button>
              </div>
              <p className="mt-3 font-mono text-xs text-muted-foreground">
                or click the event and answer in the panel — same store
              </p>
            </>
          ) : (
            <div role="status" className="landing-rise">
              <p className="flex items-center gap-2 text-lg font-semibold">
                {rsvp === "accepted" && <Check className="size-5 text-emerald-500" />}
                {OUTCOME[rsvp].title}
              </p>
              <p className="mt-1.5 text-pretty text-sm text-muted-foreground">{OUTCOME[rsvp].body}</p>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <Button
                  size="lg"
                  variant={rsvp === "accepted" ? "default" : "outline"}
                  render={<Link href={OUTCOME[rsvp].href} />}
                >
                  {OUTCOME[rsvp].cta}
                </Button>
                <button
                  type="button"
                  onClick={() => {
                    if (!event) return;
                    setEvents([{ ...event, attendees: (event.attendees ?? []).map((a) => (a.email === ME ? { email: a.email, name: a.name } : a)) }]);
                  }}
                  className={cn("font-mono text-xs text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground")}
                >
                  change answer
                </button>
              </div>
              {rsvp === "accepted" && (
                <p className="mt-3 text-xs leading-5 text-muted-foreground">
                  By continuing, you agree to the{" "}
                  <Link className="underline underline-offset-4 hover:text-foreground" href="/source-license">
                    Kloq Source License
                  </Link>
                  .
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
