import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CalEvent, TimedCalEvent } from "./calendar-types";
import { parseInstant, wallMinutesBetween } from "./calendar-types";
import {
  InternalStore,
  SEED_EVENTS,
  STORAGE_KEY,
  buildSeedEvents,
  controlledStore,
  isHistoryCapable,
  localStorageAdapter,
  newEventId,
  type KloqChange,
  type PersistenceAdapter,
} from "./calendar-store";
import { applyPlan } from "./recurrence";
import { configureStorage } from "./storage";

const event = (patch: Partial<TimedCalEvent> = {}): CalEvent => ({
  id: "a",
  title: "A",
  start: "2026-02-09T09:00:00Z",
  end: "2026-02-09T10:00:00Z",
  color: "blue",
  ...patch,
});

const seeds = [
  event({ id: "a" }),
  event({
    id: "b",
    title: "B",
    start: "2026-02-10T09:00:00Z",
    end: "2026-02-10T10:00:00Z",
  }),
];

/** Records every change the history layer would see. */
function recorder(store: InternalStore) {
  const calls: Array<{
    change: KloqChange;
    before: CalEvent[];
    after: CalEvent[];
  }> = [];
  store.setChangeListener((change, before, after) =>
    calls.push({ change, before, after }),
  );
  return calls;
}

describe("InternalStore — snapshots and subscription", () => {
  it("starts on the seeds and keeps a stable server snapshot", () => {
    const store = new InternalStore(seeds, false);
    expect(store.getSnapshot()).toBe(seeds);
    expect(store.getServerSnapshot()).toBe(seeds);

    store.add(event({ id: "c" }));
    // The server snapshot stays the seeds so hydration can't mismatch.
    expect(store.getServerSnapshot()).toBe(seeds);
    expect(store.getSnapshot()).not.toBe(seeds);
  });

  it("notifies subscribers on every mutation and stops after unsubscribe", () => {
    const store = new InternalStore(seeds, false);
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    store.add(event({ id: "c" }));
    store.update("c", { title: "C!" });
    store.remove("c");
    expect(listener).toHaveBeenCalledTimes(3);

    unsubscribe();
    store.add(event({ id: "d" }));
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it("returns a new array identity per mutation (useSyncExternalStore contract)", () => {
    const store = new InternalStore(seeds, false);
    const first = store.getSnapshot();
    store.add(event({ id: "c" }));
    const second = store.getSnapshot();
    expect(second).not.toBe(first);
    expect(first).toEqual(seeds); // previous snapshot is not mutated
  });
});

describe("InternalStore — transitions and KloqChange payloads", () => {
  it("add appends and reports the added event", () => {
    const store = new InternalStore(seeds, false);
    const calls = recorder(store);
    const added = event({ id: "c", title: "C" });

    store.add(added);

    expect(store.getSnapshot().map((e) => e.id)).toEqual(["a", "b", "c"]);
    expect(store.get("c")).toBe(added);
    expect(calls).toHaveLength(1);
    expect(calls[0].change).toEqual({ type: "add", event: added });
    expect(calls[0].before).toEqual(seeds);
    expect(calls[0].after.map((e) => e.id)).toEqual(["a", "b", "c"]);
  });

  it("update merges the patch and reports the previous event", () => {
    const store = new InternalStore(seeds, false);
    const calls = recorder(store);

    store.update("b", { title: "Renamed", start: "2026-02-10T11:00:00Z" });

    expect(store.get("b")).toEqual(
      event({
        id: "b",
        title: "Renamed",
        start: "2026-02-10T11:00:00Z",
        end: "2026-02-10T10:00:00Z",
      }),
    );
    expect(calls[0].change).toEqual({
      type: "update",
      id: "b",
      patch: { title: "Renamed", start: "2026-02-10T11:00:00Z" },
      prev: seeds[1],
    });
    // `prev` is the untouched object, so history can replay it verbatim.
    expect((calls[0].change as { prev: CalEvent }).prev.title).toBe("B");
  });

  it("update on an unknown id is a silent no-op", () => {
    const store = new InternalStore(seeds, false);
    const calls = recorder(store);
    const listener = vi.fn();
    store.subscribe(listener);

    store.update("nope", { title: "x" });

    expect(store.getSnapshot()).toBe(seeds);
    expect(calls).toHaveLength(0);
    expect(listener).not.toHaveBeenCalled();
  });

  it("remove drops the event and reports it whole", () => {
    const store = new InternalStore(seeds, false);
    const calls = recorder(store);

    store.remove("a");

    expect(store.getSnapshot().map((e) => e.id)).toEqual(["b"]);
    expect(store.get("a")).toBeUndefined();
    expect(calls[0].change).toEqual({ type: "remove", event: seeds[0] });
  });

  it("remove on an unknown id is a silent no-op", () => {
    const store = new InternalStore(seeds, false);
    const calls = recorder(store);
    store.remove("nope");
    expect(store.getSnapshot()).toBe(seeds);
    expect(calls).toHaveLength(0);
  });

  it("reset restores the original seeds and reports before/after", () => {
    const store = new InternalStore(seeds, false);
    store.add(event({ id: "c" }));
    store.remove("a");
    const calls = recorder(store);

    store.reset();

    expect(store.getSnapshot()).toBe(seeds);
    expect(calls).toHaveLength(1);
    expect(calls[0].change).toEqual({ type: "reset" });
    expect(calls[0].before.map((e) => e.id)).toEqual(["b", "c"]);
    expect(calls[0].after).toBe(seeds);
  });

  it("replaceAll persists and notifies but records no change", () => {
    const save = vi.fn();
    const adapter: PersistenceAdapter = { load: () => null, save };
    const store = new InternalStore(seeds, adapter);
    const calls = recorder(store);
    const listener = vi.fn();
    store.subscribe(listener);

    const next = [event({ id: "z" })];
    store.replaceAll(next);

    expect(store.getSnapshot()).toBe(next);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(next);
    expect(calls).toHaveLength(0); // an undo is not a new commit
  });

  it("is history-capable; the controlled facade is not", () => {
    expect(isHistoryCapable(new InternalStore(seeds, false))).toBe(true);
    expect(isHistoryCapable(controlledStore(seeds, () => {}))).toBe(false);
  });
});

describe("InternalStore — persistence", () => {
  it("saves the committed array on add/update/remove", () => {
    const save = vi.fn();
    const store = new InternalStore(seeds, { load: () => null, save });

    store.add(event({ id: "c" }));
    store.update("c", { title: "C" });
    store.remove("a");

    expect(save).toHaveBeenCalledTimes(3);
    expect(save.mock.calls[2][0].map((e: CalEvent) => e.id)).toEqual(["b", "c"]);
  });

  it("does not touch an adapter when persistence is off", () => {
    const store = new InternalStore(seeds, false);
    store.hydrate(); // no-op
    store.reset();
    expect(store.getSnapshot()).toBe(seeds);
  });

  it("hydrate swaps in a synchronous stored copy exactly once", () => {
    const stored = [event({ id: "stored" })];
    const load = vi.fn(() => stored);
    const store = new InternalStore(seeds, { load, save: () => {} });
    const listener = vi.fn();
    store.subscribe(listener);

    store.hydrate();
    store.hydrate(); // idempotent

    expect(load).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot()).toBe(stored);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("hydrate keeps the seeds when the adapter has no stored copy", () => {
    const store = new InternalStore(seeds, { load: () => null, save: () => {} });
    const listener = vi.fn();
    store.subscribe(listener);

    store.hydrate();

    expect(store.getSnapshot()).toBe(seeds);
    expect(listener).not.toHaveBeenCalled();
  });

  it("hydrate awaits an async load, rendering seeds until it resolves", async () => {
    const stored = [event({ id: "stored" })];
    let resolve!: (v: CalEvent[] | null) => void;
    const store = new InternalStore(seeds, {
      load: () => new Promise<CalEvent[] | null>((r) => (resolve = r)),
      save: () => {},
    });

    store.hydrate();
    expect(store.getSnapshot()).toBe(seeds);

    resolve(stored);
    await vi.waitFor(() => expect(store.getSnapshot()).toBe(stored));
  });

  it("hydrate survives a rejected async load", async () => {
    const store = new InternalStore(seeds, {
      load: () => Promise.reject(new Error("offline")),
      save: () => {},
    });
    store.hydrate();
    await Promise.resolve();
    await Promise.resolve();
    expect(store.getSnapshot()).toBe(seeds);
  });

  it("reset prefers clear() and falls back to save(seeds)", () => {
    const clear = vi.fn();
    const save = vi.fn();
    new InternalStore(seeds, { load: () => null, save, clear }).reset();
    expect(clear).toHaveBeenCalledTimes(1);
    expect(save).not.toHaveBeenCalled();

    const save2 = vi.fn();
    new InternalStore(seeds, { load: () => null, save: save2 }).reset();
    expect(save2).toHaveBeenCalledWith(seeds);
  });
});

describe("InternalStore — optimistic commit seam", () => {
  it("keeps the change when onCommit resolves", async () => {
    const onCommit = vi.fn(() => Promise.resolve());
    const store = new InternalStore(seeds, false, { onCommit });

    store.add(event({ id: "c" }));
    await Promise.resolve();

    expect(onCommit).toHaveBeenCalledWith({
      type: "add",
      event: expect.objectContaining({ id: "c" }),
    });
    expect(store.getSnapshot().map((e) => e.id)).toEqual(["a", "b", "c"]);
  });

  it("reverts an add when onCommit rejects, announcing the ids first", async () => {
    const order: string[] = [];
    const onReverted = vi.fn((ids: string[]) => order.push(`reverted:${ids}`));
    const store = new InternalStore(seeds, false, {
      onCommit: () => Promise.reject(new Error("500")),
      onReverted,
    });
    store.subscribe(() => order.push(`snapshot:${store.getSnapshot().length}`));

    store.add(event({ id: "c" }));
    await vi.waitFor(() =>
      expect(store.getSnapshot().map((e) => e.id)).toEqual(["a", "b"]),
    );

    expect(onReverted).toHaveBeenCalledWith(["c"]);
    // onReverted fires BEFORE the store swaps back, so the UI can FLIP.
    expect(order).toEqual(["snapshot:3", "reverted:c", "snapshot:2"]);
  });

  it("reverts an update to the pre-commit event", async () => {
    const store = new InternalStore(seeds, false, {
      onCommit: () => Promise.reject(new Error("500")),
    });

    store.update("b", { title: "Renamed" });
    expect(store.get("b")!.title).toBe("Renamed");

    await vi.waitFor(() => expect(store.get("b")!.title).toBe("B"));
    expect(store.getSnapshot()).toBe(seeds);
  });

  it("restores a removed event when the commit rejects", async () => {
    const onReverted = vi.fn();
    const store = new InternalStore(seeds, false, {
      onCommit: () => Promise.reject(new Error("500")),
      onReverted,
    });

    store.remove("a");
    await vi.waitFor(() => expect(store.get("a")).toBeDefined());
    expect(onReverted).toHaveBeenCalledWith(["a"]);
  });

  it("treats a synchronous onCommit as always-successful", () => {
    const onCommit = vi.fn();
    const onReverted = vi.fn();
    const store = new InternalStore(seeds, false, { onCommit, onReverted });

    store.add(event({ id: "c" }));

    expect(store.getSnapshot()).toHaveLength(3);
    expect(onReverted).not.toHaveBeenCalled();
  });

  it("passes reset through the seam without a revert path", () => {
    const onCommit = vi.fn();
    const store = new InternalStore(seeds, false, { onCommit });
    store.reset();
    expect(onCommit).toHaveBeenCalledWith({ type: "reset" });
  });
});

describe("controlledStore", () => {
  it("applies a recurrence plan as one batch, not op by op", () => {
    // Op-by-op, the facade recomputes each op from the render's `events`,
    // so the add would silently discard the update before it.
    const onEventsChange = vi.fn();
    const store = controlledStore(seeds, onEventsChange);
    applyPlan(store, {
      ops: [
        { type: "update", id: "a", patch: { exdates: ["2026-02-16T09:00:00Z"] } },
        { type: "add", event: event({ id: "detached", title: "A (detached)" }) },
      ],
    });
    expect(onEventsChange).toHaveBeenCalledTimes(1);
    const next: CalEvent[] = onEventsChange.mock.calls[0][0];
    expect(next.map((e) => e.id)).toEqual(["a", "b", "detached"]);
    expect((next[0] as { exdates?: string[] }).exdates).toEqual(["2026-02-16T09:00:00Z"]);
  });

  it("pushes every mutation through onEventsChange without mutating the input", () => {
    const onEventsChange = vi.fn();
    const store = controlledStore(seeds, onEventsChange);

    store.add(event({ id: "c" }));
    expect(onEventsChange.mock.calls[0][0].map((e: CalEvent) => e.id)).toEqual([
      "a",
      "b",
      "c",
    ]);

    store.update("a", { title: "A!" });
    expect(onEventsChange.mock.calls[1][0][0].title).toBe("A!");

    store.remove("a");
    expect(onEventsChange.mock.calls[2][0].map((e: CalEvent) => e.id)).toEqual([
      "b",
    ]);

    // The consumer's array is untouched — the facade never writes to it.
    expect(seeds.map((e) => e.id)).toEqual(["a", "b"]);
  });

  it("ignores mutations to unknown ids", () => {
    const onEventsChange = vi.fn();
    const store = controlledStore(seeds, onEventsChange);
    store.update("nope", { title: "x" });
    store.remove("nope");
    expect(onEventsChange).not.toHaveBeenCalled();
  });

  it("pushes the previous array back when the commit rejects", async () => {
    const onEventsChange = vi.fn();
    const onReverted = vi.fn();
    const store = controlledStore(seeds, onEventsChange, {
      onCommit: () => Promise.reject(new Error("500")),
      onReverted,
    });

    store.add(event({ id: "c" }));
    await vi.waitFor(() => expect(onEventsChange).toHaveBeenCalledTimes(2));

    expect(onEventsChange.mock.calls[1][0]).toBe(seeds);
    expect(onReverted).toHaveBeenCalledWith(["c"]);
  });

  it("reset is inert — the consumer owns it", () => {
    const onEventsChange = vi.fn();
    const store = controlledStore(seeds, onEventsChange);
    store.reset();
    store.hydrate();
    expect(onEventsChange).not.toHaveBeenCalled();
    expect(store.getSnapshot()).toBe(seeds);
    expect(store.getServerSnapshot()).toBe(seeds);
  });
});

describe("localStorageAdapter", () => {
  let backing: Record<string, string>;

  beforeEach(() => {
    backing = {};
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => backing[k] ?? null,
      setItem: (k: string, v: string) => {
        backing[k] = v;
      },
      removeItem: (k: string) => {
        delete backing[k];
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns null when nothing is stored", () => {
    expect(localStorageAdapter().load()).toBeNull();
  });

  it("round-trips a saved array under the default key, versioned", () => {
    const adapter = localStorageAdapter();
    adapter.save(seeds);
    expect(JSON.parse(backing[STORAGE_KEY])).toEqual({ v: 2, events: seeds });
    expect(adapter.load()).toEqual(seeds);
  });

  it("honours a custom key", () => {
    const adapter = localStorageAdapter("custom:key");
    adapter.save(seeds);
    expect(Object.keys(backing)).toEqual(["custom:key"]);
    expect(localStorageAdapter().load()).toBeNull(); // default key untouched
  });

  it("falls back to seeds on corrupt JSON", () => {
    backing[STORAGE_KEY] = "{not json";
    expect(localStorageAdapter().load()).toBeNull();
  });

  it("falls back to seeds when the payload is the wrong shape", () => {
    for (const raw of ["null", '"a string"', "42", '{"events": []}']) {
      backing[STORAGE_KEY] = raw;
      expect(localStorageAdapter().load()).toBeNull();
    }
  });

  it("refuses a payload from a NEWER version rather than half-reading it", () => {
    backing[STORAGE_KEY] = JSON.stringify({ v: 3, events: seeds });
    expect(localStorageAdapter().load()).toBeNull();
  });

  it("accepts an empty event list as a real stored copy", () => {
    backing[STORAGE_KEY] = JSON.stringify({ v: 2, events: [] });
    expect(localStorageAdapter().load()).toEqual([]);
  });

  it("drops individual malformed events but keeps the good ones", () => {
    backing[STORAGE_KEY] = JSON.stringify({
      v: 2,
      events: [seeds[0], { id: "bad" }, null, { ...seeds[1], start: "nope" }],
    });
    expect(localStorageAdapter().load()).toEqual([seeds[0]]);
  });

  /* ── v1 migration ────────────────────────────────────────────────── */

  it("migrates a bare array found under the v2 key too", () => {
    // Defensive: a v1 build writing to a v2 key shouldn't be possible, but
    // an unversioned array is unambiguously v1 whatever key it's under.
    backing[STORAGE_KEY] = JSON.stringify([
      { id: "a", title: "A", color: "blue", dayIndex: 1, startMin: 60, endMin: 120 },
    ]);
    const loaded = localStorageAdapter().load() as CalEvent[];
    expect(loaded).toHaveLength(1);
    expect(loaded[0].start).toMatch(/T01:00:00/);
  });

  it("still applies the migration in memory when the write-back fails", () => {
    backing[STORAGE_KEY] = JSON.stringify([
      { id: "a", title: "A", color: "blue", dayIndex: 0, startMin: 0, endMin: 60 },
    ]);
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => backing[k] ?? null,
      setItem: () => {
        throw new Error("quota");
      },
      removeItem: () => {},
    });
    expect(localStorageAdapter().load()).toHaveLength(1);
  });

  it("survives a throwing localStorage (private mode / quota)", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("quota");
      },
      removeItem: () => {
        throw new Error("denied");
      },
    });
    const adapter = localStorageAdapter();
    expect(adapter.load()).toBeNull();
    expect(() => adapter.save(seeds)).not.toThrow();
    expect(() => adapter.clear!()).not.toThrow();
  });

  it("clear removes only the stored copy", () => {
    const adapter = localStorageAdapter();
    adapter.save(seeds);
    backing["other"] = "keep";
    adapter.clear!();
    expect(backing).toEqual({ other: "keep" });
  });
});

describe("newEventId", () => {
  it("produces unique prefixed ids", () => {
    const ids = Array.from({ length: 50 }, newEventId);
    expect(new Set(ids).size).toBe(50);
    for (const id of ids) expect(id).toMatch(/^ev-[0-9a-f-]{32,36}$/);
  });
});

describe("SEED_EVENTS", () => {
  it("are well-formed: unique ids, parseable instants, ordered ends", () => {
    expect(new Set(SEED_EVENTS.map((e) => e.id)).size).toBe(SEED_EVENTS.length);
    for (const e of SEED_EVENTS) {
      expect(Number.isNaN(parseInstant(e.start))).toBe(false);
      expect(Number.isNaN(parseInstant(e.end))).toBe(false);
      expect(wallMinutesBetween(e.start, e.end)).toBeGreaterThan(0);
    }
  });

  it("all-day seeds are date-only with an EXCLUSIVE end", () => {
    const ooo = SEED_EVENTS.find((e) => e.allDay)!;
    expect(ooo).toBeDefined();
    expect(ooo.start).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(ooo.end).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // Thu + Fri inclusive → exclusive end on Saturday → three days' worth
    expect(wallMinutesBetween(ooo.start, ooo.end)).toBe(2 * 1440);
  });

  it("timed seeds are offset-qualified and stay inside their own day", () => {
    for (const e of SEED_EVENTS) {
      if (e.allDay) continue;
      expect(e.start).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(Z|[+-]\d{2}:\d{2})$/);
      expect(wallMinutesBetween(e.start, e.end)).toBeLessThanOrEqual(1440);
    }
  });

  it("land on the Monday-start week containing the date they were built for", () => {
    const built = buildSeedEvents(new Date(2026, 1, 11)); // a Wednesday
    const standup = built.find((e) => e.id === "seed-standup")!;
    const start = new Date(parseInstant(standup.start));
    expect(start.getFullYear()).toBe(2026);
    expect(start.getMonth()).toBe(1);
    expect(start.getDate()).toBe(9); // Mon 9 Feb
    expect(start.getHours()).toBe(9);

    const ooo = built.find((e) => e.id === "seed-ooo")!;
    expect(ooo.start).toBe("2026-02-12"); // Thu
    expect(ooo.end).toBe("2026-02-14"); // exclusive: Sat
  });

  it("are rebuilt around whatever today is, not a fixed week", () => {
    const a = buildSeedEvents(new Date(2026, 1, 11));
    const b = buildSeedEvents(new Date(2026, 5, 11));
    expect(a[0].start).not.toBe(b[0].start);
    expect(a.map((e) => e.id)).toEqual(b.map((e) => e.id));
  });
});

describe("localStorageAdapter — no legacy rescue", () => {
  const stub = (store: Record<string, string>) =>
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => void (store[k] = v),
      removeItem: (k: string) => void delete store[k],
    });

  it("never reads a pre-rename key: another user's data must not resurface", () => {
    const store: Record<string, string> = {
      "chrono:events:v2": JSON.stringify({ v: 2, events: [seeds[0]] }),
      "kloq:events:v1": JSON.stringify([
        { id: "b", title: "B", color: "blue", dayIndex: 0, startMin: 0, endMin: 60 },
      ]),
    };
    stub(store);
    expect(localStorageAdapter().load()).toBeNull();
    expect(store[STORAGE_KEY]).toBeUndefined();
    vi.unstubAllGlobals();
  });

  it("follows the configured prefix and switch", () => {
    const store: Record<string, string> = {};
    stub(store);
    configureStorage("acme-7");
    localStorageAdapter().save(seeds);
    expect(Object.keys(store)).toEqual(["acme-7:events:v2"]);
    configureStorage(false);
    localStorageAdapter().save([]);
    expect(localStorageAdapter().load()).toBeNull();
    expect(Object.keys(store)).toEqual(["acme-7:events:v2"]);
    configureStorage(undefined);
    vi.unstubAllGlobals();
  });
});

describe("persistence timing — a custom adapter keeps the per-commit contract", () => {
  const typed = (store: InternalStore, text: string) => {
    for (let i = 1; i <= text.length; i++) store.update("a", { title: text.slice(0, i) });
  };

  it("calls save synchronously, once per commit, with that commit's state", () => {
    const save = vi.fn();
    const store = new InternalStore(seeds, { load: () => null, save });

    store.update("a", { title: "S" });
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0][0].title).toBe("S");

    typed(store, "Standup");
    expect(save).toHaveBeenCalledTimes(8);
    expect(save.mock.calls.map((c) => c[0][0].title)).toEqual([
      "S", "S", "St", "Sta", "Stan", "Stand", "Standu", "Standup",
    ]);
    expect(save).toHaveBeenLastCalledWith(store.getSnapshot());
  });

  it("lets a throwing save surface from the commit, not from a timer", () => {
    vi.useFakeTimers();
    try {
      const store = new InternalStore(seeds, {
        load: () => null,
        save: () => {
          throw new Error("disk full");
        },
      });
      expect(() => store.update("a", { title: "x" })).toThrow("disk full");
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("has nothing to flush", () => {
    const save = vi.fn();
    const store = new InternalStore(seeds, { load: () => null, save });
    store.update("a", { title: "x" });
    store.flush();
    expect(save).toHaveBeenCalledTimes(1);
    expect(() => new InternalStore(seeds, false).flush()).not.toThrow();
  });
});

describe("persistence timing — the built-in adapter batches its own writes", () => {
  let backing: Record<string, string>;
  let setItem: ReturnType<typeof vi.fn>;
  const titleIn = (key: string) => JSON.parse(backing[key]).events[0].title;
  const typed = (store: InternalStore, text: string) => {
    for (let i = 1; i <= text.length; i++) store.update("a", { title: text.slice(0, i) });
  };

  beforeEach(() => {
    vi.useFakeTimers();
    backing = {};
    setItem = vi.fn((k: string, v: string) => void (backing[k] = v));
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => backing[k] ?? null,
      setItem,
      removeItem: (k: string) => void delete backing[k],
    });
  });

  afterEach(() => {
    vi.runAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    configureStorage(undefined);
  });

  it("writes once per burst, with the final state", () => {
    const store = new InternalStore(seeds, localStorageAdapter());
    const listener = vi.fn();
    store.subscribe(listener);

    typed(store, "Standup");
    expect(listener).toHaveBeenCalledTimes(7);
    expect(setItem).not.toHaveBeenCalled();

    vi.runAllTimers();
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(titleIn(STORAGE_KEY)).toBe("Standup");
  });

  it("waits for a pause, but never longer than the cap", () => {
    const store = new InternalStore(seeds, localStorageAdapter());
    for (let i = 0; i < 30; i++) {
      store.update("a", { title: `t${i}` });
      vi.advanceTimersByTime(100);
    }
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(titleIn(STORAGE_KEY)).toBe("t19");
    vi.advanceTimersByTime(300);
    expect(setItem).toHaveBeenCalledTimes(2);
    expect(titleIn(STORAGE_KEY)).toBe("t29");
  });

  it("flush writes the queued state now, once", () => {
    const store = new InternalStore(seeds, localStorageAdapter());
    store.flush();
    expect(setItem).not.toHaveBeenCalled();

    typed(store, "ab");
    store.flush();
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(titleIn(STORAGE_KEY)).toBe("ab");

    vi.runAllTimers();
    store.flush();
    expect(setItem).toHaveBeenCalledTimes(1);
  });

  it("flushes on pagehide and when the tab is hidden", () => {
    const win = new EventTarget();
    const doc = Object.assign(new EventTarget(), { visibilityState: "visible" });
    vi.stubGlobal("window", win);
    vi.stubGlobal("document", doc);
    const store = new InternalStore(seeds, localStorageAdapter());

    typed(store, "ab");
    win.dispatchEvent(new Event("pagehide"));
    expect(titleIn(STORAGE_KEY)).toBe("ab");

    typed(store, "abc");
    doc.dispatchEvent(new Event("visibilitychange"));
    expect(titleIn(STORAGE_KEY)).toBe("ab"); // still visible
    doc.visibilityState = "hidden";
    doc.dispatchEvent(new Event("visibilitychange"));
    expect(titleIn(STORAGE_KEY)).toBe("abc");

    // nothing queued: the listeners are gone and the timer is spent
    win.dispatchEvent(new Event("pagehide"));
    vi.runAllTimers();
    expect(setItem).toHaveBeenCalledTimes(2);
  });

  it("a second store on the same key reads the latest, flushed or not", () => {
    const first = new InternalStore(seeds, localStorageAdapter());
    typed(first, "latest");
    expect(setItem).not.toHaveBeenCalled();

    const second = new InternalStore(seeds, localStorageAdapter());
    second.hydrate();
    expect(second.get("a")!.title).toBe("latest");
    expect(setItem).toHaveBeenCalledTimes(1);
  });

  it("reset drops the queued write, so a stale copy can't land after it", () => {
    const store = new InternalStore(seeds, localStorageAdapter());
    typed(store, "ab");
    store.reset();
    vi.runAllTimers();
    expect(setItem).not.toHaveBeenCalled();
    expect(backing[STORAGE_KEY]).toBeUndefined();
  });

  it("writes under the prefix in force at the commit", () => {
    configureStorage("tenant-a");
    const store = new InternalStore(seeds, localStorageAdapter());
    typed(store, "ab");
    configureStorage("tenant-b");
    vi.runAllTimers();
    expect(Object.keys(backing)).toEqual(["tenant-a:events:v2"]);
    expect(titleIn("tenant-a:events:v2")).toBe("ab");
  });

  it("swallows a failed write the way the synchronous write did", () => {
    setItem.mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    const store = new InternalStore(seeds, localStorageAdapter());
    expect(() => typed(store, "ab")).not.toThrow();
    expect(() => vi.runAllTimers()).not.toThrow();
    expect(() => store.flush()).not.toThrow();
    expect(store.get("a")!.title).toBe("ab");
  });

  it("still fires onCommit once per change", () => {
    const onCommit = vi.fn();
    const store = new InternalStore(seeds, localStorageAdapter(), { onCommit });
    typed(store, "abc");
    expect(onCommit).toHaveBeenCalledTimes(3);
  });
});
