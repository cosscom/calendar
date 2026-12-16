"use client";

/**
 * scroll-viewport — the ScrollArea's viewport for a view that composes the
 * parts itself, because it needs the element that scrolls: a ref, a key
 * handler, a data attribute. `ui/scroll-area`'s own `ScrollArea` keeps its
 * viewport to itself, and stays as coss ships it.
 */

import { cn } from "../lib/utils";
import { ScrollAreaPrimitive } from "../ui/scroll-area";

/**
 * The wrapper's viewport, minus its height (each view sizes its own) and its tab stop: these
 * views keep one tab stop of their own, on an event or a day, and the box they scroll in is not
 * a second.
 */
export function ScrollViewport({ className, ...props }: ScrollAreaPrimitive.Viewport.Props) {
  return (
    <ScrollAreaPrimitive.Viewport
      data-slot="scroll-area-viewport"
      tabIndex={undefined}
      className={cn(
        "rounded-[inherit] outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
        className,
      )}
      {...props}
    />
  );
}
