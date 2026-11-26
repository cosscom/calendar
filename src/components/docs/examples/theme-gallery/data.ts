import { formatInstant, toDateOnlyString, type CalEvent, type EventColor } from "@kloq/kloq";

interface Slot {
  title: string;
  /** minutes from midnight, length in minutes */
  at: number;
  minutes: number;
  color: EventColor;
}

const h = (hours: number, minutes = 0) => hours * 60 + minutes;

// one of each event colour, so a theme shows all five tints in a single day
const TODAY: Slot[] = [
  { title: "Standup", at: h(9), minutes: 45, color: "blue" },
  { title: "Design review", at: h(10, 15), minutes: 75, color: "violet" },
  { title: "Lunch with Sam", at: h(12), minutes: 60, color: "emerald" },
  { title: "Deep work", at: h(13, 30), minutes: 90, color: "amber" },
  { title: "Customer call", at: h(15, 30), minutes: 60, color: "rose" },
];

const today = (now: Date, minutes = 0, days = 0) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 0, minutes);

/** Today: five timed events and one all-day one. */
export function themedEvents(now: Date): CalEvent[] {
  const timed: CalEvent[] = TODAY.map((s, i) => ({
    id: `theme-${i}`,
    title: s.title,
    color: s.color,
    start: formatInstant(today(now, s.at)),
    end: formatInstant(today(now, s.at + s.minutes)),
  }));
  return [
    ...timed,
    {
      id: "theme-release",
      title: "Release week",
      color: "violet",
      allDay: true,
      // an all-day event runs on dates, and its end is the day after its last
      start: toDateOnlyString(today(now)),
      end: toDateOnlyString(today(now, 0, 1)),
    },
  ];
}
