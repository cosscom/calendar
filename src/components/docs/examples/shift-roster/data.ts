import {
  dateOnlyAfter,
  dateOnlyAt,
  instantAt,
  resolveView,
  wallMinutesBetween,
  type CalEvent,
  type EventColor,
} from "kloq";

export interface Person {
  id: string;
  name: string;
  email: string;
  role: string;
  color: EventColor;
}

export const PEOPLE: Person[] = [
  { id: "ada", name: "Ada Okoye", email: "ada@fernhill.cafe", role: "Front of house", color: "blue" },
  { id: "ben", name: "Ben Halvorsen", email: "ben@fernhill.cafe", role: "Front of house", color: "violet" },
  { id: "chloe", name: "Chloé Martin", email: "chloe@fernhill.cafe", role: "Barista", color: "emerald" },
  { id: "dev", name: "Dev Patel", email: "dev@fernhill.cafe", role: "Barista", color: "amber" },
  { id: "eli", name: "Eli Sandoval", email: "eli@fernhill.cafe", role: "Kitchen", color: "rose" },
];

// person, day (0 = Monday), from hour, to hour
const SHIFTS: [string, number, number, number][] = [
  ["ada", 0, 6, 14], ["ada", 1, 6, 14], ["ada", 2, 6, 14], ["ada", 3, 6, 14], ["ada", 4, 6, 14],
  ["ben", 0, 14, 22], ["ben", 1, 14, 22], ["ben", 2, 14, 22], ["ben", 5, 8, 16], ["ben", 6, 8, 16],
  ["chloe", 1, 7, 15], ["chloe", 2, 7, 15], ["chloe", 3, 7, 15], ["chloe", 4, 7, 15], ["chloe", 5, 7, 15],
  ["dev", 0, 12, 20], ["dev", 3, 14, 22], ["dev", 4, 14, 22], ["dev", 5, 14, 22], ["dev", 6, 14, 22],
  ["eli", 0, 10, 18], ["eli", 1, 10, 18], ["eli", 2, 10, 18], ["eli", 5, 10, 18], ["eli", 6, 10, 18],
];

const DAYS_OFF: [string, number][] = [
  ["ada", 5], ["ada", 6], ["ben", 3], ["ben", 4], ["chloe", 0], ["chloe", 6],
  ["dev", 1], ["dev", 2], ["eli", 3], ["eli", 4],
];

const shiftName = (from: number) => (from < 9 ? "Open" : from >= 14 ? "Close" : "Mid");
const first = (p: Person) => p.name.split(" ")[0];

/** A shift is an event whose one attendee is the person working it; the colour is theirs. */
export function rosterEvents(now = new Date()): CalEvent[] {
  const w = resolveView("week", 1, now);
  const person = (id: string) => PEOPLE.find((p) => p.id === id)!;

  const shifts = SHIFTS.map(([id, day, from, to]): CalEvent => {
    const p = person(id);
    return {
      id: `${id}-${day}`,
      title: `${first(p)} · ${shiftName(from)}`,
      start: instantAt(w, day, from * 60),
      end: instantAt(w, day, to * 60),
      color: p.color,
      attendees: [{ email: p.email, name: p.name }],
    };
  });

  const off = DAYS_OFF.map(([id, day]): CalEvent => {
    const p = person(id);
    return {
      id: `${id}-off-${day}`,
      title: `${first(p)} off`,
      allDay: true,
      start: dateOnlyAt(w, day),
      end: dateOnlyAfter(w, day),
      color: p.color,
      busy: false,
      attendees: [{ email: p.email, name: p.name }],
    };
  });

  return [...shifts, ...off];
}

export function personOf(event: CalEvent): Person | undefined {
  return PEOPLE.find((p) => event.attendees?.some((a) => a.email === p.email));
}

/** Rostered hours per person, from the live events — resizing a shift moves the number. */
export function hoursByPerson(events: CalEvent[]): Record<string, number> {
  const hours = Object.fromEntries(PEOPLE.map((p) => [p.id, 0]));
  for (const e of events) {
    const p = personOf(e);
    if (p && !e.allDay) hours[p.id] += wallMinutesBetween(e.start, e.end) / 60;
  }
  return hours;
}
