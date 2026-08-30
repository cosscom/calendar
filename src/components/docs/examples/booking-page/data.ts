import {
  formatInstant,
  formatRange,
  instantAt,
  minutesOfDate,
  newEventId,
  parseInstant,
  resolveView,
  type Attendee,
  type CalEvent,
} from "kloq";

export const HOST = {
  name: "Priya Raman",
  email: "priya@lumen.dev",
  title: "Intro call",
  minutes: 30,
  hours: { start: 9, end: 17 },
};

export const DRAFT_ID = "draft";

/** Slots already taken, as read-only blocks — the visitor sees "Busy", never the details. */
export function existingBookings(now = new Date()): CalEvent[] {
  const days = resolveView(3, 1, now);
  const busy = (day: number, from: number, to: number): CalEvent => ({
    id: `busy-${day}-${from}`,
    title: "Busy",
    start: instantAt(days, day, from * 60),
    end: instantAt(days, day, to * 60),
    color: "rose",
    readOnly: true,
  });
  return [
    busy(0, 9, 10),
    busy(0, 12, 13),
    busy(0, 14.5, 15.5),
    busy(1, 10, 11.5),
    busy(1, 12, 13),
    busy(1, 16, 17),
    busy(2, 9, 9.5),
    busy(2, 12, 13),
    busy(2, 13.5, 15),
  ];
}

export function draftBooking(start: Date, end: Date): CalEvent {
  return {
    id: DRAFT_ID,
    title: "Your booking",
    start: formatInstant(start),
    end: formatInstant(end),
    color: "emerald",
  };
}

/** Anything the grid created or moved becomes the one draft — a visitor never edits the host's blocks. */
export function asDraft(event: CalEvent): CalEvent {
  return { ...event, id: DRAFT_ID, title: "Your booking", color: "emerald" };
}

export function confirmBooking(draft: CalEvent, guest: Attendee): CalEvent {
  return {
    ...draft,
    id: newEventId(),
    title: `${HOST.title} — ${guest.name}`,
    readOnly: true,
    attendees: [
      { email: HOST.email, name: HOST.name, status: "accepted" },
      { ...guest, status: "accepted" },
    ],
  };
}

/** Inside the host's hours and clear of every existing booking. */
export function isFree(start: Date, end: Date, events: CalEvent[]): boolean {
  if (minutesOfDate(end) > HOST.hours.end * 60) return false;
  return events.every(
    (e) =>
      !e.readOnly ||
      parseInstant(e.end) <= start.getTime() ||
      parseInstant(e.start) >= end.getTime(),
  );
}

export function whenLabel(event: CalEvent): string {
  const start = new Date(parseInstant(event.start));
  const end = new Date(parseInstant(event.end));
  const day = start.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  return `${day} · ${formatRange(minutesOfDate(start), minutesOfDate(end))}`;
}
