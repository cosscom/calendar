import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { Kinetic, Stage } from "../kinetic/Kinetic";

const CARD2 = 95;

export const Outro: React.FC = () => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const opacity = interpolate(frame, [durationInFrames - 24, durationInFrames], [1, 0], { extrapolateLeft: "clamp" });
  return (
    <AbsoluteFill style={{ opacity }}>
      <Stage>
        <Kinetic text={"PUT IT ON\nYOUR\n*CALENDAR*"} mode="lines" size={150} hold={45} />
        <Kinetic text="kloq.dev" mode="fade" size={110} weight={600} at={CARD2} hold={200} />
        <Kinetic text="npx shadcn@latest add @kloq/kloq" mode="fade" mono size={36} at={CARD2 + 12} hold={200} y={110} />
      </Stage>
    </AbsoluteFill>
  );
};
