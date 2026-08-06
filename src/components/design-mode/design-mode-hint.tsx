"use client";

import type React from "react";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { useDesignMode } from "./design-mode-provider";

/** Always-visible pill, bottom-left: the invitation to press ⌥D. */
export function DesignModeHint(): React.ReactElement {
  const { enabled, toggle } = useDesignMode();
  return (
    <button
      type="button"
      onClick={toggle}
      className="fixed bottom-4 left-4 z-50 inline-flex items-center gap-1.5 rounded-full border bg-background/80 py-1.5 pr-3 pl-2 text-muted-foreground text-xs shadow-xs backdrop-blur transition-colors hover:text-foreground"
      aria-pressed={enabled}
    >
      <KbdGroup>
        <Kbd>⌥</Kbd>
        <Kbd>D</Kbd>
      </KbdGroup>
      design mode
      {enabled ? (
        <span className="size-1.5 rounded-full bg-red-500" aria-hidden />
      ) : null}
    </button>
  );
}
