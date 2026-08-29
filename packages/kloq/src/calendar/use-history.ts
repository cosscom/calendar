"use client";

/**
 * use-history — bounded snapshot undo/redo over the store; replays via
 * `replaceAll` (never re-records) and FLIPs the affected blocks.
 */

import { entriesFor } from "../lib/recurrence";
import { useCallback, useEffect, useRef } from "react";
import { flushSync } from "react-dom";
import {
  isHistoryCapable,
  type KloqChange,
  type KloqStore,
} from "../lib/calendar-store";
import type { CalEvent } from "../lib/calendar-types";
import { springLinear, prefersReducedMotion } from "../lib/springs";

const LIMIT = 100;
const SPRING = springLinear();
const SPRING_MS = 200;

interface Entry {
  before: CalEvent[];
  after: CalEvent[];
  ids: string[];
}

function idsOf(change: KloqChange): string[] {
  switch (change.type) {
    case "add":
    case "remove":
      return [change.event.id];
    case "update":
      return [change.id];
    case "reset":
      return [];
    case "batch":
      return change.changes.flatMap(idsOf);
  }
}

export interface HistoryHandle {
  undo(): void;
  redo(): void;
}

export function useHistory(
  store: KloqStore,
  registry: Map<string, HTMLElement>,
): HistoryHandle {
  const past = useRef<Entry[]>([]).current;
  const future = useRef<Entry[]>([]).current;

  useEffect(() => {
    past.length = 0;
    future.length = 0;
    if (!isHistoryCapable(store)) return;
    store.setChangeListener((change, before, after) => {
      past.push({ before, after, ids: idsOf(change) });
      if (past.length > LIMIT) past.shift();
      future.length = 0;
    });
    return () => store.setChangeListener(null);
  }, [store, past, future]);

  const replay = useCallback(
    (entry: Entry, events: CalEvent[]) => {
      if (!isHistoryCapable(store)) return;
      const reduced = prefersReducedMotion();
      // FLIP: capture where the affected blocks are now…
      /* Keyed by PLACEMENT id, and a second map keyed by store id holding the
         first of them. One store event can be several nodes — every occurrence
         of a series, every day of a cross-midnight span — and the lead map is
         the fallback for a node whose placement id CHANGED across the replay
         (undoing a move that un-splits an event drops its `@k` suffix). */
      const beforeRects = new Map<string, DOMRect>();
      const beforeLead = new Map<string, DOMRect>();
      if (!reduced)
        for (const id of entry.ids) {
          for (const [key, node] of entriesFor(registry, id)) {
            const rect = node.getBoundingClientRect();
            beforeRects.set(key, rect);
            if (!beforeLead.has(id)) beforeLead.set(id, rect);
          }
        }
      flushSync(() => store.replaceAll(events));
      if (reduced) return;
      for (const id of entry.ids)
      for (const [key, node] of entriesFor(registry, id)) {
        const old = beforeRects.get(key) ?? beforeLead.get(id);
        const now = node.getBoundingClientRect();
        if (!old) {
          node.animate(
            [
              { opacity: 0, transform: "scale(0.94)" },
              { opacity: 1, transform: "none" },
            ],
            { duration: 180, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
          );
          continue;
        }
        const dx = old.left - now.left;
        const dy = old.top - now.top;
        const sy = now.height > 0 ? old.height / now.height : 1;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sy - 1) < 0.01)
          continue;
        node.animate(
          [
            {
              transform: `translate(${dx}px, ${dy}px) scaleY(${sy})`,
              transformOrigin: "top left",
            },
            { transform: "none", transformOrigin: "top left" },
          ],
          { duration: SPRING_MS, easing: SPRING },
        );
      }
    },
    [store, registry],
  );

  const undo = useCallback(() => {
    const entry = past.pop();
    if (!entry) return;
    future.push(entry);
    replay(entry, entry.before);
  }, [past, future, replay]);

  const redo = useCallback(() => {
    const entry = future.pop();
    if (!entry) return;
    past.push(entry);
    replay(entry, entry.after);
  }, [past, future, replay]);

  return { undo, redo };
}
