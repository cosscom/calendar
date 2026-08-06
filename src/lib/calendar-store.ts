/**
 * calendar-store — tiny external store for events.
 *
 * Hydration-safe: the server snapshot is always SEED_EVENTS; after mount,
 * CalendarApp calls hydrate() which swaps in the localStorage copy (if any)
 * and notifies subscribers. All mutations persist.
 */

import { useSyncExternalStore } from "react";
import type { CalEvent } from "./calendar-types";

const STORAGE_KEY = "chrono:events:v1";

export const SEED_EVENTS: CalEvent[] = [
  { id: "seed-standup", title: "Standup", startMin: 9 * 60, endMin: 9 * 60 + 30, dayIndex: 0, color: "blue" },
  { id: "seed-design", title: "Design review", startMin: 13 * 60, endMin: 14 * 60, dayIndex: 1, color: "violet" },
  { id: "seed-deep", title: "Deep work", startMin: 10 * 60, endMin: 11 * 60 + 30, dayIndex: 2, color: "emerald" },
  { id: "seed-interview", title: "Interview — staff eng", startMin: 15 * 60, endMin: 15 * 60 + 45, dayIndex: 2, color: "rose" },
  { id: "seed-oneone", title: "1:1 with Ryan", startMin: 9 * 60 + 30, endMin: 10 * 60, dayIndex: 3, color: "amber" },
  { id: "seed-lunch", title: "Lunch with Sam", startMin: 12 * 60, endMin: 13 * 60, dayIndex: 4, color: "violet" },
  { id: "seed-ooo", title: "OOO — Croatia", startMin: 0, endMin: 0, dayIndex: 3, endDayIndex: 4, allDay: true, color: "rose" },
];

let events: CalEvent[] = SEED_EVENTS;
let hydrated = false;

const listeners = new Set<() => void>();

function notify() {
  for (const l of listeners) l();
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(events));
  } catch {
    // private mode / quota — non-fatal
  }
}

function set(next: CalEvent[]) {
  events = next;
  persist();
  notify();
}

export const calendarStore = {
  subscribe(l: () => void): () => void {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  getSnapshot: () => events,
  getServerSnapshot: () => SEED_EVENTS,

  /** Swap in the persisted copy after mount (no-op on first visit). */
  hydrate() {
    if (hydrated) return;
    hydrated = true;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as CalEvent[];
      if (Array.isArray(parsed)) {
        events = parsed;
        notify();
      }
    } catch {
      // corrupted copy — keep seeds
    }
  },

  /** Wipe the persisted copy and restore the sample events. */
  reset() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // private mode — non-fatal
    }
    events = SEED_EVENTS;
    notify();
  },

  add(event: CalEvent) {
    set([...events, event]);
  },
  update(id: string, patch: Partial<Omit<CalEvent, "id">>) {
    set(events.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  },
  remove(id: string) {
    set(events.filter((e) => e.id !== id));
  },
  get(id: string) {
    return events.find((e) => e.id === id);
  },
};

export function useCalendarEvents(): CalEvent[] {
  return useSyncExternalStore(
    calendarStore.subscribe,
    calendarStore.getSnapshot,
    calendarStore.getServerSnapshot,
  );
}

let counter = 0;
export function newEventId(): string {
  counter += 1;
  return `ev-${Date.now().toString(36)}-${counter}`;
}
