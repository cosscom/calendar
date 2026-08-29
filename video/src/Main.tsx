import React from "react";
import { AbsoluteFill, Audio, Sequence, Series, getStaticFiles, interpolate, staticFile, useVideoConfig } from "remotion";
import { ColdOpen } from "./scenes/ColdOpen";
import { Component } from "./scenes/Component";
import { PHYSICS_FRAMES, Physics } from "./scenes/Physics";
import { Keys } from "./scenes/Keys";
import { Views } from "./scenes/Views";
import { Scale } from "./scenes/Scale";
import { COMMANDK_FRAMES, CommandK } from "./scenes/CommandK";
import { DesignMode } from "./scenes/DesignMode";
import { Themes } from "./scenes/Themes";
import { Outro } from "./scenes/Outro";
import { loadFonts } from "./fonts";
import { FONT_STACK } from "./ui";

export const SCENES = [
  { id: "cold-open", frames: 100, C: ColdOpen },
  { id: "component", frames: 150, C: Component },
  { id: "physics", frames: PHYSICS_FRAMES, C: Physics },
  { id: "keys", frames: 300, C: Keys },
  { id: "views", frames: 240, C: Views },
  { id: "scale", frames: 240, C: Scale },
  { id: "command-k", frames: COMMANDK_FRAMES, C: CommandK },
  { id: "design-mode", frames: 240, C: DesignMode },
  { id: "themes", frames: 190, C: Themes },
  { id: "outro", frames: 200, C: Outro },
] as const;

export const TOTAL = SCENES.reduce((a, s) => a + s.frames, 0);

const files = new Set(getStaticFiles().map((f) => f.name));
const has = (p: string) => files.has(p);

/**
 * Audio is drop-in: `public/audio/music.mp3` (falls back to the Kevin MacLeod
 * track) and one optional voice-over per scene, `public/audio/vo/<scene-id>.mp3`.
 * Music ducks under any scene that has a voice file.
 */
export const Main: React.FC = () => {
  const { durationInFrames } = useVideoConfig();
  loadFonts();
  const music = has("audio/music.mp3") ? "audio/music.mp3" : "audio/voxel-revolution.mp3";
  let cursor = 0;
  const vo = SCENES.map((s) => {
    const start = cursor;
    cursor += s.frames;
    const file = `audio/vo/${s.id}.mp3`;
    return has(file) ? { start, frames: s.frames, file } : null;
  });
  const ducked = (f: number) => vo.some((v) => v && f >= v.start && f < v.start + v.frames);

  return (
    <AbsoluteFill style={{ background: "#04050a", fontFamily: FONT_STACK }}>
      <Audio
        src={staticFile(music)}
        volume={(f) => {
          const base = interpolate(f, [0, 20, durationInFrames - 120, durationInFrames - 78], [0, 0.6, 0.6, 0], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          });
          return ducked(f) ? base * 0.35 : base;
        }}
      />
      {vo.map((v) =>
        v ? (
          <Sequence key={v.file} from={v.start} durationInFrames={v.frames}>
            <Audio src={staticFile(v.file)} />
          </Sequence>
        ) : null,
      )}
      <Series>
        {SCENES.map((s) => (
          <Series.Sequence key={s.id} durationInFrames={s.frames}>
            <s.C />
          </Series.Sequence>
        ))}
      </Series>
    </AbsoluteFill>
  );
};
