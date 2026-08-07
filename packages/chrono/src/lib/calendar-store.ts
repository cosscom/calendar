"use client";

/**
 * Event state — one interface, two implementations.
 *
 * `ChronoStore` is the commit surface everything renders from and writes to
 * (engine commit callbacks, the event panel, reset). Mutations here are by
 * definition COMMITTED changes — the drag engine never touches the store
 * mid-gesture — so persistence and the optimistic `onCommit` seam hang off
 * exactly this boundary.
 *
 * - Uncontrolled: `InternalStore`, hydration-safe (server snapshot is the
 *   seeds; a persistence adapter's copy swaps in after mount, sync or async).
 * - Controlled: a facade over `events` + `onEventsChange` — the consumer owns
 *   the array; the internal store is switched off entirely.
 */

import { useSyncExternalStore } from "react";
import type { CalEvent } from "./calendar-types";

/**
 * Sample week. Deliberately exercises every field the model supports —
 * guests with mixed RSVP, a location, a meeting link, free-not-busy, and a
 * read-only event — so the panel's full surface is visible on first load
 * rather than only after you type something in.
 */
export const SEED_EVENTS: CalEvent[] = [
  {
    id: "seed-standup", title: "Standup",
    startMin: 9 * 60, endMin: 9 * 60 + 30, dayIndex: 0, color: "blue",
    meetingUrl: "https://meet.google.com/eni-hyci-wma",
    attendees: [
      { email: "ryan@example.com", name: "Ryan Patel", status: "accepted" },
      { email: "sam@example.com", name: "Sam Rivera", status: "accepted" },
      { email: "mo@example.com", name: "Mo Haddad", status: "pending" },
    ],
  },
  {
    id: "seed-design", title: "Design review",
    startMin: 13 * 60, endMin: 14 * 60, dayIndex: 1, color: "violet",
    description: "Walk the drag engine's settle springs frame by frame.",
    meetingUrl: "https://meet.google.com/qtr-bxfm-pod",
    attendees: [
      { email: "ryan@example.com", name: "Ryan Patel", status: "accepted" },
      { email: "jules@example.com", name: "Jules Okafor", status: "tentative" },
      { email: "dana@example.com", name: "Dana Ito", status: "declined" },
      { email: "notes@example.com", name: "Design notes", optional: true },
    ],
  },
  {
    id: "seed-deep", title: "Deep work",
    startMin: 10 * 60, endMin: 11 * 60 + 30, dayIndex: 2, color: "emerald",
    busy: false,
  },
  {
    id: "seed-interview", title: "Interview — staff eng",
    startMin: 15 * 60, endMin: 15 * 60 + 45, dayIndex: 2, color: "rose",
    location: "Room 4 — Blackfriars",
    attendees: [
      { email: "candidate@example.com", name: "Alex Moreau", status: "accepted" },
      { email: "ryan@example.com", name: "Ryan Patel", status: "accepted" },
    ],
  },
  {
    id: "seed-oneone", title: "1:1 with Ryan",
    startMin: 9 * 60 + 30, endMin: 10 * 60, dayIndex: 3, color: "amber",
    attendees: [{ email: "ryan@example.com", name: "Ryan Patel", status: "accepted" }],
  },
  {
    id: "seed-lunch", title: "Lunch with Sam",
    startMin: 12 * 60, endMin: 13 * 60, dayIndex: 4, color: "violet",
    location: "Padella, Borough Market",
    busy: false,
  },
  {
    id: "seed-ooo", title: "OOO — Croatia",
    startMin: 0, endMin: 0, dayIndex: 3, endDayIndex: 4, allDay: true,
    color: "rose", busy: false, readOnly: true,
  },
];

/* ── public adapter/seam types ─────────────────────────────────────── */

export interface PersistenceAdapter {
  /** May be async; `null` means "no stored copy" (seeds stay). */
  load(): CalEvent[] | null | Promise<CalEvent[] | null>;
  /** Called only on committed changes — never mid-drag. */
  save(events: CalEvent[]): void | Promise<void>;
  /** Optional: wipe the stored copy (reset falls back to save(seeds)). */
  clear?(): void | Promise<void>;
}

export function localStorageAdapter(
  key = "chrono:events:v1",
): PersistenceAdapter {
  return {
    load() {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as CalEvent[];
        return Array.isArray(parsed) ? parsed : null;
      } catch {
        return null; // corrupted / private mode — keep seeds
      }
    },
    save(events) {
      try {
        localStorage.setItem(key, JSON.stringify(events));
      } catch {
        // quota / private mode — non-fatal
      }
    },
    clear() {
      try {
        localStorage.removeItem(key);
      } catch {
        // non-fatal
      }
    },
  };
}

export type ChronoChange =
  | { type: "add"; event: CalEvent }
  | { type: "update"; id: string; patch: Partial<Omit<CalEvent, "id">>; prev: CalEvent }
  | { type: "remove"; event: CalEvent }
  | { type: "reset" };

/**
 * Optimistic seam — commits apply instantly; if this rejects, the store
 * reverts the change and reports the affected ids so the UI can play the
 * revert animation.
 */
export type OnCommit = (change: ChronoChange) => void | Promise<void>;
/**
 * Called with the affected ids immediately BEFORE the revert is applied —
 * the UI can capture pre-revert geometry and FLIP the block back with a
 * spring instead of teleporting.
 */
export type OnReverted = (ids: string[]) => void;

export interface ChronoStore {
  subscribe(l: () => void): () => void;
  getSnapshot(): CalEvent[];
  getServerSnapshot(): CalEvent[];
  /** Swap in the persisted copy after mount (uncontrolled only; no-op otherwise). */
  hydrate(): void;
  reset(): void;
  add(event: CalEvent): void;
  update(id: string, patch: Partial<Omit<CalEvent, "id">>): void;
  remove(id: string): void;
  get(id: string): CalEvent | undefined;
}

/**
 * History hooks — implemented by InternalStore only. The history layer
 * records before/after snapshots per committed change and replays them via
 * `replaceAll`, which persists + notifies but skips the change listener and
 * the optimistic seam (an undo is not a new commit to re-record).
 */
export interface HistoryCapableStore extends ChronoStore {
  setChangeListener(
    l:
      | ((change: ChronoChange, before: CalEvent[], after: CalEvent[]) => void)
      | null,
  ): void;
  replaceAll(events: CalEvent[]): void;
}

export function isHistoryCapable(
  store: ChronoStore,
): store is HistoryCapableStore {
  return store instanceof InternalStore;
}

interface Seam {
  onCommit?: OnCommit;
  onReverted?: OnReverted;
}

/* ── uncontrolled ──────────────────────────────────────────────────── */

export class InternalStore implements ChronoStore {
  private events: CalEvent[];
  private readonly seeds: CalEvent[];
  private hydrated = false;
  private listeners = new Set<() => void>();
  private changeListener:
    | ((change: ChronoChange, before: CalEvent[], after: CalEvent[]) => void)
    | null = null;

  constructor(
    seeds: CalEvent[],
    private adapter: PersistenceAdapter | false,
    private seam: Seam = {},
  ) {
    this.seeds = seeds;
    this.events = seeds;
  }

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  getSnapshot = () => this.events;
  getServerSnapshot = () => this.seeds;
  get = (id: string) => this.events.find((e) => e.id === id);

  private notify() {
    for (const l of this.listeners) l();
  }

  private set(next: CalEvent[]) {
    this.events = next;
    if (this.adapter) void this.adapter.save(next);
    this.notify();
  }

  /** Run the optimistic seam; on rejection restore `revert` for the ids. */
  private commit(change: ChronoChange, revert: CalEvent[], ids: string[]) {
    const p = this.seam.onCommit?.(change);
    if (!p || typeof (p as Promise<void>).then !== "function") return;
    (p as Promise<void>).catch(() => {
      this.seam.onReverted?.(ids); // pre-revert: geometry capture
      this.set(revert);
    });
  }

  hydrate() {
    if (this.hydrated || !this.adapter) return;
    this.hydrated = true;
    const result = this.adapter.load();
    const apply = (loaded: CalEvent[] | null) => {
      if (loaded) {
        this.events = loaded;
        this.notify();
      }
    };
    if (result && typeof (result as Promise<unknown>).then === "function") {
      // async load — seeds render until it resolves
      void (result as Promise<CalEvent[] | null>).then(apply).catch(() => {});
    } else {
      apply(result as CalEvent[] | null);
    }
  }

  reset() {
    const before = this.events;
    if (this.adapter) {
      if (this.adapter.clear) void this.adapter.clear();
      else void this.adapter.save(this.seeds);
    }
    this.events = this.seeds;
    this.notify();
    this.changeListener?.({ type: "reset" }, before, this.events);
    this.seam.onCommit?.({ type: "reset" });
  }

  add(event: CalEvent) {
    const revert = this.events;
    this.set([...this.events, event]);
    this.changeListener?.({ type: "add", event }, revert, this.events);
    this.commit({ type: "add", event }, revert, [event.id]);
  }

  update(id: string, patch: Partial<Omit<CalEvent, "id">>) {
    const prev = this.get(id);
    if (!prev) return;
    const revert = this.events;
    this.set(this.events.map((e) => (e.id === id ? { ...e, ...patch } : e)));
    this.changeListener?.({ type: "update", id, patch, prev }, revert, this.events);
    this.commit({ type: "update", id, patch, prev }, revert, [id]);
  }

  remove(id: string) {
    const event = this.get(id);
    if (!event) return;
    const revert = this.events;
    this.set(this.events.filter((e) => e.id !== id));
    this.changeListener?.({ type: "remove", event }, revert, this.events);
    this.commit({ type: "remove", event }, revert, [id]);
  }

  /* ── history hooks (HistoryCapableStore) ─────────────────────────── */

  setChangeListener(
    l:
      | ((change: ChronoChange, before: CalEvent[], after: CalEvent[]) => void)
      | null,
  ) {
    this.changeListener = l;
  }

  /** History replay — persists + notifies, but records nothing new. */
  replaceAll(events: CalEvent[]) {
    this.set(events);
  }
}

/* ── controlled ────────────────────────────────────────────────────── */

/**
 * Facade over `events` + `onEventsChange`. Recreated every render with the
 * current array; subscription is inert because React re-renders arrive
 * through props. The optimistic seam still applies — reverts push the
 * previous array back through `onEventsChange`.
 */
export function controlledStore(
  events: CalEvent[],
  onEventsChange: (events: CalEvent[]) => void,
  seam: Seam = {},
): ChronoStore {
  const commit = (change: ChronoChange, revert: CalEvent[], ids: string[]) => {
    const p = seam.onCommit?.(change);
    if (!p || typeof (p as Promise<void>).then !== "function") return;
    (p as Promise<void>).catch(() => {
      seam.onReverted?.(ids); // pre-revert: geometry capture
      onEventsChange(revert);
    });
  };
  return {
    subscribe: () => () => {},
    getSnapshot: () => events,
    getServerSnapshot: () => events,
    hydrate() {},
    reset() {
      // controlled reset is the consumer's business; no-op here
    },
    get: (id) => events.find((e) => e.id === id),
    add(event) {
      onEventsChange([...events, event]);
      commit({ type: "add", event }, events, [event.id]);
    },
    update(id, patch) {
      const prev = events.find((e) => e.id === id);
      if (!prev) return;
      onEventsChange(events.map((e) => (e.id === id ? { ...e, ...patch } : e)));
      commit({ type: "update", id, patch, prev }, events, [id]);
    },
    remove(id) {
      const event = events.find((e) => e.id === id);
      if (!event) return;
      onEventsChange(events.filter((e) => e.id !== id));
      commit({ type: "remove", event }, events, [id]);
    },
  };
}

/* ── React bindings ────────────────────────────────────────────────── */

export function useStoreEvents(store: ChronoStore): CalEvent[] {
  return useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot,
  );
}

let counter = 0;
export function newEventId(): string {
  counter += 1;
  return `ev-${Date.now().toString(36)}-${counter}`;
}
