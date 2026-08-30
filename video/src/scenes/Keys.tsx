import React from "react";
import { CameraCapture, ChordOverlay, Shade } from "../Capture";
import { Kinetic, Stage, Window, inLength } from "../kinetic/Kinetic";
import markers from "../markers/keys.json";

export const KEYS_FROM = 6;
export const KEYS_RATE = 1.35;
const FROM = KEYS_FROM;
const RATE = KEYS_RATE;

const CARD1 = "Everything\nhas\na *key.*";
const WINDOW = inLength(CARD1, "lines") + 10;
const CARD2 = 180;

export const Keys: React.FC = () => (
  <Stage>
    <Window at={WINDOW}>
      <CameraCapture name="keys" track={markers} from={FROM} rate={RATE} zoom={1.25} smooth={0.06} />
      <Shade top bottom />
      <ChordOverlay markers={markers} from={FROM} rate={RATE} />
    </Window>
    <Kinetic text={CARD1} mode="lines" size={150} align="left" hold={20} park until={CARD2} />
    <Kinetic text="~50 bindings. *Remappable.*" mode="words" size={84} weight={600} at={CARD2} hold={60} />
  </Stage>
);
