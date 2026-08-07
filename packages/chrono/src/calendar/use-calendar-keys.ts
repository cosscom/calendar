"use client";

/**
 * use-calendar-keys — the keyboard layer.
 *
 * - arrows walk selection between events (←/→ columns, ↑/↓ chronological)
 * - ⌥arrows nudge the selected event by a snap step; ⌥⇧↑/↓ resize its end
 * - 1–5 set the color of the selected event
 * - c quick-creates at the next round hour, ⌘Z/⇧⌘Z undo/redo, ⌘K commands,
 *   ? shortcuts help
 *
 * Scope: these keys only fire when the calendar owns the keyboard (focus
 * inside `rootRef`, or nothing focused after a click inside it). ⌘K and ⌘Z can
 * be promoted to true globals with `globalShortcuts`. See lib/keyboard-scope.
 *
 * Keyboard motion rides KEYBOARD_SPRING — shorter than the pointer spring,
 * because a keypress has no physical momentum to honor.
 */

import type { RefObject } from "react";
import { useEffect, useRef } from "react";
import { flushSync } from "react-dom";
import type { CalEvent, PlacedEvent } from "../lib/calendar-types";
import { isTypingEvent, watchKeyboardScope } from "../lib/keyboard-scope";
import { DAY_END_HOUR, MIN_EVENT_MIN, SNAP_MIN } from "../lib/calendar-types";
import type { ViewDescriptor } from "../lib/calendar-types";
import { EVENT_COLORS } from "./event-block";
import { KEYBOARD_SPRING, KEYBOARD_SPRING_MS } from "./use-drag-engine";

const COLOR_ORDER = Object.keys(EVENT_COLORS) as CalEvent["color"][];

/**
 * What a keystroke may change about a placed event. Column space, like
 * everything the keyboard layer touches — `updateEvent`'s implementer
 * converts to store space at the projection boundary.
 */
export type PlacedEventPatch = Partial<
  Pick<PlacedEvent, "dayIndex" | "endDayIndex" | "startMin" | "endMin" | "color">
>;

export interface CalendarKeysOpts {
  /**
   * The component root. Keys are only handled when the calendar owns the
   * keyboard (see `ownsKeyboard` in lib/keyboard-scope) — `<Chrono />` is a
   * component in someone else's page, not the page.
   */
  rootRef: RefObject<HTMLElement | null>;
  /**
   * Let ⌘K / ⌘Z / ⇧⌘Z fire even when the calendar doesn't have focus.
   *
   * Off by default: an embedded component stealing the host page's undo is a
   * bug, not a feature. An app that *is* the calendar (the demo, a full-page
   * scheduler) turns it on. Scoped ⌘K/⌘Z — i.e. with focus in the calendar —
   * work either way and are unaffected by this flag.
   */
  globalShortcuts?: boolean;
  /** visible events, placed in column space */
  projected: PlacedEvent[];
  view: ViewDescriptor;
  selectedId: string | null;
  registry: Map<string, HTMLElement>;
  select: (id: string) => void;
  /**
   * A PARTIAL column-space patch — `{ endMin }` alone must keep the existing
   * start day. The app reconstitutes it against the selected event's full
   * placement and builds instants from that.
   */
  updateEvent: (id: string, patch: PlacedEventPatch) => void;
  quickCreate: () => void;
  undo: () => void;
  redo: () => void;
  openCommand: () => void;
  openShortcuts: () => void;
}

/**
 * Typing, or "some other widget owns this key". Text fields plus ARIA
 * composite widgets (menus, listboxes, tab lists, grids) — see
 * lib/keyboard-scope for exactly what is and isn't exempt and why.
 */
function isTyping(e: KeyboardEvent): boolean {
  return isTypingEvent(e);
}

export function useCalendarKeys(opts: CalendarKeysOpts) {
  const o = useRef(opts);
  useEffect(() => {
    o.current = opts;
  });

  useEffect(() => {
    const scope = watchKeyboardScope(() => o.current.rootRef.current);

    /** FLIP a store update on the keyboard spring — never teleport. */
    const applyAnimated = (id: string, patch: PlacedEventPatch) => {
      const { registry, updateEvent } = o.current;
      const node = registry.get(id);
      const old = node?.getBoundingClientRect();
      flushSync(() => updateEvent(id, patch));
      const after = registry.get(id);
      if (
        !old ||
        !after ||
        matchMedia("(prefers-reduced-motion: reduce)").matches
      )
        return;
      const now = after.getBoundingClientRect();
      const dx = old.left - now.left;
      const dy = old.top - now.top;
      const sy = now.height > 0 ? old.height / now.height : 1;
      const sx = now.width > 0 ? old.width / now.width : 1;
      if (
        Math.abs(dx) < 1 &&
        Math.abs(dy) < 1 &&
        Math.abs(sy - 1) < 0.01 &&
        Math.abs(sx - 1) < 0.01
      )
        return;
      after.animate(
        [
          {
            transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`,
            transformOrigin: "top left",
          },
          { transform: "none", transformOrigin: "top left" },
        ],
        { duration: KEYBOARD_SPRING_MS, easing: KEYBOARD_SPRING },
      );
    };

    const reveal = (id: string) => {
      o.current.registry
        .get(id)
        ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    };

    /** Arrow walk: ↑/↓ chronological within the column, ←/→ nearest across. */
    const walk = (cur: PlacedEvent, key: string): PlacedEvent | null => {
      const timed = o.current.projected
        .filter((e) => !e.allDay)
        .sort((a, b) => a.dayIndex - b.dayIndex || a.startMin - b.startMin);
      if (key === "ArrowUp" || key === "ArrowDown") {
        const col = timed.filter((e) => e.dayIndex === cur.dayIndex);
        const i = col.findIndex((e) => e.id === cur.id);
        return col[key === "ArrowDown" ? i + 1 : i - 1] ?? null;
      }
      const dir = key === "ArrowRight" ? 1 : -1;
      for (
        let day = cur.dayIndex + dir;
        day >= 0 && day < o.current.view.dayCount;
        day += dir
      ) {
        const col = timed.filter((e) => e.dayIndex === day);
        if (!col.length) continue;
        return col.reduce((best, e) =>
          Math.abs(e.startMin - cur.startMin) <
          Math.abs(best.startMin - cur.startMin)
            ? e
            : best,
        );
      }
      return null;
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const { selectedId, projected, view } = o.current;
      // Does this keystroke belong to us at all? Everything below the two
      // global shortcuts is hard-gated on it.
      const owned = scope.owns();
      const global = o.current.globalShortcuts ?? false;

      // ⌘K works even while typing — it's the escape hatch
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        if (!owned && !global) return;
        e.preventDefault();
        o.current.openCommand();
        return;
      }
      if (isTyping(e)) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        if (!owned && !global) return;
        e.preventDefault();
        if (e.shiftKey) o.current.redo();
        else o.current.undo();
        return;
      }
      // From here down these are the calendar's own keys — arrows, c, ?, 1–5.
      // They are never global: preventDefault()ing arrows for a page that
      // isn't looking at the calendar is the whole bug this gate exists for.
      if (!owned) return;
      if (e.metaKey || e.ctrlKey) return;

      if (e.key === "?") {
        e.preventDefault();
        o.current.openShortcuts();
        return;
      }
      if (e.key === "c" && !e.altKey) {
        e.preventDefault();
        o.current.quickCreate();
        return;
      }

      const selected = selectedId
        ? (projected.find((ev) => ev.id === selectedId) ?? null)
        : null;

      // 1–5 — palette by keystroke
      if (selected && /^[1-5]$/.test(e.key)) {
        e.preventDefault();
        const color = COLOR_ORDER[Number(e.key) - 1];
        o.current.updateEvent(selected.id, { color });
        // pulse the panel's matching swatch, if the panel is open
        requestAnimationFrame(() => {
          document
            .querySelector<HTMLElement>(`[data-color-swatch="${color}"]`)
            ?.animate(
              [
                { transform: "scale(1)" },
                { transform: "scale(1.35)" },
                { transform: "scale(1)" },
              ],
              { duration: 220, easing: "ease-out" },
            );
        });
        return;
      }

      if (!e.key.startsWith("Arrow")) return;

      // ⌥arrows — nudge; ⌥⇧↑/↓ — resize the end edge
      if (e.altKey && selected) {
        e.preventDefault();
        const step = SNAP_MIN;
        if (selected.allDay) {
          // shift the whole span a day at a time
          if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            const delta = e.key === "ArrowRight" ? 1 : -1;
            const span = selected.endDayIndex - selected.dayIndex;
            const lo = Math.max(
              0,
              Math.min(view.dayCount - 1 - span, selected.dayIndex + delta),
            );
            applyAnimated(selected.id, {
              dayIndex: lo,
              endDayIndex: lo + span,
            });
          }
          return;
        }
        const duration = selected.endMin - selected.startMin;
        if (e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
          const endMin = Math.max(
            selected.startMin + MIN_EVENT_MIN,
            Math.min(
              DAY_END_HOUR * 60,
              selected.endMin + (e.key === "ArrowDown" ? step : -step),
            ),
          );
          applyAnimated(selected.id, { endMin });
        } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          const startMin = Math.max(
            0,
            Math.min(
              DAY_END_HOUR * 60 - duration,
              selected.startMin + (e.key === "ArrowDown" ? step : -step),
            ),
          );
          applyAnimated(selected.id, {
            startMin,
            endMin: startMin + duration,
          });
        } else {
          const dayIndex = Math.max(
            0,
            Math.min(
              view.dayCount - 1,
              selected.dayIndex + (e.key === "ArrowRight" ? 1 : -1),
            ),
          );
          applyAnimated(selected.id, { dayIndex });
        }
        reveal(selected.id);
        return;
      }
      if (e.altKey) return;

      // plain arrows — walk selection
      e.preventDefault();
      if (!selected) {
        const timed = projected
          .filter((ev) => !ev.allDay)
          .sort((a, b) => a.dayIndex - b.dayIndex || a.startMin - b.startMin);
        const first =
          timed.find((ev) => ev.dayIndex === view.todayIndex) ?? timed[0];
        if (first) {
          o.current.select(first.id);
          reveal(first.id);
        }
        return;
      }
      const next = walk(selected, e.key);
      if (next) {
        o.current.select(next.id);
        reveal(next.id);
      }
    };

    // Still a document listener, not a root listener: when nothing is focused
    // the event never reaches the root at all (it targets <body>), and that is
    // the common case for a mouse user in a calendar full of non-focusable
    // surfaces. The scoping lives in `scope.owns()` above, not in the
    // attachment point.
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      scope.dispose();
    };
  }, []);
}
