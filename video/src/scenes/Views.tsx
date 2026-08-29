import React from "react";
import { AbsoluteFill } from "remotion";
import { Caption, Capture, ChordOverlay, Shade } from "../Capture";
import markers from "../markers/views.json";

export const VIEWS_FROM = 10;
const FROM = VIEWS_FROM;
const RATE = 1.0;

export const Views: React.FC = () => (
  <AbsoluteFill style={{ background: "#04050a" }}>
    <Capture name="views" from={FROM} rate={RATE} />
    <Shade top bottom />
    <Caption kicker="Views" title="Day · 3-day · week · month · year · agenda" sub="FLIP-morphed. The selection survives every switch." at={2} />
    <ChordOverlay markers={markers} from={FROM} rate={RATE} linger={34} size={64} />
  </AbsoluteFill>
);
