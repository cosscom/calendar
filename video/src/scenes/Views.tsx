import React from "react";
import { Capture, ChordOverlay, Shade } from "../Capture";
import { Kinetic, Stage, Window, inLength } from "../kinetic/Kinetic";
import markers from "../markers/views.json";

export const VIEWS_FROM = 10;
const FROM = VIEWS_FROM;
const RATE = 1.0;

const WINDOW = inLength("7 views", "type") + 10;
const CARD2 = 120;

export const Views: React.FC = () => (
  <Stage>
    <Window at={WINDOW}>
      <Capture name="views" from={FROM} rate={RATE} />
      <Shade top bottom />
      <ChordOverlay markers={markers} from={FROM} rate={RATE} linger={34} size={64} />
    </Window>
    <Kinetic text="7 views" mode="type" caret="|" size={140} hold={20} park until={CARD2} />
    <Kinetic text="*One* selection." mode="slide" size={150} at={CARD2} hold={50} />
  </Stage>
);
