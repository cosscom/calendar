"use client";

/**
 * context-menu-shared — the pure, host-agnostic pieces `event-context-menu.tsx`
 * (the day-grid's menu) and `../timeline/timeline-context-menu.tsx` (the
 * timeline's) both need: finding a rendered bar's node, popping a fresh one
 * in, live-previewing a colour swap, a keyboard-hint chip, the popup's
 * open/close motion, and the color-swatch order. None of this reads `days`
 * or any other day-column concept — the one place the two menus genuinely
 * diverge is `duplicate()`, which stays local to each (see
 * `timeline-context-menu.tsx`'s module doc for why).
 */

import type React from "react";
import { EVENT_COLORS } from "../lib/event-palette";
import type { EventColor } from "../lib/calendar-types";
import { Kbd } from "../ui/kbd";
import { KEYBOARD_SPRING, KEYBOARD_SPRING_MS, prefersReducedMotion } from "../lib/springs";

export const COLOR_KEYS = Object.keys(EVENT_COLORS) as EventColor[];

// Scales out of the click point; gated on motion-safe.
export const POPUP_MOTION =
  "min-w-52 motion-safe:transition-[scale,opacity] motion-safe:duration-150 motion-safe:ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-safe:data-starting-style:scale-95 motion-safe:data-starting-style:opacity-0 motion-safe:data-ending-style:scale-95 motion-safe:data-ending-style:opacity-0";

export const findNode = (host: HTMLElement | null, id: string) =>
  host?.querySelector<HTMLElement>(`[data-cal-event="${CSS.escape(id)}"]`) ??
  null;

export function popIn(host: HTMLElement | null, id: string) {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const node = findNode(host, id);
      if (!node || prefersReducedMotion()) return;
      node.animate(
        [
          { opacity: 0, transform: "scale(0.92)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: KEYBOARD_SPRING_MS, easing: KEYBOARD_SPRING },
      );
    }),
  );
}

/** Swap one palette's classes for another on a live block, returning the undo. */
export function paintColor(
  node: HTMLElement,
  from: EventColor,
  to: EventColor,
): () => void {
  if (from === to) return () => {};
  const f = EVENT_COLORS[from];
  const t = EVENT_COLORS[to];
  const undos: (() => void)[] = [];
  const swap = (el: HTMLElement, a: string, b: string) => {
    const remove = a.split(" ").filter((c) => c && el.classList.contains(c));
    if (!remove.length) return;
    const add = b.split(" ").filter(Boolean);
    el.classList.remove(...remove);
    el.classList.add(...add);
    undos.push(() => {
      el.classList.remove(...add);
      el.classList.add(...remove);
    });
  };
  swap(node, f.tint, t.tint);
  swap(node, f.text, t.text);
  swap(node, f.ring, t.ring);
  node.querySelectorAll<HTMLElement>("span").forEach((el) =>
    swap(el, f.bar, t.bar),
  );
  return () => {
    for (const undo of undos) undo();
  };
}

export function Hint({ keys }: { keys: string[] }) {
  return (
    <span className="ms-auto flex shrink-0 items-center gap-1 ps-4">
      {keys.map((k, i) => (
        <Kbd key={i}>{k}</Kbd>
      ))}
    </span>
  );
}
