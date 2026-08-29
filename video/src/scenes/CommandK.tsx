import React from "react";
import { AbsoluteFill, Series } from "remotion";
import { CameraCapture, Caption, Capture, ChordOverlay, Shade, toScene } from "../Capture";
import cmdk from "../markers/cmdk.json";
import tz from "../markers/timezones.json";

export const CK_RATE = 1.35;
const RATE = CK_RATE;
const enters = cmdk.markers.filter((m) => m.label === "↵").map((m) => m.frame);
const cmdKs = cmdk.markers.filter((m) => m.label === "⌘ K").map((m) => m.frame);
// A: open ⌘K, write the event, create it. B: select it, ⌘K "move", plain English.
export const CK_A = { from: 8, to: (enters[1] ?? enters[0]) + 40 };
export const CK_B = { from: (cmdKs[1] ?? CK_A.to) - 14, to: cmdk.frames };
const lenA = toScene(CK_A.to, CK_A.from, RATE);
const lenB = toScene(CK_B.to, CK_B.from, RATE);
const TZ_FROM = tz.markers.find((m) => m.label === "grid")!.frame - 6;
export const COMMANDK_FRAMES = lenA + lenB + 100;

export const CommandK: React.FC = () => (
  <AbsoluteFill style={{ background: "#04050a" }}>
    <Series>
      <Series.Sequence durationInFrames={lenA}>
        <CameraCapture name="cmdk" track={cmdk} from={CK_A.from} to={CK_A.to} rate={RATE} zoom={1.45} camera={[0.5, 0.3]} />
        <Shade top bottom />
        <Caption kicker="⌘K" title="Write the event." sub="Quick add parses dates, times, durations, people and places as you type — and underlines what it understood." at={2} corner="bl" />
        <ChordOverlay markers={cmdk} from={CK_A.from} rate={RATE} size={60} bottom={220} />
      </Series.Sequence>
      <Series.Sequence durationInFrames={lenB}>
        <CameraCapture name="cmdk" track={cmdk} from={CK_B.from} to={CK_B.to} rate={RATE} zoom={1.45} camera={[0.5, 0.35]} />
        <Shade top bottom />
        <Caption kicker="⌘K" title="Then move it in English." sub="“friday 3pm”, “+2h”, “a day later” — natural-language move on the selection." at={2} corner="bl" />
        <ChordOverlay markers={cmdk} from={CK_B.from} rate={RATE} size={60} bottom={220} />
      </Series.Sequence>
      <Series.Sequence durationInFrames={100}>
        <Capture name="timezones" from={TZ_FROM} zoom={1.25} origin={[0, 0.5]} />
        <Shade top bottom />
        <Caption kicker="Time zones" title="A second zone, in the gutter." sub="Redraw the grid in Tokyo, keep New York beside it. All Intl — no tz database shipped." at={2} corner="tr" />
      </Series.Sequence>
    </Series>
  </AbsoluteFill>
);
