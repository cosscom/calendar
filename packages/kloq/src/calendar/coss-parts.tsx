"use client";

/**
 * coss ui renderings of what the core draws with plain elements: the
 * jump-to-now pill, the tip on the time-zone corner and the box the time grid
 * scrolls in. Mount `cossParts` and the core uses these instead.
 */

import { ArrowDown, ArrowUp } from "lucide-react";
import { memo } from "react";
import { Button } from "../ui/button";
import { ScrollAreaPrimitive, ScrollBar } from "../ui/scroll-area";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { jumpToNowFrame, useJumpToNow, type JumpToNowProps } from "./jump-to-now";
import { useKloqSettings } from "./settings-context";
import type { KloqPlugin } from "./plugin";
import { ScrollViewport } from "./scroll-viewport";
import type { ScrollerProps, TooltipSlotProps } from "./slots";

export const CossJumpToNow = memo(function CossJumpToNow({
  scrollRef,
  todayIndex,
  narrow = false,
}: JumpToNowProps) {
  const { t } = useKloqSettings();
  const { dir, jump } = useJumpToNow({ scrollRef, todayIndex });
  if (dir === null) return null;
  return (
    <div className={jumpToNowFrame(narrow)}>
      <Button
        variant="outline"
        size="xs"
        className="pointer-events-auto rounded-full shadow-md"
        onClick={jump}
      >
        {dir === "up" ? <ArrowUp /> : <ArrowDown />}
        {t("grid_now_jump")}
      </Button>
    </div>
  );
});

export function CossTooltip({ label, children }: TooltipSlotProps) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipPopup>{label}</TooltipPopup>
    </Tooltip>
  );
}

/**
 * The time grid in a coss ScrollArea. The core's own element stays the one that scrolls, as the
 * viewport; the bar is drawn over the grid, so it takes no column of its own.
 */
export function CossScroller({ render, children }: ScrollerProps) {
  return (
    <ScrollAreaPrimitive.Root className="flex min-h-0 flex-1 flex-col">
      <ScrollViewport render={render}>
        <ScrollAreaPrimitive.Content data-slot="scroll-area-content" style={{ minWidth: 0 }}>
          {children}
        </ScrollAreaPrimitive.Content>
      </ScrollViewport>
      {/* over the events and the now-line, as a native bar is; a page mid-swipe would carry it across the grid */}
      <ScrollBar orientation="vertical" className="z-30 group-data-paging/pager:hidden" />
    </ScrollAreaPrimitive.Root>
  );
}

export const cossParts: KloqPlugin = {
  name: "coss-parts",
  slots: { JumpToNow: CossJumpToNow, Tooltip: CossTooltip, Scroller: CossScroller },
};
