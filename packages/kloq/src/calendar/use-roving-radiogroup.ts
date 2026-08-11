"use client";

/**
 * use-roving-radiogroup — one tab stop per group, arrows move within it.
 *
 * The keyboard contract every `role="radiogroup"` (and tablist) of buttons
 * owes: exactly one item is tabbable, Arrow keys / Home / End move both the
 * roving tabindex and DOM focus. Modeled on the recurrence-scope dialog's
 * handling, extracted so the panel, the rrule builder and the pickers all
 * share it.
 *
 * Two modes:
 *  - `"follow"` (default) — arrows select as they move, the native radio
 *    behaviour. For cheap commits (a colour, a segmented control).
 *  - `"manual"` — arrows only move focus; Enter/Space activates via the
 *    button's own click. For pickers where selecting closes a popover.
 */

import { useRef, useState } from "react";
import type React from "react";

export interface RovingRadioGroupOptions<T extends string> {
  /** Item values, in visual/reading order. */
  values: readonly T[];
  /** The checked value, if any — the default tab stop. */
  checked: T | null | undefined;
  /** Selection. Required in `"follow"` mode; unused in `"manual"`. */
  onCheck?: (value: T) => void;
  /** Which arrow axis moves. Default `"both"`. */
  orientation?: "horizontal" | "vertical" | "both";
  /** `"follow"` selects on arrow; `"manual"` only moves focus. */
  select?: "follow" | "manual";
}

/**
 * Returns a props factory: spread `itemProps(value)` onto each item button.
 * Provides `ref`, `tabIndex` and `onKeyDown`; everything else (role,
 * aria-checked, onClick, classes) stays the caller's.
 */
export function useRovingRadioGroup<T extends string>({
  values,
  checked,
  onCheck,
  orientation = "both",
  select = "follow",
}: RovingRadioGroupOptions<T>) {
  const nodes = useRef(new Map<T, HTMLElement>());
  // manual mode ropes the tab stop to wherever focus last walked
  const [focused, setFocused] = useState<T | null>(null);
  // …and lets it go when a selection lands, so a reopened picker tabs to the
  // checked item, not wherever the arrows last wandered (render-phase reset)
  const [prevChecked, setPrevChecked] = useState(checked);
  if (checked !== prevChecked) {
    setPrevChecked(checked);
    setFocused(null);
  }

  const fallback =
    checked != null && values.includes(checked) ? checked : values[0];
  const tabbable =
    select === "manual" && focused != null && values.includes(focused)
      ? focused
      : fallback;

  const step = (from: T, delta: 1 | -1): T =>
    values[(values.indexOf(from) + delta + values.length) % values.length];

  return (value: T) => ({
    ref: (node: HTMLElement | null) => {
      if (node) nodes.current.set(value, node);
      else nodes.current.delete(value);
    },
    tabIndex: (value === tabbable ? 0 : -1) as 0 | -1,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const forward =
        (orientation !== "vertical" && e.key === "ArrowRight") ||
        (orientation !== "horizontal" && e.key === "ArrowDown");
      const back =
        (orientation !== "vertical" && e.key === "ArrowLeft") ||
        (orientation !== "horizontal" && e.key === "ArrowUp");
      let next: T | undefined;
      if (forward) next = step(value, 1);
      else if (back) next = step(value, -1);
      else if (e.key === "Home") next = values[0];
      else if (e.key === "End") next = values[values.length - 1];
      if (next === undefined) return;
      e.preventDefault();
      if (select === "follow") onCheck?.(next);
      else setFocused(next);
      nodes.current.get(next)?.focus();
    },
  });
}
