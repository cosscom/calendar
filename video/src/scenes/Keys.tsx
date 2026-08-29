import React from "react";
import { AbsoluteFill } from "remotion";
import { Caption, Capture, ChordOverlay, Shade } from "../Capture";
import markers from "../markers/keys.json";

const FROM = 6;
const RATE = 1.35;

export const Keys: React.FC = () => (
  <AbsoluteFill style={{ background: "#04050a" }}>
    <Capture name="keys" from={FROM} rate={RATE} />
    <Shade top bottom />
    <Caption kicker="Keys" title="Everything has a key." sub="~50 bindings. Remappable. Nothing the host page owns." at={2} />
    <ChordOverlay markers={markers} from={FROM} rate={RATE} />
  </AbsoluteFill>
);
