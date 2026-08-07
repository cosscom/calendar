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
 * The server mints event ids; the component mints its own on create. The two
 * are reconciled the moment the create resolves — the temporary id is rewritten
 * to the server's in our array, so from then on the component's id *is* the
 * server's id and a reload changes nothing. The window in between is covered by
 * `aliases` (temp → server, for anything that still refers to the old id) and
 * `pending` (temp → the in-flight create), so an edit or a delete issued before
 * the create lands waits for it rather than racing it.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";

import {
  Kloq,
  registerCalendarAccount,
  type CalEvent,
  type CalendarColor,
  type CalEventPatch,
  type KloqChange,
} from "kloq";

import { Button } from "@/components/ui/button";
import { ToastProvider, toastManager } from "@/components/ui/toast";
import { KloqWordmark } from "@/components/kloq-wordmark";
import { signOut } from "@/lib/auth-client";

import {
  createEventAction,
  deleteEventAction,
  listEventsAction,
  updateEventAction,
} from "./actions";
import { ConnectionsDialog } from "./connections-dialog";
import type {
  ActionResult,
  CreateEventPayload,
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
  initialEvents: CalEvent[];
  /** The window `initialEvents` was read for, as ISO instants. */
  initialWindow: { start: string; end: string };
  /** Provider connections; each groups the mirrored calendar ids it owns. */
  connections: { id: string; label: string; calendarIds: string[] }[];
  googleEnabled: boolean;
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
 * Fields the component has and the store does not yet (attendees, reminders,
 * rrule, location…) fall off here. That is deliberate — see the header of
 * `server/scheduling/domain/event.ts`.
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

/* ── component ─────────────────────────────────────────────────────── */

export function CalendarClient({
  accountLabel,
  calendars,
  defaultCalendarId,
  initialEvents,
  initialWindow,
  connections,
  googleEnabled,
}: CalendarClientProps) {
  const router = useRouter();
  const [events, setEvents] = useState<CalEvent[]>(initialEvents);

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
            id: `google:${connection.id}`,
            label: connection.label,
            provider: "google",
            providerLabel: "Google Calendar",
          },
          ...connection.calendarIds
            .map((id) => byId.get(id))
            .filter((c): c is NonNullable<typeof c> => Boolean(c))
            .map((c) => ({ id: c.id, name: c.name, color: c.color })),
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
      aliases.current.set(event.id, serverId);
      settle(serverId);
      // From here on the component's id IS the server's id, so a reload — or a
      // range fetch that returns this same event — dedupes against it.
      setEvents((prev) =>
        prev.map((e) => (e.id === event.id ? { ...e, id: serverId } : e)),
      );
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

  const onCommit = useCallback(
    async (change: KloqChange) => {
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
    },
    [applyChange],
  );

  /* ── reads ───────────────────────────────────────────────────────── */

  /**
   * Merge a fetched window in, letting the server win on any id it returned.
   *
   * Events outside the fetched window are kept rather than dropped: they are
   * the rest of the calendar, and a fetch for August says nothing about
   * September. The cost is that an event deleted in another tab lingers until
   * a fetch covers it — the right trade for v1, where the alternative is
   * blanking events the user can still see.
   */
  const mergeEvents = useCallback((fetched: CalEvent[]) => {
    setEvents((prev) => {
      const byId = new Map(prev.map((e) => [e.id, e]));
      for (const e of fetched) byId.set(e.id, e);
      return [...byId.values()];
    });
  }, []);

  const onRangeChange = useCallback(
    (start: Date, end: Date) => {
      const have = loaded.current;
      if (start >= have.start && end <= have.end) return;

      const nextStart =
        start < have.start ? new Date(start.getTime() - OVERFETCH_MS) : have.start;
      const nextEnd =
        end > have.end ? new Date(end.getTime() + OVERFETCH_MS) : have.end;

      // Widen BEFORE awaiting: the component fires this on every step, and an
      // un-widened window would queue a fetch per arrow press.
      loaded.current = { start: nextStart, end: nextEnd };

      void listEventsAction(nextStart.toISOString(), nextEnd.toISOString())
        .then((result) => {
          if (result.ok) {
            mergeEvents(result.data);
            return;
          }
          loaded.current = have; // let the next navigation retry
          toastManager.add({
            title: "Couldn't load events",
            description: result.error.message,
          });
        })
        .catch(() => {
          loaded.current = have;
        });
    },
    [mergeEvents],
  );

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
          onCommit={onCommit}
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
              <ConnectionsDialog googleEnabled={googleEnabled} />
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
        </Kloq>
      </div>
    </ToastProvider>
  );
}
