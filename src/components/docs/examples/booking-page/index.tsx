"use client";

import { useMemo, useState } from "react";
import {
  Kloq,
  localZone,
  useIsClient,
  useKloqSettings,
  type CalEvent,
  type SlotPreviewProps,
} from "@kloq/kloq";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Nav } from "../parts";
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

/** The half hour a click would book, drawn under the pointer. */
function SlotPreview({ style, startMin, endMin }: SlotPreviewProps) {
  const g = useKloqSettings();
  return (
    <div style={style} className="p-px">
      <div className="h-full rounded-md border border-dashed border-emerald-500/60 bg-emerald-500/8 px-2 py-0.5 font-mono text-2xs text-emerald-800 tabular-nums dark:text-emerald-200">
        {g.formatRange(startMin, endMin)}
      </div>
    </div>
  );
}

// the confirm card beside the grid is the panel; the built-in editor never opens
const SLOTS = { EventPanel: () => null, SlotPreview };

export default function BookingPageExample() {
  const [events, setEvents] = useState<CalEvent[]>([]);
  const [busy] = useState(() => busyCalendar());
  const [booked, setBooked] = useState<CalEvent | null>(null);
  const draft = events.find((e) => e.id === DRAFT_ID);

  const constraints = useMemo(() => hostConstraints(busy, events), [busy, events]);

  const onEventsChange = (next: CalEvent[]) => {
    const confirmed = next.filter((e) => e.readOnly);
    const proposed = next.filter((e) => !e.readOnly).at(-1);
    setEvents(proposed ? [...confirmed, asDraft(proposed)] : confirmed);
  };

  // `defaultEventMinutes` makes the slot a whole call, and the grid has already asked `constraints` about it
  const propose = ({ start, end }: { start: Date; end: Date }) => {
    setBooked(null);
    setEvents((prev) => [...prev.filter((e) => e.readOnly), draftBooking(start, end)]);
  };

  const confirm = (guest: Record<string, string>) => {
    if (!draft) return;
    const booking = confirmBooking(draft, { name: guest.name, email: guest.email });
    setEvents((prev) => [...prev.filter((e) => e.id !== DRAFT_ID), booking]);
    setBooked(booking);
  };

  return (
    <div className="@container flex flex-col">
      <div className="flex flex-col @2xl:h-136 @2xl:flex-row">
        <aside className="flex shrink-0 flex-col gap-5 border-b p-4 @2xl:w-64 @2xl:border-r @2xl:border-b-0">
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
            <Form className="flex flex-col gap-3 border-t pt-4" onFormSubmit={confirm}>
              <p className="font-mono text-xs text-muted-foreground tabular-nums">{whenLabel(draft)}</p>
              <Field name="name" className="items-stretch">
                <FieldLabel>Name</FieldLabel>
                <Input autoComplete="name" required size="sm" />
                <FieldError />
              </Field>
              <Field name="email" className="items-stretch">
                <FieldLabel>Email</FieldLabel>
                <Input type="email" autoComplete="email" required size="sm" />
                <FieldError />
              </Field>
              <div className="flex items-center gap-2">
                <Button type="submit" size="sm">
                  Confirm
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setEvents((prev) => prev.filter((e) => e.readOnly))}
                >
                  Cancel
                </Button>
              </div>
            </Form>
          ) : (
            <p className="border-t pt-4 text-sm text-muted-foreground">
              Click a free slot. The hatched time is busy — the grid refuses it. Drag the green block
              to adjust.
            </p>
          )}
        </aside>

        <div className="h-112 min-w-0 shrink-0 @2xl:h-auto @2xl:flex-1">
          <Kloq
            view={3}
            responsive={false}
            dayStartHour={9}
            dayEndHour={18}
            snapMinutes={30}
            minEventMinutes={30}
            defaultEventMinutes={HOST.minutes}
            allDayLane={false}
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
      </div>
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
