"use client";

import { useMemo, useState } from "react";
import {
  Kloq,
  createConstraints,
  formatViewTitle,
  localZone,
  slotAllowed,
  useIsClient,
  useKloq,
  type CalEvent,
} from "kloq";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DRAFT_ID,
  HOST,
  asDraft,
  busyCalendar,
  confirmBooking,
  draftBooking,
  hostConstraints,
  whenLabel,
} from "./data";

// the visitor never sees an editor: the confirm card on the left is the panel
const SLOTS = { EventPanel: () => null };

export default function BookingPageExample() {
  const [events, setEvents] = useState<CalEvent[]>([]);
  const [busy] = useState(() => busyCalendar()); // what a fetch would set
  const [booked, setBooked] = useState<CalEvent | null>(null);
  const draft = events.find((e) => e.id === DRAFT_ID);

  // busy windows + host hours + confirmed bookings; rebuilt as bookings land
  const constraints = useMemo(() => hostConstraints(busy, events), [busy, events]);

  const onEventsChange = (next: CalEvent[]) => {
    const confirmed = next.filter((e) => e.readOnly);
    const proposed = next.filter((e) => !e.readOnly).at(-1);
    setEvents(proposed ? [...confirmed, asDraft(proposed)] : confirmed);
  };

  const propose = ({ start }: { start: Date }) => {
    const end = new Date(start.getTime() + HOST.minutes * 60_000);
    // the same pure check the grid runs — a 30-min call must fit the clicked slot
    if (!slotAllowed(createConstraints(constraints), { start, end, allDay: false })) return;
    setBooked(null);
    setEvents((prev) => [...prev.filter((e) => e.readOnly), draftBooking(start, end)]);
  };

  const confirm = (form: FormData) => {
    if (!draft) return;
    const booking = confirmBooking(draft, {
      name: String(form.get("name") || "Guest"),
      email: String(form.get("email") || "guest@example.com"),
    });
    setEvents((prev) => [...prev.filter((e) => e.id !== DRAFT_ID), booking]);
    setBooked(booking);
  };

  return (
    <div className="grid h-[34rem] grid-rows-[auto_1fr] sm:grid-cols-[16rem_1fr] sm:grid-rows-1">
      <aside className="flex flex-col gap-5 border-b p-4 sm:border-r sm:border-b-0">
        <Host />
        {booked ? (
          <div className="flex flex-col gap-2 border-t pt-4">
            <p className="font-mono text-xs text-muted-foreground">confirmed</p>
            <p className="text-sm font-medium">{booked.title}</p>
            <p className="font-mono text-xs text-muted-foreground tabular-nums">{whenLabel(booked)}</p>
            <Button variant="outline" size="sm" className="mt-2 self-start" onClick={() => setBooked(null)}>
              Book another
            </Button>
          </div>
        ) : draft ? (
          <form action={confirm} className="flex flex-col gap-3 border-t pt-4">
            <p className="font-mono text-xs text-muted-foreground tabular-nums">{whenLabel(draft)}</p>
            <Input name="name" placeholder="Your name" aria-label="Your name" size="sm" />
            <Input name="email" type="email" placeholder="you@example.com" aria-label="Email" size="sm" />
            <div className="flex items-center gap-2">
              <Button type="submit" size="sm">Confirm</Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setEvents((prev) => prev.filter((e) => e.readOnly))}
              >
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <p className="border-t pt-4 text-sm text-muted-foreground">
            Click a free slot. The hatched time is busy — the grid refuses it. Drag the green block
            to adjust.
          </p>
        )}
      </aside>

      <Kloq
        view={3}
        responsive={false}
        dayStartHour={9}
        dayEndHour={18}
        snapMinutes={30}
        minEventMinutes={30}
        workingHours={HOST.hours}
        constraints={constraints}
        events={events}
        onEventsChange={onEventsChange}
        onSlotClick={propose}
        components={SLOTS}
        persistence={false}
        designMode={false}
        storage={false}
      >
        <Kloq.Toolbar>
          <Nav />
          <span className="font-mono text-xs text-muted-foreground">{HOST.minutes}-min slots</span>
        </Kloq.Toolbar>
      </Kloq>
    </div>
  );
}

function Host() {
  const isClient = useIsClient();
  return (
    <div>
      <p className="font-mono text-xs text-muted-foreground">book a call with</p>
      <p className="mt-1 font-heading text-lg font-semibold tracking-tight">{HOST.name}</p>
      <p className="text-sm text-muted-foreground">
        {HOST.title} · {HOST.minutes} min
      </p>
      <p className="mt-2 font-mono text-xs text-muted-foreground">{isClient ? localZone() : " "}</p>
    </div>
  );
}

function Nav() {
  const k = useKloq();
  const isClient = useIsClient();
  return (
    <div className="flex items-center gap-1">
      <Button variant="ghost" size="icon-xs" aria-label="Earlier" onClick={() => k.step(-1)}>‹</Button>
      <span className="min-w-36 text-center font-mono text-xs text-muted-foreground tabular-nums">
        {isClient ? formatViewTitle(k.view) : " "}
      </span>
      <Button variant="ghost" size="icon-xs" aria-label="Later" onClick={() => k.step(1)}>›</Button>
      {!k.atToday && (
        <Button variant="ghost" size="xs" onClick={k.goToday}>Today</Button>
      )}
    </div>
  );
}
