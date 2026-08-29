"use client";

/**
 * use-roving-radiogroup — one tab stop per group; arrows/Home/End move it.
 * `"follow"` selects as focus moves; `"manual"` only moves focus.
 */

import { useRef, useState } from "react";
import type React from "react";

export interface RovingRadioGroupOptions<T extends string> {
  values: readonly T[];
  checked: T | null | undefined;
  onCheck?: (value: T) => void;
  orientation?: "horizontal" | "vertical" | "both";
  select?: "follow" | "manual";
}

/** Returns a props factory: spread `itemProps(value)` onto each item (ref, tabIndex, onKeyDown). */
export function useRovingRadioGroup<T extends string>({
  values,
  checked,
  onCheck,
  orientation = "both",
  select = "follow",
}: RovingRadioGroupOptions<T>) {
  const nodes = useRef(new Map<T, HTMLElement>());
  const [focused, setFocused] = useState<T | null>(null);
  // render-phase reset: a new selection releases the manual tab stop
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
