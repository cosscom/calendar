"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { CalendarClock, Check, MapPin, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CHECKOUT_HREF, PRICE } from "@/components/landing/tiers";
import { Mono } from "@/components/site/section";
import { TEXT_LINK } from "@/components/site/text-link";
import { focusResult } from "@/components/waitlist/focus-result";
import { INVITE_PLACE, INVITE_TIME, INVITE_TITLE, inviteEvent, useNow, type Rsvp } from "./invite-event";
import { InviteFrame } from "./invite-frame";

const InviteCalendar = dynamic(() => import("./invite-calendar").then((m) => m.InviteCalendar), {
  ssr: false,
  loading: () => <InviteFrame />,
});

type Answer = Exclude<Rsvp, "pending">;

const OUTCOME: Record<Answer, { title: string; body: string; cta: string; href: string }> = {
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

const CHOICES: { answer: Answer; label: string; meta: string }[] = [
  { answer: "accepted", label: "Yes — license the source", meta: `${PRICE.currency}${PRICE.amount}` },
  { answer: "tentative", label: "Maybe — try the demo", meta: "free" },
  { answer: "declined", label: "No — stay on npm", meta: "free, forever" },
];

export function Invite() {
  const now = useNow();
  const [rsvp, setRsvp] = useState<Rsvp>("pending");

  const invite = useMemo(
    () =>
      now
        ? inviteEvent(now, {
            rsvp: rsvp === "pending" ? undefined : rsvp,
            description:
              "The whole calendar as files in your repo: engine, views, themes, ⌘K, design mode. One shadcn command, about a minute. RSVP on the invitation card.",
          })
        : null,
    [now, rsvp],
  );

  const choices = useRef<HTMLDivElement>(null);
  const outcome = useRef<HTMLDivElement>(null);
  const answeredHere = useRef(false);
  useEffect(() => {
    if (!answeredHere.current) return;
    answeredHere.current = false;
    focusResult((rsvp === "pending" ? choices : outcome).current);
  }, [rsvp]);

  const answer = (status: Rsvp) => {
    answeredHere.current = true;
    setRsvp(status);
  };

  return (
    <div data-slot="invite" className="flex flex-col divide-y lg:flex-row lg:divide-x lg:divide-y-0">
      <div data-slot="invite-calendar" className="relative h-104 min-w-0 shrink-0 bg-card lg:h-auto lg:min-h-104 lg:flex-1 [&_[data-craft=edge-scroll]]:overscroll-auto">
        {now && invite ? <InviteCalendar now={now} invite={invite} /> : <InviteFrame />}
      </div>

      <div className="flex flex-col p-6 sm:p-8 lg:w-104 lg:shrink-0">
        <Mono>invitation</Mono>
        <h2 className="mt-2 flex items-start gap-2.5 font-heading text-2xl font-semibold tracking-tight">
          <span aria-hidden className="mt-2 h-5 w-1 shrink-0 rounded-full bg-success" />
          {INVITE_TITLE}
        </h2>
        <dl className="mt-5 flex flex-col gap-2.5 text-sm">
          <div className="flex items-start gap-2.5">
            <CalendarClock aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <dt className="sr-only">When</dt>
            <dd>
              Today · {INVITE_TIME} <span className="text-muted-foreground">· it takes about a minute</span>
            </dd>
          </div>
          <div className="flex items-center gap-2.5">
            <MapPin aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <dt className="sr-only">Where</dt>
            <dd className="font-mono">{INVITE_PLACE}</dd>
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
              <p id="invite-rsvp" className="text-sm font-medium">
                Going?
              </p>
              <div
                ref={choices}
                tabIndex={-1}
                role="group"
                aria-labelledby="invite-rsvp"
                className="mt-3 grid scroll-mt-20 grid-cols-1 gap-2 rounded-lg"
              >
                {CHOICES.map((choice, i) => (
                  <Button
                    key={choice.answer}
                    size="lg"
                    variant={i === 0 ? "default" : "outline"}
                    className="w-full min-w-0 justify-between"
                    onClick={() => answer(choice.answer)}
                  >
                    <span className="min-w-0 truncate">{choice.label}</span>
                    <span className={i === 0 ? "font-mono text-xs tabular-nums" : "font-mono text-xs text-muted-foreground"}>
                      {choice.meta}
                    </span>
                  </Button>
                ))}
              </div>
              <Mono className="mt-3 block">your answer shows on the event in the calendar</Mono>
            </>
          ) : (
            <div ref={outcome} tabIndex={-1} role="status" className="scroll-mt-20 rounded-lg">
              <p className="flex items-center gap-2 text-lg font-semibold">
                {rsvp === "accepted" && <Check aria-hidden className="size-5 text-success" />}
                {OUTCOME[rsvp].title}
              </p>
              <p className="mt-1.5 text-pretty text-sm text-muted-foreground">{OUTCOME[rsvp].body}</p>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <Button
                  size="lg"
                  variant={rsvp === "accepted" ? "default" : "outline"}
                  render={rsvp === "accepted" ? <a href={OUTCOME[rsvp].href} /> : <Link href={OUTCOME[rsvp].href} />}
                >
                  {OUTCOME[rsvp].cta}
                </Button>
                <Button size="xs" variant="link" className="font-mono" onClick={() => answer("pending")}>
                  change answer
                </Button>
              </div>
              {rsvp === "accepted" && (
                <p className="mt-3 text-xs text-muted-foreground">
                  By continuing, you agree to the{" "}
                  <Link className={TEXT_LINK} href="/source-license">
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
