import React from "react";
import { CameraCapture, ChordOverlay, Shade } from "../Capture";
import { Kinetic, Stage, Window, inLength } from "../kinetic/Kinetic";
import markers from "../markers/design-mode.json";

export const DM_FROM = 8;
const FROM = DM_FROM;
const RATE = 1.0;

const WINDOW = inLength("⌥ D", "slide") + 12;
const CARD2 = 120;

export const DesignMode: React.FC = () => (
  <Stage>
    <Window at={WINDOW}>
      <CameraCapture name="design-mode" track={markers} from={FROM} rate={RATE} zoom={1.18} camera={[0.62, 0.5]} />
      <Shade bottom />
      <ChordOverlay markers={markers} from={FROM} rate={RATE} size={64} bottom={220} />
    </Window>
    <Kinetic text="⌥ D" mode="slide" mono size={180} hold={20} park until={CARD2} />
    <Kinetic text="The craft *explains itself.*" mode="words" size={96} weight={600} at={CARD2} hold={60} />
  </Stage>
);
