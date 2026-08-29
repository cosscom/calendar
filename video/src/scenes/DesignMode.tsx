import React from "react";
import { AbsoluteFill } from "remotion";
import { Caption, Capture, ChordOverlay, Shade } from "../Capture";
import markers from "../markers/design-mode.json";

const FROM = 8;
const RATE = 1.0;

export const DesignMode: React.FC = () => (
  <AbsoluteFill style={{ background: "#04050a" }}>
    <Capture name="design-mode" from={FROM} rate={RATE} />
    <Shade bottom />
    <Caption kicker="⌥ D" title="Design mode" sub="15 pins explain the craft in place. The inspector streams drag velocity live." at={2} corner="bl" />
    <ChordOverlay markers={markers} from={FROM} rate={RATE} size={64} bottom={220} />
  </AbsoluteFill>
);
