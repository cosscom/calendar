"use client";

/**
 * Event state — one interface, two implementations.
 *
 * `KloqStore` is the commit surface everything renders from and writes to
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
import {
  dateOnlyAfter,
  dateOnlyAt,
  instantAt,
  resolveView,
  type CalEvent,
  type CalEventPatch,
  type StoreId,
} from "./calendar-types";
import { PAYLOAD_VERSION, readPayload, type PayloadV2 } from "./migrate";

/**
 * Sample week, anchored on the Monday-start week containing *today* so the
 * demo always opens on a populated grid. Built through the same
 * `resolveView` arithmetic every other date path uses, so the seeds land on
 * real instants rather than a parallel notion of "day 0".
 *
 * Deliberately exercises every field the model supports — guests with mixed
 * RSVP, a location, a meeting link, free-not-busy, and a read-only all-day
 * span — so the panel's full surface is visible on first load rather than
 * only after you type something in.
 */
export function buildSeedEvents(now: Date = new Date()): CalEvent[] {
  // Monday-first week: column 0 is Monday, matching the shape the sample
  // week has always had
  const w = resolveView("week", 1, now);
  const at = (day: number, min: number) => instantAt(w, day, min);

  return [
    {
      id: "seed-standup", title: "Standup",
      // every weekday — the preset the builder recognises by name
      rrule: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR",
      organizer: "ryan@example.com",
      reminders: [{ minutesBefore: 10 }],
      start: at(0, 9 * 60), end: at(0, 9 * 60 + 30), color: "blue",
      meetingUrl: "https://meet.google.com/eni-hyci-wma",
      attendees: [
        { email: "ryan@example.com", name: "Ryan Patel", status: "accepted" },
        { email: "sam@example.com", name: "Sam Rivera", status: "accepted" },
        { email: "mo@example.com", name: "Mo Haddad", status: "pending" },
      ],
    },
    {
      id: "seed-design", title: "Design review",
      start: at(1, 13 * 60), end: at(1, 14 * 60), color: "violet",
      description: "Walk the drag engine's settle springs frame by frame.",
      organizer: "jules@example.com",
      reminders: [{ minutesBefore: 30 }, { minutesBefore: 0 }],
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
      start: at(2, 10 * 60), end: at(2, 11 * 60 + 30), color: "emerald",
      busy: false,
    },
    {
      id: "seed-interview", title: "Interview — staff eng",
      start: at(2, 15 * 60), end: at(2, 15 * 60 + 45), color: "rose",
      location: "Room 4 — Blackfriars",
      organizer: "sam@example.com",
      reminders: [{ minutesBefore: 15 }, { minutesBefore: 60 * 24, method: "email" }],
      attendees: [
        { email: "candidate@example.com", name: "Alex Moreau", status: "accepted" },
        { email: "ryan@example.com", name: "Ryan Patel", status: "accepted" },
      ],
    },
    {
      // deliberately overlaps the interview and shares a guest with it, so the
      // attendee-aware conflict warning is visible on first load rather than
      // only after you drag something on top of something else
      id: "seed-vendor", title: "Vendor call",
      start: at(2, 15 * 60 + 30), end: at(2, 16 * 60 + 15), color: "amber",
      attendees: [
        { email: "ryan@example.com", name: "Ryan Patel", status: "accepted" },
        { email: "vendor@example.com", name: "Priya Raman", status: "pending" },
      ],
    },
    {
      id: "seed-oneone", title: "1:1 with Ryan",
      // a custom interval, so the summary reads "Every 2 weeks on Thu"
      rrule: "FREQ=WEEKLY;INTERVAL=2;BYDAY=TH",
      start: at(3, 9 * 60 + 30), end: at(3, 10 * 60), color: "amber",
      attendees: [{ email: "ryan@example.com", name: "Ryan Patel", status: "accepted" }],
    },
    {
      id: "seed-lunch", title: "Lunch with Sam",
      start: at(4, 12 * 60), end: at(4, 13 * 60), color: "violet",
      location: "Padella, Borough Market",
      busy: false,
    },
    {
      // Crosses midnight: drawn as two welded segments, Fri 23:00 → Sat 01:30.
      // Nothing else in the seeds does, so without it the split path is
      // invisible on first load.
      id: "seed-release", title: "Release window",
      start: at(4, 23 * 60), end: at(5, 1 * 60 + 30), color: "amber",
      description: "Deploy freeze lifts at 01:30.",
    },
    {
      // Thu + Fri: an inclusive two-day span is an EXCLUSIVE end on Saturday
      id: "seed-ooo", title: "OOO — Croatia", allDay: true,
      // BYWEEKNO is valid RFC 5545 but outside what the builder can express —
      // seeded deliberately so the read-only "Custom rule" degrade path is
      // visible on first load rather than only in theory
      rrule: "FREQ=YEARLY;BYWEEKNO=32",
      start: dateOnlyAt(w, 3), end: dateOnlyAfter(w, 4),
      color: "rose", busy: false, readOnly: true,
    },
  ];
}

/** The default seeds, resolved once at module load. */
export const SEED_EVENTS: CalEvent[] = buildSeedEvents();

/* ── public adapter/seam types ─────────────────────────────────────── */

export interface PersistenceAdapter {
  /** May be async; `null` means "no stored copy" (seeds stay). */
  load(): CalEvent[] | null | Promise<CalEvent[] | null>;
  /** Called only on committed changes — never mid-drag. */
  save(events: CalEvent[]): void | Promise<void>;
  /** Optional: wipe the stored copy (reset falls back to save(seeds)). */
  clear?(): void | Promise<void>;
}

/**
 * Default key, bumped when `CalEvent` moved to real instants. The payload is
 * versioned too (`{ v: 2, events }`) so the next change doesn't need a third
 * key — this one exists because v1 shipped an unversioned bare array.
 */
export const STORAGE_KEY = "kloq:events:v2";

/**
 * Keys we still read from, newest first. Read once, migrated into
 * {@link STORAGE_KEY}, then left alone — we never delete them, so a
 * downgrade or a bug doesn't cost anyone their calendar.
 *
 * `chrono:*` are pre-rename: the project shipped as "chrono" before it was
 * kloq. Dropping them would silently reset every existing install to the
 * sample seeds, which is exactly the failure a rename must not cause.
 */
export const LEGACY_STORAGE_KEYS = [
  "kloq:events:v1",
  "chrono:events:v2",
  "chrono:events:v1",
] as const;

/** @deprecated use {@link LEGACY_STORAGE_KEYS} */
export const LEGACY_STORAGE_KEY = LEGACY_STORAGE_KEYS[0];

const read = (key: string): unknown => {
  const raw = localStorage.getItem(key);
  return raw ? JSON.parse(raw) : undefined;
};

/**
 * localStorage persistence with a one-way v1 → v2 migration.
 *
 * `load()` runs from `hydrate()` in a layout effect and never on the server,
 * so `new Date()` here is safe — and it is the whole input to the migration:
 * a v1 payload has no dates, only week-relative offsets, so its events land
 * on the week containing today. See `lib/migrate`.
 *
 * A migrated payload is written back as v2 immediately, so the reinterpret
 * happens once rather than sliding forward a week at a time.
 */
export function localStorageAdapter(
  key = STORAGE_KEY,
  legacyKeys: readonly string[] | false =
    key === STORAGE_KEY ? LEGACY_STORAGE_KEYS : false,
): PersistenceAdapter {
  const write = (events: CalEvent[]) => {
    const payload: PayloadV2 = { v: PAYLOAD_VERSION, events };
    localStorage.setItem(key, JSON.stringify(payload));
  };
  return {
    load() {
      try {
        let result = readPayload(read(key));
        // nothing under our key — is there an older payload to rescue?
        let rescued = false;
        if (result === null && legacyKeys) {
          for (const legacy of legacyKeys) {
            const raw = read(legacy);
            if (raw === undefined) continue;
            result = readPayload(raw);
            if (result !== null) {
              rescued = true;
              break;
            }
          }
        }
        if (result === null) return null;
        if (result.migrated || rescued) {
          try {
            write(result.events);
          } catch {
            // quota / private mode — the migration still applies in memory
          }
        }
        return result.events;
      } catch {
        return null; // corrupted / private mode — keep seeds
      }
    },
    save(events) {
      try {
        write(events);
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

/**
 * Merge a patch onto an event. The cast is the price of a patch type over a
 * discriminated union: `{ ...timed, allDay: true, start: "2026-08-07" }` is a
 * legal thing to ask for (that is how a timed event becomes all-day), but TS
 * can't see the two halves of the change land together.
 */
const applyPatch = (e: CalEvent, patch: CalEventPatch): CalEvent =>
  ({ ...e, ...patch }) as CalEvent;

export type KloqChange =
  | { type: "add"; event: CalEvent }
  | { type: "update"; id: string; patch: CalEventPatch; prev: CalEvent }
  | { type: "remove"; event: CalEvent }
  | { type: "reset" }
  /**
   * Several mutations that happened together — a multi-event paste, a bulk
   * delete, a recolour of a selection. ONE change, so it is one persistence
   * write, one `onCommit` call, and one undo step.
   *
   * `changes` is in application order and never itself contains a batch.
   */
  | { type: "batch"; changes: KloqChange[] };

/**
 * A single mutation inside a {@link KloqStore.batch}. Deliberately narrower
 * than `KloqChange`: a caller says *what to do*, the store fills in the
 * `prev`/`event` a change carries.
 */
export type KloqBatchOp =
  | { type: "add"; event: CalEvent }
  | { type: "update"; id: StoreId; patch: CalEventPatch }
  | { type: "remove"; id: StoreId };

/**
 * Optimistic seam — commits apply instantly; if this rejects, the store
 * reverts the change and reports the affected ids so the UI can play the
 * revert animation.
 */
export type OnCommit = (change: KloqChange) => void | Promise<void>;
/**
 * Called with the affected ids immediately BEFORE the revert is applied —
 * the UI can capture pre-revert geometry and FLIP the block back with a
 * spring instead of teleporting.
 */
export type OnReverted = (ids: string[]) => void;

export interface KloqStore {
  subscribe(l: () => void): () => void;
  getSnapshot(): CalEvent[];
  getServerSnapshot(): CalEvent[];
  /** Swap in the persisted copy after mount (uncontrolled only; no-op otherwise). */
  hydrate(): void;
  reset(): void;
  add(event: CalEvent): void;
  update(id: StoreId, patch: CalEventPatch): void;
  remove(id: StoreId): void;
  /**
   * Apply several mutations as ONE committed change.
   *
   * Not sugar. Calling `add` in a loop produces N persistence writes, N
   * `onCommit` calls and — because history records one entry per committed
   * change — N undo steps, so pasting three events would take three ⌘Z to
   * put back. It is also outright broken in controlled mode, where the store
   * facade closes over the `events` array from the current render: the second
   * `add` in a loop computes its next state from the array the first one
   * already superseded, and the first event is lost.
   *
   * Ops apply in order against the running array, so a batch may update
   * something it just added. An empty op list is a no-op that notifies
   * nothing.
   */
  batch(ops: readonly KloqBatchOp[]): void;
  get(id: StoreId): CalEvent | undefined;
}

/**
 * History hooks — implemented by InternalStore only. The history layer
 * records before/after snapshots per committed change and replays them via
 * `replaceAll`, which persists + notifies but skips the change listener and
 * the optimistic seam (an undo is not a new commit to re-record).
 */
export interface HistoryCapableStore extends KloqStore {
  setChangeListener(
    l:
      | ((change: KloqChange, before: CalEvent[], after: CalEvent[]) => void)
      | null,
  ): void;
  replaceAll(events: CalEvent[]): void;
}

export function isHistoryCapable(
  store: KloqStore,
): store is HistoryCapableStore {
  return store instanceof InternalStore;
}

interface Seam {
  onCommit?: OnCommit;
  onReverted?: OnReverted;
}

/**
 * Fold a batch into a next-state array plus the change record that describes
 * it. Shared by both store implementations so "what a batch means" is defined
 * once. Ops that name a missing id are skipped rather than throwing — the
 * same forgiveness `update`/`remove` already have.
 */
function foldBatch(
  events: CalEvent[],
  ops: readonly KloqBatchOp[],
): { next: CalEvent[]; changes: KloqChange[]; ids: string[] } {
  let next = events;
  const changes: KloqChange[] = [];
  const ids: string[] = [];
  for (const op of ops) {
    if (op.type === "add") {
      next = [...next, op.event];
      changes.push({ type: "add", event: op.event });
      ids.push(op.event.id);
      continue;
    }
    const prev = next.find((e) => e.id === op.id);
    if (!prev) continue;
    if (op.type === "update") {
      next = next.map((e) => (e.id === op.id ? applyPatch(e, op.patch) : e));
      changes.push({ type: "update", id: op.id, patch: op.patch, prev });
    } else {
      next = next.filter((e) => e.id !== op.id);
      changes.push({ type: "remove", event: prev });
    }
    ids.push(op.id);
  }
  return { next, changes, ids };
}

/* ── uncontrolled ──────────────────────────────────────────────────── */

export class InternalStore implements KloqStore {
  private events: CalEvent[];
  private readonly seeds: CalEvent[];
  private hydrated = false;
  private listeners = new Set<() => void>();
  private changeListener:
    | ((change: KloqChange, before: CalEvent[], after: CalEvent[]) => void)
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
  private commit(change: KloqChange, revert: CalEvent[], ids: string[]) {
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

  update(id: string, patch: CalEventPatch) {
    const prev = this.get(id);
    if (!prev) return;
    const revert = this.events;
    this.set(this.events.map((e) => (e.id === id ? applyPatch(e, patch) : e)));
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

  batch(ops: readonly KloqBatchOp[]) {
    const revert = this.events;
    const { next, changes, ids } = foldBatch(revert, ops);
    if (changes.length === 0) return;
    this.set(next);
    const change: KloqChange = { type: "batch", changes };
    this.changeListener?.(change, revert, this.events);
    this.commit(change, revert, ids);
  }

  /* ── history hooks (HistoryCapableStore) ─────────────────────────── */

  setChangeListener(
    l:
      | ((change: KloqChange, before: CalEvent[], after: CalEvent[]) => void)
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
): KloqStore {
  const commit = (change: KloqChange, revert: CalEvent[], ids: string[]) => {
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
      onEventsChange(events.map((e) => (e.id === id ? applyPatch(e, patch) : e)));
      commit({ type: "update", id, patch, prev }, events, [id]);
    },
    remove(id) {
      const event = events.find((e) => e.id === id);
      if (!event) return;
      onEventsChange(events.filter((e) => e.id !== id));
      commit({ type: "remove", event }, events, [id]);
    },
    batch(ops) {
      const { next, changes, ids } = foldBatch(events, ops);
      if (changes.length === 0) return;
      onEventsChange(next);
      commit({ type: "batch", changes }, events, ids);
    },
  };
}

/* ── React bindings ────────────────────────────────────────────────── */

export function useStoreEvents(store: KloqStore): CalEvent[] {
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
