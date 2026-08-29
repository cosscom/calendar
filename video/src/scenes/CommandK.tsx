import React from "react";
import { AbsoluteFill, Series } from "remotion";
import { Caption, Capture, ChordOverlay, Shade, toScene } from "../Capture";
import cmdk from "../markers/cmdk.json";
import tz from "../markers/timezones.json";

const RATE = 1.35;
const enters = cmdk.markers.filter((m) => m.label === "↵").map((m) => m.frame);
const cmdKs = cmdk.markers.filter((m) => m.label === "⌘ K").map((m) => m.frame);
// A: open ⌘K, write the event, create it. B: select it, ⌘K "move", plain English.
const A = { from: 8, to: (enters[1] ?? enters[0]) + 40 };
const B = { from: (cmdKs[1] ?? A.to) - 14, to: cmdk.frames };
const lenA = toScene(A.to, A.from, RATE);
const lenB = toScene(B.to, B.from, RATE);
const TZ_FROM = tz.markers.find((m) => m.label === "grid")!.frame - 6;
export const COMMANDK_FRAMES = lenA + lenB + 100;

export const CommandK: React.FC = () => (
  <AbsoluteFill style={{ background: "#04050a" }}>
    <Series>
      <Series.Sequence durationInFrames={lenA}>
        <Capture name="cmdk" from={A.from} to={A.to} rate={RATE} zoom={1.15} origin={[0.5, 0.3]} />
        <Shade top bottom />
        <Caption kicker="⌘K" title="Write the event." sub="Quick add parses dates, times, durations, people and places as you type — and underlines what it understood." at={2} corner="bl" />
        <ChordOverlay markers={cmdk} from={A.from} rate={RATE} size={60} bottom={220} />
      </Series.Sequence>
      <Series.Sequence durationInFrames={lenB}>
        <Capture name="cmdk" from={B.from} to={B.to} rate={RATE} zoom={1.15} origin={[0.5, 0.3]} />
        <Shade top bottom />
        <Caption kicker="⌘K" title="Then move it in English." sub="“friday 3pm”, “+2h”, “a day later” — natural-language move on the selection." at={2} corner="bl" />
        <ChordOverlay markers={cmdk} from={B.from} rate={RATE} size={60} bottom={220} />
      </Series.Sequence>
      <Series.Sequence durationInFrames={100}>
        <Capture name="timezones" from={TZ_FROM} zoom={1.25} origin={[0, 0.5]} />
        <Shade top bottom />
        <Caption kicker="Time zones" title="A second zone, in the gutter." sub="Redraw the grid in Tokyo, keep New York beside it. All Intl — no tz database shipped." at={2} corner="tr" />
      </Series.Sequence>
    </Series>
  </AbsoluteFill>
);
