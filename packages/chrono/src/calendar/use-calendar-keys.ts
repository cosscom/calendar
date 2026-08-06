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
 * Keyboard motion rides KEYBOARD_SPRING — shorter than the pointer spring,
 * because a keypress has no physical momentum to honor.
 */

import { useEffect, useRef } from "react";
import { flushSync } from "react-dom";
import type { CalEvent } from "../lib/calendar-types";
import {
  DAY_END_HOUR,
  eventEndDay,
  MIN_EVENT_MIN,
  SNAP_MIN,
} from "../lib/calendar-types";
import type { ViewDescriptor } from "../lib/calendar-types";
import { EVENT_COLORS } from "./event-block";
import { KEYBOARD_SPRING, KEYBOARD_SPRING_MS } from "./use-drag-engine";

const COLOR_ORDER = Object.keys(EVENT_COLORS) as CalEvent["color"][];

export interface CalendarKeysOpts {
  /** visible events in column space */
  projected: CalEvent[];
  view: ViewDescriptor;
  selectedId: string | null;
  registry: Map<string, HTMLElement>;
  select: (id: string) => void;
  /** column-space patch; the app converts to canonical at the boundary */
  updateEvent: (id: string, patch: Partial<Omit<CalEvent, "id">>) => void;
  quickCreate: () => void;
  undo: () => void;
  redo: () => void;
  openCommand: () => void;
  openShortcuts: () => void;
}

function isTyping(e: KeyboardEvent): boolean {
  const t = e.target;
  return (
    e.isComposing ||
    (t instanceof HTMLElement &&
      t.closest("input, textarea, select, [contenteditable=true]") !== null)
  );
}

export function useCalendarKeys(opts: CalendarKeysOpts) {
  const o = useRef(opts);
  useEffect(() => {
    o.current = opts;
  });

  useEffect(() => {
    /** FLIP a store update on the keyboard spring — never teleport. */
    const applyAnimated = (id: string, patch: Partial<Omit<CalEvent, "id">>) => {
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
    const walk = (cur: CalEvent, key: string): CalEvent | null => {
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

      // ⌘K works even while typing — it's the escape hatch
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        o.current.openCommand();
        return;
      }
      if (isTyping(e)) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) o.current.redo();
        else o.current.undo();
        return;
      }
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
            const span = eventEndDay(selected) - selected.dayIndex;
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

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
