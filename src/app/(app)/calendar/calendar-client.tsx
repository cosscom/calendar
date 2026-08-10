"use client";

/**
 * The client half of `/calendar`: everything `<Kloq>` needs that a Server
 * Component cannot hold — the live event array, the calendar registry, and the
 * optimistic seam that turns a committed gesture into a server action.
 *
 * ## The seam, in one paragraph
 *
 * `<Kloq>` is CONTROLLED here (`events` + `onEventsChange`), because a range
 * fetch has to be able to push events *in*, and the uncontrolled store's
 * `persistence.load()` fires exactly once. Controlled mode keeps the whole
 * optimistic contract: the store applies the change to our array immediately,
 * calls `onCommit`, and — if that promise rejects — pushes the pre-change
 * array back through `onEventsChange` and plays the revert spring. So every
 * failure path in this file ends in a `throw`. Returning a failure quietly
 * would leave the UI showing a change the database never took.
 *
 * ## Ids
 *
 * The server mints event ids; the component mints its own on create. The
 * component's id stays authoritative for the whole session: rewriting it to
 * the server's mid-flight would yank the event out from under the open panel
 * (selection is keyed by id), closing it before the user can type a title.
 * Instead every server call translates through `aliases` (temp → server) and
 * `pending` (temp → the in-flight create, so an edit or delete issued before
 * the create lands waits for it rather than racing it), and a range fetch maps
 * server ids back to temp ids before merging. A reload starts from server ids
 * and needs no translation.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, Settings } from "lucide-react";

import {
  Kloq,
  localZone,
  registerCalendarAccount,
  registerCommands,
  type CalEvent,
  type CalendarColor,
  type CalEventPatch,
  type Keymap,
  type KloqChange,
} from "kloq";

import { Button } from "@/components/ui/button";
import { ToastProvider, toastManager } from "@/components/ui/toast";
import { KloqWordmark } from "@/components/kloq-wordmark";
import { signOut } from "@/lib/auth-client";

import { PeopleSurface } from "../people/people-surface";

import {
  createEventAction,
  deleteEventAction,
  listEventsAction,
  setTimeZonesAction,
  setViewPreferencesAction,
  updateEventAction,
} from "./actions";
import { TimeZonesDialog } from "./timezones-dialog";
import { requestSyncAction } from "./connections-actions";
import type {
  ActionResult,
  CreateEventPayload,
  EventExtrasDTO,
  EventWhenDTO,
  UpdateEventPayload,
} from "./types";

/** The account id every kloq-native calendar is registered under. */
const ACCOUNT_ID = "kloq";

/**
 * How far past the edge of the loaded window a fetch reaches. Generous on
 * purpose: a month view is six weeks wide, so anything narrower would refetch
 * on nearly every arrow press. Over-fetching a quiet calendar is free; a
 * request per navigation is not.
 */
const OVERFETCH_MS = 6 * 7 * 24 * 60 * 60 * 1000;

export interface CalendarClientProps {
  /** The account heading in the calendar list — the signed-in user's email. */
  accountLabel: string;
  /* A calendar always has a colour — `CalEvent["color"]` is optional (absent
     = "inherit the calendar's") and would be the wrong type here. */
  calendars: { id: string; name: string; color: CalendarColor }[];
  defaultCalendarId: string | null;
  /** IANA zone the grid is drawn in; null = the device's own. From settings. */
  displayTimeZone: string | null;
  /** Extra IANA zones shown as gutter columns beside the hour axis. */
  secondaryTimeZones: string[];
  /**
   * The viewer's own zone, echoed back from the `kloq-tz` cookie — the
   * server's stand-in for `Intl` until the browser can speak. `null` on the
   * very first visit only.
   */
  browserTimeZone: string | null;
  /** 0 Sunday · 1 Monday · 6 Saturday; null = the calendar's default. */
  weekStartsOn: number | null;
  /** null = the calendar's default (shown). */
  showWeekends: boolean | null;
  /** null = the calendar's default (shown). */
  showDeclinedEvents: boolean | null;
  /** Keyboard overrides — the kloq action vocabulary, stored server-side. */
  keymap: Record<string, string | null>;
  initialEvents: CalEvent[];
  /** The window `initialEvents` was read for, as ISO instants. */
  initialWindow: { start: string; end: string };
  /** Provider connections; each groups the mirrored calendar ids it owns. */
  connections: {
    id: string;
    provider: string;
    label: string;
    calendarIds: string[];
  }[];
  /** `PEOPLE_BETA=1` on the server — shows the "Pro preview" captions. */
  peopleBeta?: boolean;
}

/* ── change → wire ─────────────────────────────────────────────────── */

/**
 * A title the domain will accept.
 *
 * Every create gesture in the component starts the event with `title: ""` and
 * lets the user name it afterwards — but an empty title is not a thing the
 * domain stores (`invalidTitle`), so the very first commit of every new event
 * would be rejected and reverted, and creating an event would visibly not work.
 * The same applies to clearing the title of an existing one.
 *
 * So the placeholder is substituted here, at the boundary. `"Untitled"` is not
 * a word we picked: it is what the component ALREADY renders in place of an
 * empty title (`all-day-chip.tsx`, `clipboard.ts`, `ics.ts`), so the block says
 * the same thing before and after a reload. Anything else — including the
 * package's `UNTITLED` ("New event", which belongs to quick-add parsing) — would
 * make the event appear to rename itself on refresh.
 *
 * This is a translation decision, which is what this layer is for; the
 * alternative is a domain that accepts blank titles, and "an event with no name
 * is called *Untitled*" is a presentation rule, not an invariant.
 */
const UNTITLED_TITLE = "Untitled";

const titleOrPlaceholder = (title: string): string =>
  title.trim() || UNTITLED_TITLE;

/** A `CalEvent`'s `when`, in the shape the actions take. */
function whenOf(event: CalEvent): EventWhenDTO {
  return event.allDay
    ? { allDay: true, start: event.start, end: event.end }
    : { allDay: false, start: event.start, end: event.end };
}

/** The optional event-model fields the server now persists, as one bag. */
const EXTRA_KEYS = [
  "location",
  "meetingUrl",
  "organizer",
  "attendees",
  "reminders",
  "busy",
  "rrule",
  "exdates",
  "recurrenceId",
  "timeZone",
] as const;

function extrasOf(event: CalEvent): EventExtrasDTO | undefined {
  const extras: Record<string, unknown> = {};
  for (const key of EXTRA_KEYS) {
    const value = event[key];
    if (value !== undefined) extras[key] = value;
  }
  return Object.keys(extras).length > 0 ? (extras as EventExtrasDTO) : undefined;
}

const touchesExtras = (patch: CalEventPatch): boolean =>
  EXTRA_KEYS.some((key) => key in patch);

/**
 * The component's `CalEventPatch` folded into the server's `UpdateEventPayload`.
 *
 * Two things are load-bearing. First, only keys the patch actually carried are
 * forwarded — `"title" in patch` rather than `patch.title !== undefined`, so
 * clearing a description sends `null` instead of being mistaken for "no
 * change". Second, `when` is derived from the *merged* event rather than from
 * the patch: a resize sends only `end`, but the domain takes a `when` as an
 * indivisible pair, and the pre-patch `start` is the correct other half.
 *
 * The optional event-model fields (attendees, reminders, rrule, location…)
 * ride along as one `extras` bag whenever any of them changed.
 */
function toUpdatePayload(
  patch: CalEventPatch,
  prev: CalEvent,
): UpdateEventPayload {
  const merged = { ...prev, ...patch } as CalEvent;
  const payload: UpdateEventPayload = {};

  if ("title" in patch) payload.title = titleOrPlaceholder(merged.title);
  if ("description" in patch) payload.description = merged.description ?? null;
  if ("color" in patch) payload.color = merged.color;
  if ("calendarId" in patch && merged.calendarId) {
    payload.calendarId = merged.calendarId;
  }
  if ("start" in patch || "end" in patch || "allDay" in patch) {
    payload.when = whenOf(merged);
  }
  // Any touched extra sends the MERGED bag — the server replaces it whole.
  if (touchesExtras(patch)) payload.extras = extrasOf(merged) ?? null;

  return payload;
}

/** The three writes a change can decompose into. */
interface ChangeOps {
  add(event: CalEvent): Promise<ActionResult<unknown>>;
  update(
    id: string,
    patch: CalEventPatch,
    prev: CalEvent,
  ): Promise<ActionResult<unknown>>;
  remove(id: string): Promise<ActionResult<unknown>>;
}

/**
 * One committed change, pushed to the server.
 *
 * Module-level rather than a `useCallback`, because it recurses: a batch folds
 * back into this same function, and a hook cannot refer to itself before it is
 * declared. The three writes arrive as arguments instead, which also makes the
 * dispatch testable without a React tree.
 *
 * A batch applies in order and stops at the first failure. The component
 * reverts a batch whole, so a partial failure leaves the server ahead of the UI
 * for the ops that did land — the next navigation's range fetch reconciles it.
 * Fixing that properly needs a transactional use case, which is a scheduling
 * concern and not something this layer may invent.
 */
async function applyChangeWith(
  change: KloqChange,
  ops: ChangeOps,
): Promise<ActionResult<unknown>> {
  switch (change.type) {
    case "add":
      return ops.add(change.event);
    case "update":
      return ops.update(change.id, change.patch, change.prev);
    case "remove":
      return ops.remove(change.event.id);
    case "batch": {
      for (const inner of change.changes) {
        const result = await applyChangeWith(inner, ops);
        if (!result.ok) return result;
      }
      return { ok: true, data: null };
    }
    case "reset":
      // Controlled mode has no reset — the store's own `reset()` is a no-op
      // here — and "delete everything" is not a gesture we want to make one
      // keystroke away from.
      return { ok: true, data: null };
  }
}

/* ── undo/redo (controlled mode = host-owned history) ──────────────── */

/**
 * The inverse of a committed change: undoing means COMMITTING the inverse
 * through the same pipeline (locally and to the server), so history stays a
 * plain stack of changes rather than snapshots.
 */
function invertChange(change: KloqChange): KloqChange | null {
  switch (change.type) {
    case "add":
      return { type: "remove", event: change.event };
    case "remove":
      return { type: "add", event: change.event };
    case "update": {
      const inverse: Record<string, unknown> = {};
      for (const key of Object.keys(change.patch)) {
        inverse[key] = change.prev[key as keyof CalEvent];
      }
      return {
        type: "update",
        id: change.id,
        patch: inverse as CalEventPatch,
        prev: { ...change.prev, ...change.patch } as CalEvent,
      };
    }
    case "batch": {
      const inverses = change.changes
        .map(invertChange)
        .filter((c): c is KloqChange => c !== null)
        .reverse();
      return inverses.length > 0 ? { type: "batch", changes: inverses } : null;
    }
    case "reset":
      return null;
  }
}

/** Apply a change to the local array — the optimistic half of an undo/redo. */
function applyChangeToEvents(
  events: CalEvent[],
  change: KloqChange,
): CalEvent[] {
  switch (change.type) {
    case "add":
      return [...events.filter((e) => e.id !== change.event.id), change.event];
    case "remove":
      return events.filter((e) => e.id !== change.event.id);
    case "update":
      return events.map((e) =>
        e.id === change.id ? ({ ...e, ...change.patch } as CalEvent) : e,
      );
    case "batch":
      return change.changes.reduce(applyChangeToEvents, events);
    case "reset":
      return events;
  }
}

const HISTORY_LIMIT = 100;

/**
 * Monotonically increasing mutation stamp (module scope — one calendar per
 * page). A fetch snapshots it at start; if it moved by the time the response
 * arrives, the response predates a local change and MUST NOT be merged —
 * merging would "delete" an event created mid-flight or snap a moved one
 * back. The next freshen pass re-reads instead.
 */
let mutationEpoch = 0;
const bumpEpoch = () => {
  mutationEpoch += 1;
};

/** Does the event's own interval touch `[start, end)`? Recurring masters
 * recur past their row interval, so they count whenever they've started. */
function overlapsWindow(
  event: CalEvent,
  window: { start: Date; end: Date },
): boolean {
  const start = new Date(
    event.allDay ? `${event.start}T00:00:00Z` : event.start,
  );
  if (event.rrule) return start < window.end;
  const end = new Date(event.allDay ? `${event.end}T00:00:00Z` : event.end);
  return start < window.end && end > window.start;
}

/* ── component ─────────────────────────────────────────────────────── */

export function CalendarClient({
  accountLabel,
  calendars,
  defaultCalendarId,
  displayTimeZone,
  secondaryTimeZones,
  browserTimeZone,
  weekStartsOn,
  showWeekends,
  showDeclinedEvents,
  keymap,
  initialEvents,
  initialWindow,
  connections,
  peopleBeta = false,
}: CalendarClientProps) {
  const router = useRouter();
  const [events, setEvents] = useState<CalEvent[]>(initialEvents);

  /* ── time zones ──────────────────────────────────────────────────────
     Owned as state (seeded from the server prefs) rather than read straight
     off props: a change made in the dialog has to redraw the grid NOW, not
     after a refresh. The server action runs behind the optimistic update
     and a failure rolls it back. */
  const [tzOpen, setTzOpen] = useState(false);
  const [tz, setTz] = useState({
    display: displayTimeZone ?? "",
    secondary: secondaryTimeZones,
  });
  const changeTimeZones = useCallback(
    (display: string, secondary: string[]) => {
      const prev = tz;
      setTz({ display, secondary });
      void setTimeZonesAction(display || null, secondary).then((result) => {
        if (!result.ok) {
          setTz(prev);
          toastManager.add({
            title: "Couldn't save time zones",
            description: result.error.message,
          });
        }
      });
    },
    [tz],
  );
  const openTimeZones = useCallback(() => setTzOpen(true), []);
  /** "Customize shortcuts…" in the "?" sheet → the Preferences pane. */
  const openKeybindSettings = useCallback(
    () => router.push("/settings?tab=preferences"),
    [router],
  );

  /* The device zone. Seeded from the cookie the server already rendered
     with — NOT from `Intl` — so the first client render agrees with the
     server's HTML; that agreement is what `ssr` below stands on. The effect
     then reports the real zone: same value in the steady state, a corrective
     repaint for a traveler or a first visit, and a refreshed cookie either
     way so the NEXT load server-renders correctly. */
  const [deviceZone, setDeviceZone] = useState(browserTimeZone ?? "");
  useEffect(() => {
    const zone = localZone();
    if (!zone) return;
    /* Reading `Intl` during render instead would desync the first client
       render from the server HTML — this is the one place the browser is
       allowed to correct the cookie's guess, and it must happen after
       hydration. A no-op set in the steady state (same zone) re-renders
       nothing. */
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDeviceZone(zone);
    document.cookie = `kloq-tz=${zone}; path=/; max-age=31536000; samesite=lax`;
  }, []);

  /* What the grid is actually drawn in: the explicit preference, else the
     device zone. Always naming a zone (rather than leaving the prop unset)
     is what lets the gutter's zone columns and corner labels server-render. */
  const effectiveZone = tz.display || deviceZone || undefined;

  /* ⌘K completeness: the corner labels are the pointing device's way in;
     this is the keyboard's. */
  useEffect(
    () =>
      registerCommands({
        id: "app:time-zones",
        label: "Change time zones…",
        keywords: "timezone time zone clock world secondary display",
        group: "Preferences",
        run: () => setTzOpen(true),
      }),
    [],
  );

  /* Temporary create ids → the server ids that replaced them. */
  const aliases = useRef(new Map<string, string>());
  /* Temporary create ids → the create still in flight for them. */
  const pending = useRef(new Map<string, Promise<string>>());

  /**
   * The range currently believed to be loaded. A ref, not state: widening it
   * must not re-render, and the fetch it guards is fired from a callback that
   * would otherwise need it in a dependency array and refire on every change.
   */
  const loaded = useRef({
    start: new Date(initialWindow.start),
    end: new Date(initialWindow.end),
  });

  /*
   * The whole "integration": one account holding the user's kloq-native
   * calendars. `provider` is a free-text tag the component never branches on —
   * when Google arrives in milestone 3 it registers alongside this, with the
   * same call and a different string, and nothing here changes.
   *
   * The registry is module-level state in the package, so the unregister on
   * unmount is not optional: without it a sign-out followed by a sign-in as
   * someone else would leave the first user's calendars in the sidebar.
   */
  const registryKey = JSON.stringify([
    calendars,
    defaultCalendarId,
    accountLabel,
    connections,
  ]);
  useEffect(() => {
    const mirrored = new Set(connections.flatMap((c) => c.calendarIds));
    const byId = new Map(calendars.map((c) => [c.id, c]));

    const cleanups = [
      registerCalendarAccount(
        {
          id: ACCOUNT_ID,
          label: accountLabel,
          provider: "kloq",
          providerLabel: "kloq",
          isDefault: true,
          defaultCalendarId: defaultCalendarId ?? undefined,
        },
        ...calendars
          .filter((c) => !mirrored.has(c.id))
          .map((c) => ({
            id: c.id,
            name: c.name,
            color: c.color,
            isDefault: c.id === defaultCalendarId,
          })),
      ),
      ...connections.map((connection) =>
        registerCalendarAccount(
          {
            id: `${connection.provider}:${connection.id}`,
            label: connection.label,
            provider: connection.provider,
            providerLabel:
              connection.provider === "ics" ? "Calendar feed" : "Google Calendar",
          },
          ...connection.calendarIds
            .map((id) => byId.get(id))
            .filter((c): c is NonNullable<typeof c> => Boolean(c))
            .map((c) => ({
              id: c.id,
              name: c.name,
              color: c.color,
              // Feed calendars can't be written to; keep them out of pickers.
              ...(connection.provider === "ics" ? { readOnly: true } : {}),
            })),
        ),
      ),
    ];
    return () => cleanups.forEach((cleanup) => cleanup());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- registryKey is the serialised form of the inputs
  }, [registryKey]);

  /* ── id reconciliation ───────────────────────────────────────────── */

  /**
   * The server id for a component id: itself for anything the server already
   * knows, the alias for a create that has landed, and — for a create still on
   * the wire — whatever that create resolves to. A rejected create falls back
   * to the original id, which is harmless: the event it named has just been
   * reverted out of the store.
   */
  const resolveId = useCallback(async (id: string): Promise<string> => {
    const inFlight = pending.current.get(id);
    if (inFlight) {
      try {
        return await inFlight;
      } catch {
        return id;
      }
    }
    return aliases.current.get(id) ?? id;
  }, []);

  /* ── the three writes ────────────────────────────────────────────── */

  const applyAdd = useCallback(
    async (event: CalEvent): Promise<ActionResult<unknown>> => {
      let settle!: (serverId: string) => void;
      let reject!: () => void;
      const landed = new Promise<string>((res, rej) => {
        settle = res;
        reject = () => rej(new Error("create failed"));
      });
      // resolveId is the only consumer and it catches; this keeps a create that
      // fails with nothing else waiting on it from becoming an unhandled
      // rejection.
      landed.catch(() => {});
      pending.current.set(event.id, landed);

      const payload: CreateEventPayload = {
        title: titleOrPlaceholder(event.title),
        when: whenOf(event),
        description: event.description,
        color: event.color,
        extras: extrasOf(event),
        calendarId: event.calendarId,
      };

      let result: ActionResult<CalEvent>;
      try {
        result = await createEventAction(payload);
      } catch (error) {
        pending.current.delete(event.id);
        reject();
        throw error;
      }

      pending.current.delete(event.id);
      if (!result.ok) {
        reject();
        return result;
      }

      const serverId = result.data.id;
      // The array keeps the temp id — rewriting it here would unmount the
      // panel the user is typing the title into. `mergeEvents` maps fetched
      // copies back through this alias instead.
      aliases.current.set(event.id, serverId);
      settle(serverId);
      return result;
    },
    [],
  );

  const applyUpdate = useCallback(
    async (
      id: string,
      patch: CalEventPatch,
      prev: CalEvent,
    ): Promise<ActionResult<unknown>> => {
      const payload = toUpdatePayload(patch, prev);
      // A patch that touched only fields the server doesn't store is a
      // successful no-op, not a round-trip.
      if (Object.keys(payload).length === 0) return { ok: true, data: null };
      return updateEventAction(await resolveId(id), payload);
    },
    [resolveId],
  );

  const applyRemove = useCallback(
    async (id: string): Promise<ActionResult<unknown>> =>
      deleteEventAction(await resolveId(id)),
    [resolveId],
  );

  const applyChange = useCallback(
    (change: KloqChange) =>
      applyChangeWith(change, {
        add: applyAdd,
        update: applyUpdate,
        remove: applyRemove,
      }),
    [applyAdd, applyUpdate, applyRemove],
  );

  /* Inverse-change stacks; refs because pushing must not re-render. */
  const undoStack = useRef<KloqChange[]>([]);
  const redoStack = useRef<KloqChange[]>([]);

  const onCommit = useCallback(
    async (change: KloqChange) => {
      bumpEpoch();
      let result: ActionResult<unknown>;
      try {
        result = await applyChange(change);
      } catch {
        result = {
          ok: false,
          error: {
            type: "NetworkError",
            message: "Couldn't reach the server.",
          },
        };
      }

      if (!result.ok) {
        toastManager.add({
          title: "Couldn't save",
          description: `${result.error.message} The change was reverted.`,
        });
        // The rejection IS the revert. Nothing else undoes the optimistic
        // change the store already applied.
        throw new Error(result.error.message);
      }

      const inverse = invertChange(change);
      if (inverse) {
        undoStack.current.push(inverse);
        if (undoStack.current.length > HISTORY_LIMIT) undoStack.current.shift();
        redoStack.current = [];
      }
    },
    [applyChange],
  );

  /* ── undo/redo ───────────────────────────────────────────────────── */

  /**
   * Undo = optimistically apply the stored inverse, then commit it through
   * the same server ops. A failed commit re-applies the inverse's inverse
   * (the original change), so the UI never drifts from the database.
   */
  const applyHistory = useCallback(
    async (from: KloqChange[], to: KloqChange[]) => {
      const change = from.pop();
      if (!change) return;
      const inverse = invertChange(change);

      // Optimistic on both fronts: the array AND the opposite stack move
      // now, so ⌘Z immediately followed by ⇧⌘Z works. A failed server
      // commit retracts both.
      setEvents((prev) => applyChangeToEvents(prev, change));
      if (inverse) to.push(inverse);

      let result: ActionResult<unknown>;
      try {
        result = await applyChange(change);
      } catch {
        result = {
          ok: false,
          error: { type: "NetworkError", message: "Couldn't reach the server." },
        };
      }

      if (!result.ok) {
        if (inverse) {
          const at = to.lastIndexOf(inverse);
          if (at !== -1) to.splice(at, 1);
          setEvents((prev) => applyChangeToEvents(prev, inverse));
        }
        toastManager.add({
          title: "Couldn't undo",
          description: result.error.message,
        });
      }
    },
    [applyChange],
  );

  const onUndo = useCallback(() => {
    bumpEpoch();
    void applyHistory(undoStack.current, redoStack.current);
  }, [applyHistory]);
  const onRedo = useCallback(() => {
    bumpEpoch();
    void applyHistory(redoStack.current, undoStack.current);
  }, [applyHistory]);

  /* ── reads ───────────────────────────────────────────────────────── */

  /**
   * Merge a fetched window in. The server wins on any id it returned — and
   * on any id it DIDN'T: an event we hold that overlaps the fetched window
   * but is absent from the response was deleted elsewhere (another tab, an
   * inbound sync), so it goes. Events outside the window are kept (a fetch
   * for August says nothing about September), as are in-flight creates the
   * server can't know about yet.
   */
  const mergeEvents = useCallback(
    (fetched: CalEvent[], window: { start: Date; end: Date }) => {
      setEvents((prev) => {
        // A fetched copy of an event created this session comes back under
        // its server id; fold it back to the temp id the UI still uses, or
        // the merge would drop the temp copy and re-add it under a new id —
        // which is a duplicate to the user and a vanished selection to kloq.
        const toTempId = new Map(
          [...aliases.current].map(([temp, server]) => [server, temp]),
        );
        fetched = fetched.map((e) => {
          const tempId = toTempId.get(e.id);
          return tempId ? { ...e, id: tempId } : e;
        });
        const fetchedIds = new Set(fetched.map((e) => e.id));
        const kept = prev.filter((e) => {
          if (fetchedIds.has(e.id)) return false; // replaced by the fresh copy
          if (pending.current.has(e.id)) return true; // create still in flight
          return !overlapsWindow(e, window); // absent + inside = deleted
        });
        return [...kept, ...fetched];
      });
    },
    [],
  );

  /**
   * Fetch a window and merge it — unless a mutation raced the fetch, in
   * which case the stale response is DISCARDED (merging it would "delete" an
   * event created mid-flight, or snap a moved one back). Whatever external
   * change that response carried arrives with the next freshen pass.
   */
  const fetchAndMerge = useCallback(
    (window: { start: Date; end: Date }): Promise<boolean> => {
      const startedAt = mutationEpoch;
      return listEventsAction(
        window.start.toISOString(),
        window.end.toISOString(),
      ).then((result) => {
        if (!result.ok) return false;
        if (mutationEpoch === startedAt) mergeEvents(result.data, window);
        return true;
      });
    },
    [mergeEvents],
  );

  /** The range the user is looking at right now — what a focus refetch reloads. */
  const visible = useRef<{ start: Date; end: Date } | null>(null);

  const onRangeChange = useCallback(
    (start: Date, end: Date) => {
      visible.current = { start, end };
      const have = loaded.current;
      if (start >= have.start && end <= have.end) return;

      const nextStart =
        start < have.start ? new Date(start.getTime() - OVERFETCH_MS) : have.start;
      const nextEnd =
        end > have.end ? new Date(end.getTime() + OVERFETCH_MS) : have.end;

      // Widen BEFORE awaiting: the component fires this on every step, and an
      // un-widened window would queue a fetch per arrow press.
      loaded.current = { start: nextStart, end: nextEnd };

      void fetchAndMerge({ start: nextStart, end: nextEnd })
        .then((ok) => {
          if (!ok) {
            loaded.current = have; // let the next navigation retry
            toastManager.add({ title: "Couldn't load events" });
          }
        })
        .catch(() => {
          loaded.current = have;
        });
    },
    [fetchAndMerge],
  );

  /* Freshness loop: nudge the server-side sync (drain + inbound, debounced
     per connection), then revalidate what's on screen shortly after so the
     synced rows appear. Runs on focus and on a slow interval while visible —
     this is what makes Google → kloq flow in without webhooks or a manual
     "Sync now", locally and in production alike. */
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;

    const revalidate = () => {
      const range = visible.current;
      if (range) void fetchAndMerge(range);
    };

    const freshen = () => {
      if (document.visibilityState !== "visible") return;
      void requestSyncAction()
        .then(() => {
          // the sync is async server-side; give it a beat before re-reading
          timer = setTimeout(revalidate, 4_000);
        })
        .catch(() => {});
      revalidate();
    };

    freshen();
    const interval = setInterval(freshen, 60_000);
    window.addEventListener("focus", freshen);
    document.addEventListener("visibilitychange", freshen);
    return () => {
      clearInterval(interval);
      if (timer) clearTimeout(timer);
      window.removeEventListener("focus", freshen);
      document.removeEventListener("visibilitychange", freshen);
    };
  }, [fetchAndMerge]);

  /* ── chrome ──────────────────────────────────────────────────────── */

  const handleSignOut = useCallback(() => {
    void signOut().then(() => {
      router.push("/sign-in");
      router.refresh();
    });
  }, [router]);

  return (
    <ToastProvider position="bottom-center">
      <div className="flex h-dvh flex-col">
        <Kloq
          events={events}
          onEventsChange={setEvents}
          displayTimeZone={effectiveZone}
          timeZones={tz.secondary}
          onTimeZonesClick={openTimeZones}
          /* SSR of the event layer stands on three server-known inputs: the
             events (serialized above), the zone (preference or cookie), and
             the anchor — `<Kloq>`'s own default, "today in the display
             zone", which both sides compute identically once the zone is
             named. The zone is only known once the cookie exists, so the
             first-ever visit falls back to the deferred client render. */
          ssr={Boolean(displayTimeZone || browserTimeZone)}
          weekStartsOn={weekStartsOn ?? 1}
          showDeclinedEvents={showDeclinedEvents ?? true}
          /* "Show weekends" is a VIEW, not a prop: off means a 5-day week
             (the demo's mapping). `defaultView` seeds it; the switcher owns
             it after that, and picking week/5 from the switcher writes the
             preference back so the two never disagree on the next load. */
          defaultView={showWeekends === false ? 5 : "week"}
          onViewChange={(v) => {
            if (v === "week" && showWeekends === false)
              void setViewPreferencesAction({ showWeekends: true });
            else if (v === 5 && showWeekends !== false)
              void setViewPreferencesAction({ showWeekends: false });
          }}
          keymap={keymap as Keymap}
          onCustomizeKeybinds={openKeybindSettings}
          onCommit={onCommit}
          onUndo={onUndo}
          onRedo={onRedo}
          onRangeChange={onRangeChange}
          currentUserEmail={accountLabel}
          className="min-h-0 flex-1"
        >
          <Kloq.Toolbar>
            <h1 className="shrink-0">
              <Link href="/" className="text-foreground">
                <KloqWordmark className="h-5" />
              </Link>
            </h1>
            <div className="flex items-center gap-2">
              <Kloq.Nav />
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Settings"
                render={<Link href="/settings" />}
              >
                <Settings />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Sign out of ${accountLabel}`}
                onClick={handleSignOut}
              >
                <LogOut />
              </Button>
            </div>
          </Kloq.Toolbar>

          {/* Portals out; a child of <Kloq> so a future version can read the
              live store, same as the demo's settings dialog. */}
          <TimeZonesDialog
            open={tzOpen}
            onOpenChange={setTzOpen}
            displayTimeZone={tz.display}
            secondaryTimeZones={tz.secondary}
            onChange={changeTimeZones}
          />
        </Kloq>
        <PeopleSurface peopleBeta={peopleBeta} />
      </div>
    </ToastProvider>
  );
}
