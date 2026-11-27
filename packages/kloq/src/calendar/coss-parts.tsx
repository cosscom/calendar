"use client";

/**
 * coss ui renderings of the two controls the core draws with plain elements:
 * the jump-to-now pill and the tip on the time-zone corner. Mount `cossParts`
 * and the core uses these instead.
 */

import { ArrowDown, ArrowUp } from "lucide-react";
import { memo } from "react";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { jumpToNowFrame, useJumpToNow, type JumpToNowProps } from "./jump-to-now";
import { useKloqSettings } from "./settings-context";
import type { KloqPlugin } from "./plugin";
import type { TooltipSlotProps } from "./slots";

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

export const cossParts: KloqPlugin = {
  name: "coss-parts",
  slots: { JumpToNow: CossJumpToNow, Tooltip: CossTooltip },
};
