"use client";

/**
 * <Kloq> on Zero (https://zero.rocicorp.dev): the calendar is CONTROLLED by a
 * synced query, and every commit becomes a Zero mutator. Reads come off the
 * local replica (instant, offline-capable); writes apply locally first and
 * then push to Postgres through `/api/zero/mutate`, so what the drag engine
 * sees is the optimistic row the mutator just wrote.
 *
 * Consumer-land only: uses the package's public API, same as `DemoCalendar`.
 */

import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { ZeroProvider, useQuery, useZero, useZeroOnline } from "@rocicorp/zero/react";
import type { MutatorResult } from "@rocicorp/zero";
import Link from "next/link";
import { Kloq, type KloqChange } from "kloq";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { KloqMark, KloqWordmark } from "@/components/kloq-wordmark";
import { ToastProvider, toastManager } from "@/components/ui/toast";
import { schema } from "@/zero/schema";
import { queries } from "@/zero/queries";
import { mutators, type EventOp } from "@/zero/mutators";
import { eventToRow, patchToRow, rowToEvent } from "@/zero/convert";
import { mockSeedEvents, registerMockAccounts } from "./mock-accounts";

const CACHE_URL = process.env.NEXT_PUBLIC_ZERO_CACHE_URL ?? "http://localhost:4848";

/** ids whose blocks are on the wire for a given change */
const idsOf = (change: KloqChange): string[] => {
  switch (change.type) {
    case "add":
      return [change.event.id];
    case "update":
      return [change.id];
    case "batch":
      return change.changes.flatMap(idsOf);
    default:
      return [];
  }
};

const setSyncing = (id: string, on: boolean) => {
  document
    .querySelectorAll<HTMLElement>(`[data-cal-event="${CSS.escape(id)}"]`)
    .forEach((el) => el.toggleAttribute("data-syncing", on));
};

const toOp = (change: KloqChange): EventOp | null => {
  switch (change.type) {
    case "add":
      return { type: "add", row: eventToRow(change.event) };
    case "update":
      return { type: "update", row: patchToRow(change.id, change.patch) };
    case "remove":
      return { type: "remove", id: change.event.id };
    default:
      return null;
  }
};

/** Per-commit timings the benchmark harness reads back; `window.__kloqSync`. */
export interface SyncStat {
  type: KloqChange["type"];
  ids: string[];
  /** `performance.now()` when kloq handed the change over */
  at: number;
  /** ms until the optimistic write landed in the local replica */
  client: number;
  /** ms until the server confirmed (or refused) it */
  server: number;
  ok: boolean;
}
declare global {
  interface Window {
    __kloqSync?: { engine: "zero"; commits: SyncStat[]; status: string };
  }
}

function ZeroKloq() {
  const zero = useZero();
  const online = useZeroOnline();
  const [rows, details] = useQuery(queries.events.all());
  const events = useMemo(() => rows.map(rowToEvent), [rows]);

  useEffect(() => registerMockAccounts(), []);

  // First run against an empty table: seed it once, through the same mutator
  // the Reset button uses. Only on `complete` — `unknown`/`cached` may be a
  // replica that hasn't heard from the server yet.
  const seeded = useRef(false);
  useEffect(() => {
    if (details.type !== "complete" || rows.length > 0 || seeded.current) return;
    seeded.current = true;
    void zero.mutate(mutators.event.reset({ events: mockSeedEvents().map(eventToRow) }));
  }, [details.type, rows.length, zero]);

  const status = details.type === "complete" ? (online ? "live" : "offline") : details.type;
  useEffect(() => {
    window.__kloqSync ??= { engine: "zero", commits: [], status };
    window.__kloqSync.status = status;
  }, [status]);

  const push = (change: KloqChange): MutatorResult | null => {
    switch (change.type) {
      case "add":
        return zero.mutate(mutators.event.create(eventToRow(change.event)));
      case "update":
        return zero.mutate(mutators.event.update(patchToRow(change.id, change.patch)));
      case "remove":
        return zero.mutate(mutators.event.remove({ id: change.event.id }));
      case "batch": {
        const ops = change.changes.map(toOp).filter((op): op is EventOp => op !== null);
        return ops.length ? zero.mutate(mutators.event.batch({ ops })) : null;
      }
      case "reset":
        return null; // controlled: kloq's own reset is inert, ours is the toolbar button
    }
  };

  /* The optimistic seam. The local write is what kloq renders next frame;
     the returned promise settles on the SERVER's verdict, so a refusal plays
     the revert spring and the toast — Zero has already rolled the row back. */
  const onCommit = (change: KloqChange) => {
    const result = push(change);
    if (!result) return;
    const ids = idsOf(change);
    ids.forEach((id) => setSyncing(id, true));
    const t0 = performance.now();
    const stat: SyncStat = { type: change.type, ids, at: t0, client: -1, server: -1, ok: true };
    void result.client.then(() => (stat.client = performance.now() - t0));
    return result.server
      .then((res) => {
        stat.server = performance.now() - t0;
        if (res.type === "error") {
          stat.ok = false;
          toastManager.add({ title: "Couldn't save", description: res.error.message });
          throw new Error(res.error.message);
        }
      })
      .finally(() => {
        ids.forEach((id) => setSyncing(id, false));
        window.__kloqSync?.commits.push(stat);
      });
  };

  const reset = () =>
    void zero.mutate(mutators.event.reset({ events: mockSeedEvents().map(eventToRow) }));

  return (
    <div className="flex h-dvh">
      <div className="flex min-w-0 flex-1 flex-col">
        <Kloq
          events={events}
          // Zero re-renders us from the replica; the controlled callback has nothing to add.
          onEventsChange={() => {}}
          onCommit={onCommit}
          persistence={false}
          currentUserEmail="sam@example.com"
        >
          <Kloq.Toolbar>
            <h1 className="shrink-0">
              <KloqMark className="size-5 sm:hidden" />
              <span className="sr-only sm:hidden">kloq</span>
              <span className="hidden sm:inline-flex">
                <KloqWordmark className="h-5" />
              </span>
            </h1>
            <div className="flex flex-auto items-center gap-2">
              <Kloq.Nav />
              <p
                data-zero-status={status}
                className="hidden shrink-0 items-center gap-1.5 text-muted-foreground text-xs tabular-nums md:flex"
              >
                <span
                  aria-hidden
                  className={
                    "size-1.5 rounded-full " +
                    (status === "live" ? "bg-emerald-500" : status === "offline" ? "bg-rose-500" : "bg-amber-500")
                  }
                />
                Zero · {status} · {rows.length.toLocaleString()} events
              </p>
              <div className="hidden items-center gap-2 sm:flex">
                <Button size="sm" variant="outline" onClick={reset}>
                  Reset
                </Button>
                <Separator orientation="vertical" className="mx-1 h-5" />
                <Button size="sm" render={<Link href="/demo" />}>
                  localStorage demo
                </Button>
              </div>
            </div>
          </Kloq.Toolbar>
        </Kloq>
      </div>
    </div>
  );
}

const noSubscribe = () => () => {};
const isClient = () => true;
const isServer = () => false;

export function ZeroCalendar() {
  // Constructed on the client only; Zero wants IndexedDB and a WebSocket.
  // No userID: the demo is anonymous, and the query/mutate endpoints say so too.
  const mounted = useSyncExternalStore(noSubscribe, isClient, isServer);
  if (!mounted) return null;
  return (
    <ToastProvider position="bottom-center">
      <ZeroProvider cacheURL={CACHE_URL} schema={schema} mutators={mutators} logLevel="warn">
        <ZeroKloq />
      </ZeroProvider>
    </ToastProvider>
  );
}
