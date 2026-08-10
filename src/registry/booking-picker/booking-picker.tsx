"use client";

/**
 * Booking picker (pro) — a booking-page slot picker built on <Kloq>.
 *
 * Existing events render read-only as the busy backdrop; clicking an empty
 * slot (already snapped by the grid, like drag-create) proposes it, drawn as
 * a controlled draft event the visitor can keep re-placing. Confirm hands
 * the chosen { start, end } to the host.
 *
 * Usage:
 *   <BookingPicker
 *     busy={eventsFromYourBackend}
 *     durationMinutes={30}
 *     onConfirm={(slot) => createBooking(slot)}
 *   />
 */

import { useMemo, useState } from "react";
import {
  Kloq,
  formatInstant,
  newEventId,
  type CalEvent,
  type TimedCalEvent,
} from "kloq";

export interface BookingSlot {
  start: Date;
  end: Date;
}

export function BookingPicker({
  busy = [],
  durationMinutes = 30,
  title = "Your booking",
  onConfirm,
}: {
  /** existing events, drawn read-only as the busy backdrop */
  busy?: CalEvent[];
  durationMinutes?: number;
  /** the draft block's label */
  title?: string;
  onConfirm: (slot: BookingSlot) => void;
}) {
  const [picked, setPicked] = useState<BookingSlot | null>(null);

  const backdrop = useMemo<CalEvent[]>(
    () => busy.map((e) => ({ ...e, readOnly: true }) as CalEvent),
    [busy],
  );

  const events = useMemo<CalEvent[]>(() => {
    if (!picked) return backdrop;
    const draft: TimedCalEvent = {
      id: newEventId(),
      title,
      start: formatInstant(picked.start),
      end: formatInstant(picked.end),
      color: "emerald",
    };
    return [...backdrop, draft];
  }, [backdrop, picked, title]);

  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1">
        <Kloq
          events={events}
          onEventsChange={() => {}}
          defaultView={5}
          workingHours={{ start: 9, end: 17 }}
          designMode={false}
          onSlotClick={({ start, allDay }) => {
            if (allDay) return;
            const end = new Date(start.getTime() + durationMinutes * 60_000);
            setPicked({ start, end });
          }}
        />
      </div>
      <div className="flex items-center justify-between gap-3 border-t px-4 py-3">
        <p className="text-sm text-muted-foreground">
          {picked
            ? picked.start.toLocaleString(undefined, {
                weekday: "short",
                month: "short",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
              })
            : "Pick any open slot"}
        </p>
        <button
          type="button"
          disabled={!picked}
          onClick={() => picked && onConfirm(picked)}
          className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity disabled:opacity-40"
        >
          Confirm {durationMinutes} min
        </button>
      </div>
    </div>
  );
}
