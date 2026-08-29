import React from "react";
import { AbsoluteFill } from "remotion";
import { CameraCapture, Caption, ChordOverlay, Shade } from "../Capture";
import markers from "../markers/keys.json";

export const KEYS_FROM = 6;
export const KEYS_RATE = 1.35;
const FROM = KEYS_FROM;
const RATE = KEYS_RATE;

export const Keys: React.FC = () => (
  <AbsoluteFill style={{ background: "#04050a" }}>
    <CameraCapture name="keys" track={markers} from={FROM} rate={RATE} zoom={1.25} smooth={0.06} />
    <Shade top bottom />
    <Caption kicker="Keys" title="Everything has a key." sub="~50 bindings. Remappable. Nothing the host page owns." at={2} />
    <ChordOverlay markers={markers} from={FROM} rate={RATE} />
  </AbsoluteFill>
);
