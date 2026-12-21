"use client";

/**
 * slot-preview — shows the slot a click would report while a mouse or pen
 * rests over empty, allowed time. The core tracks the pointer and hands the
 * `SlotPreview` slot one box to draw; the default slot draws nothing, and then
 * nothing is tracked either.
 */

import { useEffect, useState } from "react";
import type React from "react";
import type { GridSlot } from "./grid-slot";

export interface SlotPreviewProps {
  /** exactly what `onSlotClick` would be handed for a click here */
  slot: GridSlot["slot"];
  /** the visible column the slot is in */
  dayIndex: number;
  /** visible column count */
  dayCount: number;
  /** minutes from midnight in the display zone */
  startMin: number;
  endMin: number;
  /**
   * The slot's box inside the canvas: absolutely positioned and pointer-transparent. Spread it,
   * or lay out your own from `useKloqSettings()` and keep `pointer-events: none`.
   */
  style: React.CSSProperties;
}

/** The default: no preview. The grid looks for this exact component to skip the pointer tracking. */
export function NoSlotPreview(): null {
  return null;
}

const sameSlot = (a: GridSlot | null, b: GridSlot | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.dayIndex === b.dayIndex &&
    a.startMin === b.startMin &&
    a.endMin === b.endMin);

interface SlotPreviewLayerProps {
  /** the resolved `SlotPreview` slot */
  Preview: React.ComponentType<SlotPreviewProps>;
  canvasRef: React.RefObject<HTMLDivElement | null>;
  dayCount: number;
  /** The slot a click at this point would report, or `null` where the grid refuses one. */
  slotAt: (point: { clientX: number; clientY: number }) => GridSlot | null;
  /** The slot focused from the keyboard, shown when the pointer is not hovering another. */
  focusedSlot?: GridSlot | null;
  minutesToPx: (min: number) => number;
}

/** Rendered inside the canvas, so the box it hands out is in the canvas's own coordinates. */
export function SlotPreviewLayer({
  Preview,
  canvasRef,
  dayCount,
  slotAt,
  focusedSlot = null,
  minutesToPx,
}: SlotPreviewLayerProps) {
  const [hovered, setHovered] = useState<GridSlot | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // measured once per frame, not per move
    const point = { clientX: 0, clientY: 0 };
    let frame = 0;
    const clear = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      setHovered(null);
    };
    const onMove = (e: PointerEvent) => {
      // a pressed button is a drag, a finger has no resting position, and an event is not empty time
      if (
        e.buttons !== 0 ||
        e.pointerType === "touch" ||
        (e.target as Element | null)?.closest?.("[data-cal-event]")
      ) {
        clear();
        return;
      }
      point.clientX = e.clientX;
      point.clientY = e.clientY;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const next = slotAt(point);
        setHovered((cur) => (sameSlot(cur, next) ? cur : next));
      });
    };
    // the grid moving under a resting pointer leaves the box over the wrong time
    const scroller = canvas.closest("[data-cal-scroll]");
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerdown", clear);
    canvas.addEventListener("pointerleave", clear);
    scroller?.addEventListener("scroll", clear, { passive: true });
    return () => {
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerdown", clear);
      canvas.removeEventListener("pointerleave", clear);
      scroller?.removeEventListener("scroll", clear);
      clear();
    };
  }, [canvasRef, slotAt]);

  const active = hovered ?? focusedSlot;
  if (!active || active.dayIndex >= dayCount) return null;
  const top = minutesToPx(active.startMin);
  return (
    <Preview
      slot={active.slot}
      dayIndex={active.dayIndex}
      dayCount={dayCount}
      startMin={active.startMin}
      endMin={active.endMin}
      style={{
        position: "absolute",
        top,
        height: minutesToPx(active.endMin) - top,
        insetInlineStart: `${(active.dayIndex / dayCount) * 100}%`,
        width: `${100 / dayCount}%`,
        // above the shade and the hatch, below every event block
        zIndex: 3,
        pointerEvents: "none",
      }}
    />
  );
}
