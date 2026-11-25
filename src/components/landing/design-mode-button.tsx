"use client";

import { useDesignMode } from "@kloq/kloq/design-mode";
import { Button } from "@/components/ui/button";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";

/** Lives inside <Kloq>'s chrome slot, so it reaches the calendar's own design-mode provider. */
export function DesignModeButton() {
  const { enabled, toggle } = useDesignMode();
  return (
    <Button size="sm" variant="outline" aria-pressed={enabled} onClick={toggle}>
      <KbdGroup>
        <Kbd>⌥</Kbd>
        <Kbd>D</Kbd>
      </KbdGroup>
      <span className="max-sm:hidden">design mode</span>
      <span
        aria-hidden
        className={cn("size-1.5 rounded-full", enabled ? "bg-brand" : "bg-muted-foreground/30")}
      />
    </Button>
  );
}
