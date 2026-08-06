"use client";

import type { ReactNode } from "react";
import { DesignModeHint } from "./design-mode-hint";
import { DesignModeOverlay } from "./design-mode-overlay";
import { DesignModeProvider } from "./design-mode-provider";

/**
 * Standalone design mode — wrap any subtree (not just <Chrono>) to get the
 * ⌥D inspector, annotation pins (via data-craft attributes), and hover
 * measurements over your own UI.
 */
export function ChronoDesignMode({
  children,
  hint = true,
}: {
  children?: ReactNode;
  hint?: boolean;
}) {
  return (
    <DesignModeProvider>
      {children}
      <DesignModeOverlay />
      {hint ? <DesignModeHint /> : null}
    </DesignModeProvider>
  );
}
