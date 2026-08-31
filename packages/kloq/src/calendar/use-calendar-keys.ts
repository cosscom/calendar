"use client";

/**
 * use-calendar-keys — the keyboard layer. Fires only when the calendar owns the
 * keyboard (lib/keyboard-scope); ⌘K/⌘Z can go global via `globalShortcuts`.
 */

import type { RefObject } from "react";
import { useEffect } from "react";
import { flushSync } from "react-dom";
import type {
  EventColor,
  KloqView,
  PlacedEvent,
} from "../lib/calendar-types";
import type { NavigationKeys } from "../lib/navigation";
import {
  actionForEvent,
  resolveKeymap,
  type KeyActionId,
  type Keymap,
} from "../lib/keymap";
import { isTypingEvent, watchKeyboardScope } from "../lib/keyboard-scope";
import { useKloqSettings } from "./settings-context";
import { nodeFor } from "../lib/recurrence";
import type { ViewDescriptor } from "../lib/calendar-types";
import { EVENT_COLORS } from "./event-block";
import type { KloqSelectionHandle } from "./use-selection";
import { KEYBOARD_SPRING, KEYBOARD_SPRING_MS, ms, prefersReducedMotion } from "../lib/springs";
import { MINUTES_PER_DAY } from "../lib/date-math";
import { useLatest } from "../lib/use-latest";
import { resetZoom, zoomBy } from "../lib/density";

const COLOR_ORDER = Object.keys(EVENT_COLORS) as EventColor[];

/** Column-space patch; `updateEvent`'s implementer converts to store space. */
export type PlacedEventPatch = Partial<
  Pick<PlacedEvent, "dayIndex" | "endDayIndex" | "startMin" | "endMin" | "color">
>;

interface CalendarKeysOpts {
  rootRef: RefObject<HTMLElement | null>;
  /** Let ⌘K / ⌘Z / ⇧⌘Z fire without focus. Off by default — embedded calendars must not steal undo. */
  globalShortcuts?: boolean;
  projected: PlacedEvent[];
  view: ViewDescriptor;
  selectedId: string | null;
  registry: Map<string, HTMLElement>;
  /** never opens the panel by itself */
  select: (id: string) => void;
  panelOpen: boolean;
  openPanel: (id: string) => void;
  clearSelection: () => void;
  /** partial patch — `{ endMin }` alone must keep the existing start day */
  updateEvent: (id: string, patch: PlacedEventPatch) => void;
  quickCreate: () => void;
  undo: () => void;
  redo: () => void;
  openCommand: () => void;
  /** `false` leaves ⌘K entirely alone — no preventDefault, so the host's own palette keeps it */
  commandPalette?: boolean;
  openShortcuts: () => void;
  /** PageUp/PageDown always; ←/→ only when nothing is selected */
  stepRange: (dir: -1 | 1) => void;
  /** what ←/→ do under `navigationKeys: "day"` */
  stepDay?: (dir: -1 | 1) => void;
  /** show the gutter time markers for these edges, briefly */
  flashEdges?: (mins: number[]) => void;
  navigationKeys?: NavigationKeys;
  goToday: () => void;
  switchView: (view: KloqView) => void;
  /** omit and ⌘A/⌘C/⌘X/⌘V/⌘D and ⇧arrows don't fire; ⌥arrows / 1–5 act on `selectedId` alone */
  selection?: KloqSelectionHandle | null;
  keymap?: Keymap;
}

const VIEW_ACTIONS: Partial<Record<KeyActionId, KloqView>> = {
  "view-day": "day",
  "view-3days": 3,
  "view-week": "week",
  "view-month": "month",
  "view-agenda": "agenda",
  "view-year": "year",
};

function isTyping(e: KeyboardEvent): boolean {
  return isTypingEvent(e);
}

export function useCalendarKeys(opts: CalendarKeysOpts) {
  const g = useKloqSettings();
  const o = useLatest({ ...opts, g });

  useEffect(() => {
    const scope = watchKeyboardScope(() => o.current.rootRef.current);

    const applyAnimated = (id: string, patch: PlacedEventPatch) => {
      const { registry, updateEvent } = o.current;
      const node = nodeFor(registry, id);
      const old = node?.getBoundingClientRect();
      flushSync(() => updateEvent(id, patch));
      const after = nodeFor(registry, id);
      if (
        !old ||
        !after ||
        prefersReducedMotion()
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
      const tilt = Math.max(-2, Math.min(2, -dx / 60));
      after.animate(
        [
          {
            transform: `translate(${dx}px, ${dy}px) rotate(${tilt}deg) scale(${sx}, ${sy})`,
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

    // ↑/↓ chronological within the column, ←/→ nearest start across columns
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
      const { selectedId, projected, view, g } = o.current;
      const owned = scope.owns();
      const global = o.current.globalShortcuts ?? false;

      // ⌘K works even while typing
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        if (o.current.commandPalette === false) return;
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
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && (e.key === "," || e.key === "." || e.key === "0")) {
        if (!owned && !global) return;
        e.preventDefault();
        if (e.key === "0") resetZoom();
        else zoomBy(e.key === "." ? 1 : -1);
        return;
      }
      // everything below is never global: no preventDefault() on arrows for a page not looking at us
      if (!owned) return;

      // with an empty selection ⌘C falls through to the browser's own copy
      const sel = o.current.selection;
      if (sel && (e.metaKey || e.ctrlKey) && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === "a") {
          e.preventDefault();
          sel.selectAll();
          return;
        }
        if (key === "v") {
          e.preventDefault();
          sel.paste();
          return;
        }
        if (sel.count === 0) return;
        if (key === "c") {
          e.preventDefault();
          sel.copy();
          return;
        }
        if (key === "x") {
          e.preventDefault();
          sel.cut();
          return;
        }
        if (key === "d") {
          e.preventDefault();
          sel.duplicate();
          return;
        }
        return;
      }
      // ⌥⇧⌘↑↓ (start-edge resize) is the one ⌘ chord that belongs to the ⌥ layer below
      if ((e.metaKey || e.ctrlKey) && !e.altKey) return;

      if (sel && sel.count > 0 && (e.key === "Backspace" || e.key === "Delete")) {
        e.preventDefault();
        sel.remove();
        return;
      }

      const selected = selectedId
        ? (projected.find((ev) => ev.id === selectedId) ?? null)
        : null;

      // Escape clears only with the panel closed; inside a layered surface it is that surface's
      if (selected && !isTyping(e) && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const layered = (e.target as Element | null)?.closest?.(
          '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-popup]',
        );
        if (e.key === "Enter" && !layered) {
          e.preventDefault();
          o.current.openPanel(selected.id);
          return;
        }
        if (e.key === "Escape" && !layered && !o.current.panelOpen) {
          e.preventDefault();
          o.current.clearSelection();
          return;
        }
      }

      // before the keymap dispatch on purpose: with a selection, digits always recolor
      if (selected && /^[1-5]$/.test(e.key)) {
        e.preventDefault();
        const color = COLOR_ORDER[Number(e.key) - 1];
        if (sel && sel.count > 1) sel.recolor(color);
        else o.current.updateEvent(selected.id, { color });
        requestAnimationFrame(() => {
          document
            .querySelector<HTMLElement>(`[data-color-swatch="${color}"]`)
            ?.animate(
              [
                { transform: "scale(1)" },
                { transform: "scale(1.35)" },
                { transform: "scale(1)" },
              ],
              { duration: ms(220), easing: "ease-out" },
            );
        });
        return;
      }

      // resolved per keydown so a keymap prop change needs no listener re-wiring
      const mnemonic = actionForEvent(e, resolveKeymap(o.current.keymap));
      if (mnemonic) {
        e.preventDefault();
        const nextView = VIEW_ACTIONS[mnemonic];
        if (nextView) {
          o.current.switchView(nextView);
        } else if (mnemonic === "today") {
          o.current.goToday();
        } else if (mnemonic === "create") {
          o.current.quickCreate();
        } else if (mnemonic === "shortcuts") {
          o.current.openShortcuts();
        } else if (mnemonic === "prev-period" || mnemonic === "next-period") {
          // like bare ←/→ with nothing selected, but these fire even with a selection
          const dir = mnemonic === "next-period" ? 1 : -1;
          if (o.current.navigationKeys === "day" && o.current.stepDay)
            o.current.stepDay(dir);
          else o.current.stepRange(dir);
        }
        return;
      }

      if (e.key === "PageUp" || e.key === "PageDown") {
        e.preventDefault();
        o.current.stepRange(e.key === "PageUp" ? -1 : 1);
        return;
      }

      if (!e.key.startsWith("Arrow")) return;

      if (e.altKey && selected) {
        e.preventDefault();
        const step = g.snapMinutes;
        // bulk move only — no bulk resize: it would turn a 15-minute standup negative
        if (sel && sel.count > 1) {
          if (e.key === "ArrowLeft" || e.key === "ArrowRight")
            sel.nudge({ days: e.key === "ArrowRight" ? 1 : -1 });
          else if (!e.shiftKey)
            sel.nudge({ minutes: e.key === "ArrowDown" ? step : -step });
          return;
        }
        if (selected.allDay) {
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
        // midnight is crossable on a full-day grid; a windowed grid has hard edges; a split has none
        const split = selected.segment.n > 1;
        const floorMin = split
          ? -Infinity
          : g.dayStartMin > 0
            ? g.dayStartMin
            : -Infinity;
        const ceilMin = split
          ? Infinity
          : g.dayEndMin < MINUTES_PER_DAY
            ? g.dayEndMin
            : Infinity;
        // ⌥⇧⌘↑/↓ moves the start edge; ⌥⇧↑/↓ the end
        if (
          e.shiftKey &&
          (e.metaKey || e.ctrlKey) &&
          (e.key === "ArrowUp" || e.key === "ArrowDown")
        ) {
          const startMin = Math.min(
            selected.endMin - g.minEventMinutes,
            Math.max(
              floorMin,
              selected.startMin + (e.key === "ArrowDown" ? step : -step),
            ),
          );
          applyAnimated(selected.id, { startMin });
          o.current.flashEdges?.([startMin]);
        } else if (e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
          const endMin = Math.max(
            selected.startMin + g.minEventMinutes,
            Math.min(
              ceilMin,
              selected.endMin + (e.key === "ArrowDown" ? step : -step),
            ),
          );
          applyAnimated(selected.id, { endMin });
          o.current.flashEdges?.([endMin]);
        } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          const startMin = Math.max(
            floorMin,
            Math.min(
              ceilMin - duration,
              selected.startMin + (e.key === "ArrowDown" ? step : -step),
            ),
          );
          applyAnimated(selected.id, {
            startMin,
            endMin: startMin + duration,
          });
          o.current.flashEdges?.([startMin, startMin + duration]);
        } else {
          const dayIndex = Math.max(
            0,
            Math.min(
              view.dayCount - 1,
              selected.dayIndex + (e.key === "ArrowRight" ? 1 : -1),
            ),
          );
          applyAnimated(selected.id, { dayIndex });
          o.current.flashEdges?.([selected.startMin, selected.endMin]);
        }
        reveal(selected.id);
        return;
      }
      if (e.altKey) return;

      e.preventDefault();
      if (!selected) {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          const dir = e.key === "ArrowLeft" ? -1 : 1;
          if (o.current.navigationKeys === "day" && o.current.stepDay)
            o.current.stepDay(dir);
          else o.current.stepRange(dir);
          return;
        }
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
        if (e.shiftKey && sel) sel.extendTo(next.id);
        else o.current.select(next.id);
        reveal(next.id);
      }
    };

    // document listener, not root: with nothing focused the event targets <body> and never reaches root
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      scope.dispose();
    };
  }, []);
}
