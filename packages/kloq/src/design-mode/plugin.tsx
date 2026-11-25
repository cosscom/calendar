"use client";

import { DesignModeToggleContext, useKloqApp } from "../calendar/app-context";
import type { KloqPlugin, KloqPluginProviderProps } from "../calendar/plugin";
import { DesignModeHint } from "./design-mode-hint";
import { DesignModeOverlay } from "./design-mode-overlay";
import { DesignModeProvider, useDesignMode } from "./design-mode-provider";

/** Publishes the toggle to the core, so ⌘K can offer it without importing design mode. */
function ToggleBridge({ children }: { children: React.ReactNode }) {
  const { toggle } = useDesignMode();
  return <DesignModeToggleContext.Provider value={toggle}>{children}</DesignModeToggleContext.Provider>;
}

function DesignModeScope({ rootRef, globalShortcuts, children }: KloqPluginProviderProps) {
  return (
    <DesignModeProvider scopeRef={rootRef} globalToggle={globalShortcuts}>
      <ToggleBridge>{children}</ToggleBridge>
    </DesignModeProvider>
  );
}

function DesignModeLayer() {
  const { designMode } = useKloqApp();
  return (
    <>
      {designMode.enabled ? <DesignModeOverlay /> : null}
      {designMode.hint ? <DesignModeHint /> : null}
    </>
  );
}

/** Figma-style design mode (⌥D). The host's `designMode` prop still switches it off or hides the pill. */
export const designMode: KloqPlugin = {
  name: "design-mode",
  Provider: DesignModeScope,
  Overlay: DesignModeLayer,
};
