import { instantAt, resolveView, type CalEvent, type EventColor } from "@kloq/kloq/core";

interface Plan {
  title: string;
  /** days from today, minutes from midnight, length in minutes */
  day: number;
  at: number;
  minutes: number;
  color: EventColor;
}

const h = (hours: number, minutes = 0) => hours * 60 + minutes;

const PLAN: Plan[] = [
  { title: "Board prep", day: -3, at: h(11), minutes: 120, color: "violet" },
  { title: "Standup", day: -1, at: h(9), minutes: 30, color: "blue" },
  { title: "Standup", day: 0, at: h(9), minutes: 30, color: "blue" },
  { title: "Sprint planning", day: 0, at: h(10), minutes: 60, color: "violet" },
  { title: "Lunch with Sam", day: 0, at: h(12, 30), minutes: 60, color: "emerald" },
  { title: "Standup", day: 1, at: h(9), minutes: 30, color: "blue" },
  { title: "Customer call", day: 1, at: h(14), minutes: 45, color: "rose" },
  { title: "Roadmap", day: 2, at: h(13), minutes: 90, color: "amber" },
  { title: "Dentist", day: 4, at: h(8, 30), minutes: 60, color: "rose" },
  { title: "Offsite", day: 8, at: h(9), minutes: 480, color: "emerald" },
  { title: "Release", day: 10, at: h(16), minutes: 60, color: "amber" },
  { title: "Retro", day: 12, at: h(15), minutes: 45, color: "violet" },
];

/** A fortnight around today, so a month and a schedule both have something to show. */
export function planEvents(now: Date): CalEvent[] {
  const view = resolveView("month", 1, now);
  return PLAN.map((p, i) => ({
    id: `piece-${i}`,
    title: p.title,
    color: p.color,
    start: instantAt(view, view.todayIndex + p.day, p.at),
    end: instantAt(view, view.todayIndex + p.day, p.at + p.minutes),
  }));
}
