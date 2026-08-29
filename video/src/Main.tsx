import React from "react";
import {
  AbsoluteFill,
  Audio,
  Series,
  interpolate,
  staticFile,
  useVideoConfig,
} from "remotion";
import { Intro } from "./scenes/Intro";
import { DragScene } from "./scenes/DragScene";
import { QuickAddScene } from "./scenes/QuickAddScene";
import { ShortcutsScene } from "./scenes/ShortcutsScene";
import { ScreenReaderScene } from "./scenes/ScreenReaderScene";
import { ThemesScene } from "./scenes/ThemesScene";
import { Outro } from "./scenes/Outro";

export const DURATIONS = {
  intro: 140,
  drag: 230,
  quickAdd: 290,
  shortcuts: 250,
  screenReader: 285,
  themes: 210,
  outro: 190,
};

export const TOTAL = Object.values(DURATIONS).reduce((a, b) => a + b, 0);

export const Main: React.FC = () => {
  const { durationInFrames } = useVideoConfig();
  return (
    <AbsoluteFill style={{ background: "#04050a" }}>
      <Audio
        src={staticFile("audio/voxel-revolution.mp3")}
        volume={(f) =>
          interpolate(
            f,
            [0, 30, durationInFrames - 75, durationInFrames - 10],
            [0, 0.55, 0.55, 0],
            { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
          )
        }
      />
      <Series>
        <Series.Sequence durationInFrames={DURATIONS.intro}>
          <Intro />
        </Series.Sequence>
        <Series.Sequence durationInFrames={DURATIONS.drag}>
          <DragScene />
        </Series.Sequence>
        <Series.Sequence durationInFrames={DURATIONS.quickAdd}>
          <QuickAddScene />
        </Series.Sequence>
        <Series.Sequence durationInFrames={DURATIONS.shortcuts}>
          <ShortcutsScene />
        </Series.Sequence>
        <Series.Sequence durationInFrames={DURATIONS.screenReader}>
          <ScreenReaderScene />
        </Series.Sequence>
        <Series.Sequence durationInFrames={DURATIONS.themes}>
          <ThemesScene />
        </Series.Sequence>
        <Series.Sequence durationInFrames={DURATIONS.outro}>
          <Outro />
        </Series.Sequence>
      </Series>
    </AbsoluteFill>
  );
};
