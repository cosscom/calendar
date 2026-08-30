import React from "react";
import { Series } from "remotion";
import { CameraCapture, Capture, ChordOverlay, Shade, toScene } from "../Capture";
import { Kinetic, Stage, Window } from "../kinetic/Kinetic";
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

const WINDOW = 6;
const CARD1 = "Write it in English."; // the capture does the typing; the card names it
const CARD2 = lenA;
const CARD3 = lenA + lenB;

export const CommandK: React.FC = () => (
  <Stage>
    <Window at={WINDOW}>
      <Series>
        <Series.Sequence durationInFrames={lenA}>
          <CameraCapture name="cmdk" track={cmdk} from={CK_A.from} to={CK_A.to} rate={RATE} zoom={1.45} camera={[0.5, 0.3]} />
          <Shade top bottom />
          <ChordOverlay markers={cmdk} from={CK_A.from} rate={RATE} size={60} bottom={220} />
        </Series.Sequence>
        <Series.Sequence durationInFrames={lenB}>
          <CameraCapture name="cmdk" track={cmdk} from={CK_B.from} to={CK_B.to} rate={RATE} zoom={1.45} camera={[0.5, 0.35]} />
          <Shade top bottom />
          <ChordOverlay markers={cmdk} from={CK_B.from} rate={RATE} size={60} bottom={220} />
        </Series.Sequence>
        <Series.Sequence durationInFrames={100}>
          <Capture name="timezones" from={TZ_FROM} zoom={1.25} origin={[0, 0.5]} />
          <Shade top bottom />
        </Series.Sequence>
      </Series>
    </Window>
    <Kinetic text={CARD1} mode="type" caret="|" size={96} at={4} hold={30} park until={CARD2} />
    <Kinetic text="Move it *✨* in English" mode="words" size={96} at={CARD2} hold={30} park until={CARD3} />
    <Kinetic text="Tokyo, *in the gutter.*" mode="words" size={84} weight={600} at={CARD3 + 6} hold={30} park />
  </Stage>
);
