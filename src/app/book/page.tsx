"use client";

/**
 * `/book?…` — the other end of the scheduling seam.
 *
 * This page exists to make one claim falsifiable: **a scheduling link needs
 * no backend.** Everything the page renders comes from the query string that
 * `schedulingLinkUrl` produced — duration, working hours, buffers, notice,
 * the lot — plus a calendar to compute against. There is no database, no
 * fetch, and no id to look up anywhere.
 *
 * The calendar here is the demo's seeded week, because that's what this
 * deployment has. A real host swaps `mockSeedEvents()` for the host's own
 * free/busy and changes nothing else.
 */

import * as React from "react";
import { useSearchParams } from "next/navigation";
import {
  decodeSchedulingLink,
  describeSchedulingLink,
  groupSlotsByDay,
  linkTimeZone,
  schedulingProblem,
  schedulingSlots,
  type SchedulingLink,
  type Slot,
} from "kloq/scheduling";
import { mockSeedEvents } from "@/demo/mock-accounts";

const DAY_NAMES = [
  "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday",
];

export default function BookPage(): React.ReactElement {
  return (
    <React.Suspense fallback={<Shell>Loading…</Shell>}>
      <Booking />
    </React.Suspense>
  );
}

function Booking(): React.ReactElement {
  const params = useSearchParams();
  const link = React.useMemo<SchedulingLink | null>(
    () => decodeSchedulingLink(params.toString()),
    [params],
  );

  // Resolved once, in a lazy initialiser, so a re-render can't reshuffle the
  // week under the slot list — the same shape the demo shell uses.
  const [events] = React.useState(() => mockSeedEvents());

  if (!link)
    return (
      <Shell>
        <p className="text-sm text-muted-foreground">
          No scheduling link in this URL. Open the demo, press ⌘K and choose
          &ldquo;Create scheduling link…&rdquo; to make one.
        </p>
      </Shell>
    );

  return <BookingFor link={link} events={events} />;
}

function BookingFor({
  link,
  events,
}: {
  link: SchedulingLink;
  events: ReturnType<typeof mockSeedEvents>;
}): React.ReactElement {
  const zone = linkTimeZone(link);
  const [booked, setBooked] = React.useState<Slot | null>(null);
  const slots = React.useMemo(
    () => schedulingSlots(link, { events, limit: 80 }),
    [link, events],
  );
  const days = React.useMemo(
    () => groupSlotsByDay(slots, zone).slice(0, 6),
    [slots, zone],
  );
  const problem = schedulingProblem(link);

  const time = (at: number) =>
    new Intl.DateTimeFormat(undefined, {
      timeZone: zone,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(at));

  return (
    <Shell>
      <h1 className="font-heading text-2xl font-semibold tracking-tight">
        {link.title}
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {describeSchedulingLink(link)} · {zone}
      </p>

      {booked ? (
        <div className="mt-6 rounded-lg border p-4">
          <p className="text-sm font-medium">Requested</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {new Date(booked.start).toLocaleString(undefined, { timeZone: zone })}{" "}
            – {time(booked.end)}
          </p>
          <p className="mt-3 text-xs text-muted-foreground">
            Nothing was sent anywhere. Accepting a booking means owning a
            database, an identity model and an email sender — all three are the
            host&rsquo;s, which is why this page stops here.
          </p>
        </div>
      ) : problem ? (
        <p className="mt-6 rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          {problem}
        </p>
      ) : days.length === 0 ? (
        <p className="mt-6 rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          No times available in this window.
        </p>
      ) : (
        <div className="mt-6 flex flex-col gap-4">
          {days.map((day) => (
            <div key={day.date} className="flex flex-col gap-2">
              <h2 className="text-sm font-medium">
                {DAY_NAMES[day.weekday]} {day.date}
              </h2>
              <div className="flex flex-wrap gap-2">
                {day.slots.map((slot) => (
                  <button
                    key={slot.start}
                    type="button"
                    onClick={() => setBooked(slot)}
                    className="cursor-pointer rounded-md border px-3 py-1.5 text-sm tabular-nums text-muted-foreground transition-colors outline-none hover:border-primary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {time(slot.start)}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }): React.ReactElement {
  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      {children}
      <p className="mt-10 border-t pt-4 text-xs text-muted-foreground">
        Everything on this page came out of the query string. No lookup, no
        database — <code>decodeSchedulingLink</code> plus{" "}
        <code>freeSlots</code>.
      </p>
    </main>
  );
}
