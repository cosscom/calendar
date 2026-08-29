import React from "react";
import { AbsoluteFill, Series, interpolate, useCurrentFrame } from "remotion";
import { CameraCapture, Caption, Shade, type Markers } from "../Capture";
import weld from "../markers/physics-weld.json";
import create from "../markers/physics-create.json";
import promote from "../markers/physics-promote.json";
import resize from "../markers/physics-resize.json";
import align from "../markers/physics-align.json";
import failure from "../markers/physics-failure.json";

const TRACKS: Record<string, Markers> = { "physics-weld": weld, "physics-create": create, "physics-promote": promote, "physics-resize": resize, "physics-align": align, "physics-failure": failure };

type Clip = { name: string; from: number; to: number; title: string; sub: string; origin: [number, number]; zoom?: number; num: number };

export const CLIPS: Clip[] = [
  { name: "physics-weld", from: 6, to: 66, num: 3, title: "The weld", sub: "The point you grabbed never leaves the pointer. The origin waits at 40%.", origin: [0.3, 0.3] },
  { name: "physics-create", from: 8, to: 68, num: 2, title: "Visible magnetism", sub: "Eases into each 15-minute snap instead of teleporting.", origin: [0.14, 0.38] },
  { name: "physics-promote", from: 36, to: 104, num: 6, title: "Mid-gesture promotion", sub: "A timed draft morphs into the all-day lane without letting go.", origin: [0.6, 0.2] },
  { name: "physics-resize", from: 24, to: 80, num: 7, title: "Forgiving handles", sub: "8px hit zones past the edge. Duration re-derives every frame.", origin: [0.38, 0.42] },
  { name: "physics-align", from: 22, to: 80, num: 9, title: "Magnetic alignment", sub: "An edge within 4px of another event's edge — any column — bends the snap.", origin: [0.6, 0.35] },
  { name: "physics-failure", from: 30, to: 128, num: 8, title: "Failure has physics", sub: "The server said no. It springs back the way Escape does, then shakes.", origin: [0.68, 0.45] },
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
      <Caption kicker={`pin ${clip.num}`} title={clip.title} sub={clip.sub} at={2} />
    </AbsoluteFill>
  );
};

export const Physics: React.FC = () => (
  <AbsoluteFill style={{ background: "#04050a" }}>
    <Series>
      {CLIPS.map((c) => (
        <Series.Sequence key={c.name} durationInFrames={c.to - c.from}>
          <ClipView clip={c} />
        </Series.Sequence>
      ))}
    </Series>
  </AbsoluteFill>
);

export const PHYSICS_FRAMES = CLIPS.reduce((a, c) => a + (c.to - c.from), 0);
