import React from "react";
import { AbsoluteFill } from "remotion";
import { CameraCapture, Caption, ChordOverlay, Shade } from "../Capture";
import markers from "../markers/design-mode.json";

export const DM_FROM = 8;
const FROM = DM_FROM;
const RATE = 1.0;

export const DesignMode: React.FC = () => (
  <AbsoluteFill style={{ background: "#04050a" }}>
    <CameraCapture name="design-mode" track={markers} from={FROM} rate={RATE} zoom={1.18} camera={[0.62, 0.5]} />
    <Shade bottom />
    <Caption kicker="For the people building with it" title="Design mode — ⌥D" sub="A dev-time overlay. Pins explain each interaction in place; the inspector streams the drag engine live. Ships off." at={2} corner="bl" />
    <ChordOverlay markers={markers} from={FROM} rate={RATE} size={64} bottom={220} />
  </AbsoluteFill>
);
