/** Quick-create at the next hour, at a pointer, or on a double-click on empty grid. */
import { useCallback, type RefObject } from "react";
import type { KloqStore } from "../lib/calendar-store";
import type { ViewDescriptor } from "../lib/view";
import { instantAt, instantPlus, parseInstant } from "../lib/instant";
import { nodeFor } from "../lib/recurrence";
import { announceCreated, announceRefused, type WhenRef } from "../lib/announce";
import { slotAllowed, timedSlot, type Constraints } from "../lib/constraints";
import { KEYBOARD_SPRING, KEYBOARD_SPRING_MS, prefersReducedMotion } from "../lib/springs";
import { useLatest } from "../lib/use-latest";
import { gridCellAt, type GridSlot } from "./grid-slot";
import { useKloqSettings } from "./settings-context";
import type { WhenInput } from "./use-placement-commits";

export function useQuickCreate({
  store,
  view,
  registry,
  canvasRef,
  onDefaultCalendar,
  authoredZone,
  constraints,
  announce,
  whenOf,
  onCreated,
}: {
  store: KloqStore;
  view: ViewDescriptor;
  registry: Map<string, HTMLElement>;
  canvasRef: RefObject<HTMLDivElement | null>;
  onDefaultCalendar: { calendarId?: string } | undefined;
  authoredZone: { timeZone: string } | undefined;
  constraints?: Constraints;
  announce: (message: string) => void;
  whenOf: (p: WhenInput) => WhenRef;
  onCreated: (id: string) => void;
}) {
  const g = useKloqSettings();
  const cb = useLatest({ onCreated });

  const slotAt = useCallback(
    (canvas: HTMLElement, e: { clientX: number; clientY: number }) => {
      const { col, startMin } = gridCellAt(canvas.getBoundingClientRect(), e, view.dayCount, g);
      return { col, min: startMin };
    },
    [view, g],
  );

  const quickCreate = useCallback(
    (col?: number, startMin?: number) => {
      if (!g.creatable) return;
      const fromPointer = col !== undefined && startMin !== undefined;
      const length = g.defaultEventMinutes;
      const day = col ?? (view.todayIndex >= 0 ? view.todayIndex : 0);
      // the display zone's next whole hour, clamped into the configured day range
      const start =
        startMin ??
        Math.max(
          g.dayStartMin,
          Math.min(
            (g.displayNow().getHours() + 1) * 60,
            g.dayEndMin - length,
          ),
        );
      if (
        constraints?.active &&
        !slotAllowed(constraints, timedSlot(view, day, start, start + length, g.fromDisplay))
      ) {
        announce(announceRefused("create", undefined, g.t));
        return;
      }
      const id = g.makeId();
      store.add({
        id,
        title: "",
        ...onDefaultCalendar,
        ...authoredZone,
        start: instantAt(view, day, start, g.displayZone),
        end: instantAt(view, day, start + length, g.displayZone),
      });
      cb.current.onCreated(id);
      announce(
        announceCreated(
          { title: "" },
          whenOf({
            dayIndex: day,
            startMin: start,
            endMin: start + length,
          }),
          g.t,
        ),
      );
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const node = nodeFor(registry, id);
          if (!node) return;
          if (!fromPointer) node.scrollIntoView({ block: "center", behavior: "smooth" });
          if (!prefersReducedMotion())
            node.animate(
              [
                { opacity: 0, transform: "scale(0.92)" },
                { opacity: 1, transform: "none" },
              ],
              { duration: KEYBOARD_SPRING_MS, easing: KEYBOARD_SPRING },
            );
        }),
      );
    },
    [view, store, registry, g, announce, whenOf, onDefaultCalendar, authoredZone, constraints, cb],
  );

  // promote to / demote from the all-day lane — the keyboard's only route in

  // the slot a click here reports, or `null` where `constraints` refuse it: the hover preview asks too
  const slotAtPointer = useCallback(
    (e: { clientX: number; clientY: number }): GridSlot | null => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const { col, min } = slotAt(canvas, e);
      const start = instantAt(view, col, min, g.displayZone);
      const slot = {
        start: new Date(parseInstant(start)),
        end: new Date(parseInstant(instantPlus(start, g.defaultEventMinutes, g.displayZone))),
        allDay: false as const,
      };
      if (constraints && !slotAllowed(constraints, slot)) return null;
      return { slot, dayIndex: col, startMin: min, endMin: min + g.defaultEventMinutes };
    },
    [canvasRef, slotAt, view, g.displayZone, g.defaultEventMinutes, constraints],
  );

  const onCanvasDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const canvas = canvasRef.current;
      if (!canvas || (e.target as HTMLElement).closest("[data-cal-event]"))
        return;
      const { col, min } = slotAt(canvas, e);
      quickCreate(col, min);
    },
    [canvasRef, slotAt, quickCreate],
  );

  return { quickCreate, slotAtPointer, onCanvasDoubleClick };
}
