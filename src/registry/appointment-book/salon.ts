/**
 * Appointment book: the sample business. A twelve-chair salon, its services, one day of
 * appointments, and the rules a booking has to pass. Nothing in here draws.
 *
 * This is the file to replace. Rows are `CHAIRS` (rooms, bays, practitioners), `SERVICES` is
 * what can be booked and for how long, and `refusal()` is where your own rules go.
 */

import {
  formatInstant,
  type CalEvent,
  type KloqChange,
  type Lane,
} from "@kloq/kloq/core";

/* ── the floor ─────────────────────────────────────────────────────────── */

export type Section = "Barber" | "Styling" | "Colour";

export interface Chair {
  id: string;
  n: number;
  name: string;
  section: Section;
  /** who works this chair today; null when nobody does */
  stylist: string | null;
}

const FLOOR: [Section, (string | null)[]][] = [
  ["Barber", ["Ade", "Marcus", "Tomasz", null]],
  ["Styling", ["Priya", "Chloé", "Imani", "Sofia", "Yuki"]],
  ["Colour", ["Hana", "Beatriz", "Noor"]],
];

export const CHAIRS: Chair[] = FLOOR.flatMap(([section, stylists]) =>
  stylists.map((stylist) => ({ section, stylist })),
).map((chair, i) => ({
  ...chair,
  id: `chair-${i + 1}`,
  n: i + 1,
  name: `Chair ${i + 1}`,
}));

const CHAIR_BY_ID = new Map(CHAIRS.map((c) => [c.id, c]));
export const chairOf = (id: string) => CHAIR_BY_ID.get(id);
export const startsSection = (chair: Chair) =>
  CHAIRS.find((c) => c.section === chair.section) === chair;

/** One lane per chair. The chair rides along in `data`, where a custom gutter or row can read it. */
export function chairLanes(height: number): Lane[] {
  return CHAIRS.map((chair) => ({
    id: chair.id,
    label: chair.name,
    sublabel: chair.stylist
      ? `${chair.section} · ${chair.stylist}`
      : `${chair.section} · nobody today`,
    height,
    data: chair,
  }));
}

/* ── the menu ──────────────────────────────────────────────────────────── */

export interface Service {
  id: string;
  name: string;
  minutes: number;
  /** the kind of chair it is done in */
  section: Section;
}

export const SERVICES: Service[] = [
  { id: "beard", name: "Beard trim", minutes: 15, section: "Barber" },
  { id: "cut", name: "Clipper cut", minutes: 30, section: "Barber" },
  { id: "fade", name: "Skin fade", minutes: 45, section: "Barber" },
  { id: "cut-beard", name: "Cut and beard", minutes: 60, section: "Barber" },
  {
    id: "blow-dry",
    name: "Wash and blow-dry",
    minutes: 45,
    section: "Styling",
  },
  { id: "restyle", name: "Cut and finish", minutes: 60, section: "Styling" },
  { id: "tint", name: "Root tint", minutes: 90, section: "Colour" },
  { id: "balayage", name: "Balayage", minutes: 180, section: "Colour" },
];

const SERVICE_BY_ID = new Map(SERVICES.map((s) => [s.id, s]));
export const serviceOf = (id: string) => SERVICE_BY_ID.get(id);

/* ── one day ───────────────────────────────────────────────────────────── */

/** What is stored. "Late" is not a status: it is a booked client whose time has passed. */
export type Status = "booked" | "in-chair" | "done";
export type Shown = Status | "late";

export const STATUS_LABEL: Record<Shown, string> = {
  booked: "Booked",
  "in-chair": "In chair",
  late: "Late",
  done: "Done",
};

/** A calendar event with three fields of its own. `resourceId` is the chair; kloq reads it to pick the row. */
export type Appointment = CalEvent & {
  resourceId: string;
  service: string;
  status: Status;
  note?: string;
};

export const MIN = 60_000;
export const SLOT_MIN = 15;
export const DAY_MIN = 5 * 60;
const LATE_AFTER_MIN = 10;

const quarter = (at: number) =>
  Math.floor(at / (SLOT_MIN * MIN)) * SLOT_MIN * MIN;

/** The five hours on screen: one behind the current hour, the rest ahead. */
export function openHours(now: Date): { start: Date; end: Date } {
  const start = new Date(now);
  start.setMinutes(0, 0, 0);
  start.setHours(start.getHours() - 1);
  return { start, end: new Date(start.getTime() + DAY_MIN * MIN) };
}

// chair, minutes from the current quarter hour, service, client, status, note.
// The sample day is written around "now", so the chart is live whenever it is opened.
const BOOK: [number, number, string, string, Status, string?][] = [
  [1, -60, "fade", "Castellanos", "done"],
  [1, -15, "cut-beard", "Okafor", "in-chair"],
  [1, 45, "cut", "Li", "booked"],
  [1, 90, "fade", "Haddad", "booked"],
  [1, 150, "cut", "Sørensen", "booked"],
  [2, -60, "cut", "Walk-in", "done"],
  [2, -15, "fade", "Petrov", "booked"],
  [2, 45, "beard", "Nakamura", "booked"],
  [2, 75, "fade", "Dubois", "booked"],
  [3, -45, "cut-beard", "Tanaka", "in-chair"],
  [3, 15, "beard", "Oyelaran", "booked"],
  [3, 30, "cut", "Mbeki", "booked"],
  [3, 120, "cut-beard", "Lindqvist", "booked"],
  [5, -60, "blow-dry", "O’Sullivan", "done"],
  [5, -15, "restyle", "Abernathy", "in-chair", "Growing out a fringe"],
  [5, 60, "blow-dry", "Kowalczyk", "booked"],
  [5, 135, "restyle", "Achterberg", "booked"],
  [6, -45, "blow-dry", "Ferreira", "done"],
  [6, 75, "restyle", "Van der Merwe", "booked", "First visit"],
  [6, 150, "blow-dry", "Rahman", "booked"],
  [7, -30, "restyle", "Villanueva", "in-chair"],
  [7, 45, "restyle", "Christodoulopoulos", "booked"],
  [7, 150, "blow-dry", "Goldberg", "booked"],
  [8, -60, "blow-dry", "Walk-in", "done"],
  [8, 90, "restyle", "Eriksson", "booked"],
  [
    9,
    -15,
    "blow-dry",
    "Whitfield-Montgomery",
    "in-chair",
    "Wedding at four, hair up",
  ],
  [9, 75, "restyle", "Zhang", "booked"],
  [
    10,
    0,
    "balayage",
    "Featherstonehaugh-Cholmondeley",
    "in-chair",
    "Patch test on file",
  ],
  [11, -60, "tint", "Nwosu", "in-chair"],
  [11, 45, "tint", "Johansson", "booked"],
  [12, 105, "tint", "Castillo", "booked", "Sensitive scalp"],
];

export function sampleDay(now: Date): Appointment[] {
  const origin = quarter(now.getTime());
  const at = (min: number) => formatInstant(new Date(origin + min * MIN));
  return BOOK.map(([n, from, service, title, status, note], i) => ({
    id: `appt-${i}`,
    title,
    resourceId: `chair-${n}`,
    start: at(from),
    end: at(from + (serviceOf(service)?.minutes ?? 30)),
    color: "blue",
    service,
    status,
    note,
  }));
}

export const ms = (instant: string) => new Date(instant).getTime();

export function shownOf(a: Appointment, now: number): Shown {
  return a.status === "booked" && now > ms(a.start) + LATE_AFTER_MIN * MIN
    ? "late"
    : a.status;
}

/** Is the chair taken by this appointment at `at`? One that is done has given the chair back. */
export const holdsAt = (a: Appointment, at: number) =>
  a.status !== "done" && ms(a.start) <= at && at < ms(a.end);

const CLOCK = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
});
export const clock = (at: number | string | Date) =>
  CLOCK.format(typeof at === "string" ? ms(at) : at);

/* ── the rules, enforced where kloq asks: onCommit ─────────────────────── */

const PLACE: Record<Section, string> = {
  Barber: "barber chair",
  Styling: "styling chair",
  Colour: "colour station",
};

const overlaps = (
  all: readonly Appointment[],
  chair: string,
  from: number,
  to: number,
  except?: string,
) =>
  all.find(
    (a) =>
      a.id !== except &&
      a.resourceId === chair &&
      a.status !== "done" &&
      ms(a.start) < to &&
      ms(a.end) > from,
  );

/**
 * Why this change cannot stand, or null. A chair needs someone working it, takes one client at a
 * time, and only does the work it is set up for. Throw the answer from `onCommit` and kloq puts
 * the bar back where it was.
 */
export function refusal(
  change: KloqChange,
  all: readonly Appointment[],
): string | null {
  const check = (candidate: CalEvent): string | null => {
    const a = candidate as Appointment;
    const chair = chairOf(a.resourceId);
    if (!chair) return null;
    if (!chair.stylist)
      return `Nobody is on ${chair.name.toLowerCase()} today.`;
    const service = serviceOf(a.service);
    if (service && service.section !== chair.section) {
      return `${chair.name} is a ${PLACE[chair.section]}. ${service.name} needs a ${PLACE[service.section]}.`;
    }
    const clash = overlaps(all, a.resourceId, ms(a.start), ms(a.end), a.id);
    return clash
      ? `${chair.name} is held ${clock(clash.start)}–${clock(clash.end)} for ${clash.title}.`
      : null;
  };
  switch (change.type) {
    case "add":
      return check(change.event);
    case "update":
      return check({ ...change.prev, ...change.patch } as CalEvent);
    case "batch":
      return change.changes.map((c) => refusal(c, all)).find(Boolean) ?? null;
    default:
      return null;
  }
}

/** A bar drawn on the canvas arrives as a bare event: it becomes a walk-in for that chair's shortest job. */
export function asAppointment(e: CalEvent, now: number): Appointment {
  const a = e as Partial<Appointment> & CalEvent;
  if (a.service && a.status) return a as Appointment;
  const chair = chairOf(String(a.resourceId));
  const service =
    SERVICES.find((s) => s.section === chair?.section) ?? SERVICES[0];
  return {
    ...e,
    resourceId: String(a.resourceId),
    title: "Walk-in",
    service: service.id,
    status: ms(e.start) <= now ? "in-chair" : "booked",
  };
}

/* ── finding a slot ────────────────────────────────────────────────────── */

/** open: free for the whole service. busy: the right chair, taken. other: not a chair this service is done in. */
export type Fit = "open" | "busy" | "other";

export interface Search {
  service: Service;
  from: number;
  to: number;
  fits: ReadonlyMap<string, { fit: Fit; freeFrom: number | null }>;
  /** the open chair that leaves the smallest gap behind it */
  best: string | null;
}

/** The first quarter hour at or after `from` when this chair is clear for the whole service. */
function freeFrom(
  all: readonly Appointment[],
  chair: string,
  from: number,
  minutes: number,
  close: number,
) {
  for (let at = from; at + minutes * MIN <= close; at += SLOT_MIN * MIN) {
    if (!overlaps(all, chair, at, at + minutes * MIN)) return at;
  }
  return null;
}

export function findSlots(
  all: readonly Appointment[],
  service: Service,
  from: number,
  close: number,
): Search {
  const to = from + service.minutes * MIN;
  const fits = new Map<string, { fit: Fit; freeFrom: number | null }>();
  let best: { chair: Chair; gap: number } | null = null;
  for (const chair of CHAIRS) {
    if (!chair.stylist || chair.section !== service.section) {
      fits.set(chair.id, { fit: "other", freeFrom: null });
      continue;
    }
    const open = to <= close && !overlaps(all, chair.id, from, to);
    fits.set(chair.id, {
      fit: open ? "open" : "busy",
      freeFrom: open
        ? from
        : freeFrom(all, chair.id, from, service.minutes, close),
    });
    if (!open) continue;
    // the tightest fit wins: it fills a gap nothing longer could use, and keeps the long gaps whole
    const next = Math.min(
      close,
      ...all
        .filter((a) => a.resourceId === chair.id && ms(a.start) >= to)
        .map((a) => ms(a.start)),
    );
    if (!best || next - to < best.gap) best = { chair, gap: next - to };
  }
  return { service, from, to, fits, best: best?.chair.id ?? null };
}

/** With nothing open at the asked time: the earliest any chair that does this service comes free. */
export function nextOpening(
  search: Search,
): { at: number; chair: Chair } | null {
  let found: { at: number; chair: Chair } | null = null;
  for (const chair of CHAIRS) {
    const at = search.fits.get(chair.id)?.freeFrom;
    if (at && (!found || at < found.at)) found = { at, chair };
  }
  return found;
}

/* ── the numbers the chart prints ──────────────────────────────────────── */

export function tally(all: readonly Appointment[], now: number) {
  let inChair = 0;
  let late = 0;
  const held = new Set<string>();
  for (const a of all) {
    const shown = shownOf(a, now);
    if (shown === "in-chair") inChair += 1;
    if (shown === "late") late += 1;
    if (holdsAt(a, now)) held.add(a.resourceId);
  }
  const free = CHAIRS.filter((c) => c.stylist && !held.has(c.id)).length;
  return { appointments: all.length, inChair, late, free };
}

const HALF_HOUR = 30;

/** How many chairs have someone booked into them in each half hour from `start`. */
export function chairsBusy(
  all: readonly Appointment[],
  start: number,
  totalMin: number,
): number[] {
  return Array.from({ length: Math.ceil(totalMin / HALF_HOUR) }, (_, i) => {
    const from = start + i * HALF_HOUR * MIN;
    const to = from + HALF_HOUR * MIN;
    return new Set(
      all
        .filter((a) => ms(a.start) < to && ms(a.end) > from)
        .map((a) => a.resourceId),
    ).size;
  });
}
