"use client";

import * as React from "react";
import { useKloqSettings } from "../calendar/settings-context";
import { useOptionalKloqStore } from "../calendar/store-context";
import { useDesignMode } from "./design-mode-provider";
import { InspectLayer, InspectSection } from "./inspect";
import { MotionSection } from "./motion";
import { NetworkSection } from "./network";
import { OverlayLayers, OverlaysSection } from "./overlays";
import { Panel } from "./panel";
import { usePanelState } from "./panel-state";
import { PinsLayer, TourSection } from "./pins-layer";
import { ThemeSection } from "./theme";

export function DesignModeOverlay(): React.ReactElement | null {
  const { enabled, setEnabled } = useDesignMode();
  const [state, patch] = usePanelState();
  const store = useOptionalKloqStore();
  const settings = useKloqSettings();
  if (!enabled) return null;
  return (
    // NOT aria-hidden: the panel holds real controls; decorative layers opt out individually.
    <div data-design-overlay className="pointer-events-none fixed inset-0 z-50">
      <OverlayLayers overlays={state.overlays} width={state.width} settings={settings} />
      <InspectLayer store={store} settings={settings} />
      <PinsLayer />
      <Panel state={state} patch={patch} onClose={() => setEnabled(false)}>
        <InspectSection />
        <MotionSection settings={settings} />
        <TourSection />
        <OverlaysSection state={state} patch={patch} />
        <ThemeSection />
        <NetworkSection />
      </Panel>
    </div>
  );
}
