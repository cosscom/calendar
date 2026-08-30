import React from "react";
import { AbsoluteFill, Series, interpolate, useCurrentFrame } from "remotion";
import { CameraCapture, Shade, toScene, type Markers } from "../Capture";
import { Kinetic, Stage, Window, inLength } from "../kinetic/Kinetic";
import weld from "../markers/physics-weld.json";
import create from "../markers/physics-create.json";
import promote from "../markers/physics-promote.json";
import resize from "../markers/physics-resize.json";
import align from "../markers/physics-align.json";
import failure from "../markers/physics-failure.json";

const TRACKS: Record<string, Markers> = { "physics-weld": weld, "physics-create": create, "physics-promote": promote, "physics-resize": resize, "physics-align": align, "physics-failure": failure };

type Clip = { name: string; from: number; to: number; origin: [number, number]; zoom?: number };

export const CLIPS: Clip[] = [
  { name: "physics-weld", from: 6, to: 66, origin: [0.3, 0.3] },
  { name: "physics-create", from: 8, to: 68, origin: [0.14, 0.38] },
  { name: "physics-promote", from: 36, to: 104, origin: [0.6, 0.2] },
  { name: "physics-resize", from: 24, to: 80, origin: [0.38, 0.42] },
  { name: "physics-align", from: 22, to: 80, origin: [0.6, 0.35] },
  { name: "physics-failure", from: 30, to: 128, origin: [0.68, 0.45] },
];

const ClipView: React.FC<{ clip: Clip }> = ({ clip }) => {
  const frame = useCurrentFrame();
  const len = clip.to - clip.from;
  const inO = interpolate(frame, [0, 5], [0, 1], { extrapolateRight: "clamp" });
  const zoom = (clip.zoom ?? 1.45) + interpolate(frame, [0, len], [0, 0.05]);
  return (
    <AbsoluteFill style={{ opacity: inO }}>
      <CameraCapture name={clip.name} track={TRACKS[clip.name]} from={clip.from} to={clip.to} zoom={zoom} smooth={0.1} />
      <Shade top />
    </AbsoluteFill>
  );
};

const FAIL_START = CLIPS.slice(0, -1).reduce((a, c) => a + (c.to - c.from), 0);
const fail = CLIPS[CLIPS.length - 1];
const SYNCING = FAIL_START + toScene(failure.markers.find((m) => m.label === "syncing")!.frame, fail.from);
const REVERT = FAIL_START + toScene(failure.markers.find((m) => m.label === "revert")!.frame, fail.from);
const WINDOW = inLength("Hand-tuned", "chars") - 6;

export const Physics: React.FC = () => (
  <Stage>
    <Window at={WINDOW}>
      <Series>
        {CLIPS.map((c) => (
          <Series.Sequence key={c.name} durationInFrames={c.to - c.from}>
            <ClipView clip={c} />
          </Series.Sequence>
        ))}
      </Series>
    </Window>
    <Kinetic text="Hand-tuned" mode="chars" size={190} hold={20} park until={SYNCING} />
    <Kinetic text={"*\\**say no"} mode="chars" size={150} at={SYNCING} hold={REVERT - SYNCING - inLength("*\\**say no", "chars") - 6} />
    <Kinetic text="it springs back." mode="words" size={96} weight={600} at={REVERT} hold={24} />
  </Stage>
);

export const PHYSICS_FRAMES = CLIPS.reduce((a, c) => a + (c.to - c.from), 0);
