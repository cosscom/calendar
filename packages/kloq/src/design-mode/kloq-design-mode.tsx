"use client";

import * as React from "react";
import { DesignModeHint } from "./design-mode-hint";
import { DesignModeProvider, useDesignMode } from "./design-mode-provider";

const DesignModeOverlay = React.lazy(() =>
  import("./design-mode-overlay").then((m) => ({
    default: m.DesignModeOverlay,
  })),
);

// Loads the overlay chunk only once design mode is first enabled.
function LazyOverlay(): React.ReactElement | null {
  const { enabled } = useDesignMode();
  if (!enabled) return null;
  return (
    <React.Suspense fallback={null}>
      <DesignModeOverlay />
    </React.Suspense>
  );
}

/**
 * Standalone design mode — wrap any subtree (not just <Kloq>) to get the
 * ⌥D inspector, annotation pins (via data-craft attributes), and hover
 * measurements over your own UI.
 */
export function KloqDesignMode({
  children,
  hint = true,
}: {
  children?: React.ReactNode;
  hint?: boolean;
}) {
  return (
    <DesignModeProvider>
      {children}
      <LazyOverlay />
      {hint ? <DesignModeHint /> : null}
    </DesignModeProvider>
  );
}
