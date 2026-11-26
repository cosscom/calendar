import { instantAt, resolveView, type CalEvent, type EventColor } from "@kloq/kloq";

interface Slot {
  title: string;
  /** days from today, minutes from midnight, length in minutes */
  day: number;
  at: number;
  minutes: number;
  color: EventColor;
}

const h = (hours: number, minutes = 0) => hours * 60 + minutes;

// short, long and overlapping events, in all five colours: every case a block has to draw
const PLAN: Slot[] = [
  { title: "Standup", day: 0, at: h(9), minutes: 30, color: "blue" },
  { title: "Deep work", day: 0, at: h(10), minutes: 150, color: "amber" },
  { title: "1:1 with Priya", day: 0, at: h(13, 30), minutes: 45, color: "emerald" },
  { title: "Dentist", day: 0, at: h(15), minutes: 60, color: "rose" },
  { title: "Standup", day: 1, at: h(9), minutes: 30, color: "blue" },
  { title: "Design review", day: 1, at: h(10), minutes: 90, color: "violet" },
  { title: "Customer call", day: 1, at: h(10, 30), minutes: 60, color: "rose" },
  { title: "Lunch with Sam", day: 1, at: h(12, 30), minutes: 60, color: "emerald" },
  { title: "Standup", day: 2, at: h(9), minutes: 30, color: "blue" },
  { title: "Demo day", day: 2, at: h(10), minutes: 120, color: "violet" },
  { title: "Retro", day: 2, at: h(13), minutes: 60, color: "emerald" },
  { title: "Roadmap", day: 2, at: h(14, 30), minutes: 90, color: "amber" },
];

/** Three days from today. */
export function skinEvents(now: Date): CalEvent[] {
  const view = resolveView(3, 1, now);
  return PLAN.map((s, i) => ({
    id: `skin-${i}`,
    title: s.title,
    color: s.color,
    start: instantAt(view, s.day, s.at),
    end: instantAt(view, s.day, s.at + s.minutes),
  }));
}
