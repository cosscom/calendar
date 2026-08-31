import React from "react";
import { AbsoluteFill, Audio, Series, getStaticFiles, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Kinetic, Stage, inLength } from "./kinetic/Kinetic";
import { loadFonts } from "./fonts";
import { FONT_STACK, MONO_STACK } from "./ui";
import { MarkReveal, LockupReveal } from "./assets/Logo";
import { SpringTrace } from "./assets/SpringTrace";
import { ChordMontage, chordMontageFrames } from "./assets/Chords";
import { ViewMorph, viewMorphFrames } from "./assets/ViewMorph";
import { PerfHud } from "./assets/PerfHud";
import { QuickAdd, quickAddFrames } from "./assets/QuickAdd";
import { PinsBloom, pinsBloomFrames } from "./assets/PinsBloom";
import { ThemeCycle, themeCycleFrames } from "./assets/ThemeCycle";
import perf from "./markers/perf.json";

const Fade: React.FC<{ out?: number; children: React.ReactNode }> = ({ out = 0, children }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const opacity =
    interpolate(frame, [0, 8], [0, 1], { extrapolateRight: "clamp" }) *
    (out ? interpolate(frame, [durationInFrames - out, durationInFrames], [1, 0], { extrapolateLeft: "clamp" }) : 1);
  return <AbsoluteFill style={{ opacity }}>{children}</AbsoluteFill>;
};

const Logo: React.FC = () => (
  <Fade out={10}>
    <Stage>
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
        <MarkReveal at={6} size={380} />
      </AbsoluteFill>
    </Stage>
  </Fade>
);

const Thesis: React.FC = () => (
  <Stage>
    <Kinetic text={"Every *pixel*\non a spring."} mode="words" size={130} hold={40} />
  </Stage>
);

const SPRING_CARD = "One drag.";
const SPRING_AT = inLength(SPRING_CARD, "chars") + 8;
const Spring: React.FC = () => (
  <Fade out={10}>
    <Stage>
      <SpringTrace at={SPRING_AT} />
      <Kinetic text={SPRING_CARD} mode="chars" size={150} hold={12} park />
    </Stage>
  </Fade>
);

const KEYS_CARD = "Everything has a *key.*";
const KEYS_AT = inLength(KEYS_CARD, "words") + 10;
const Keys: React.FC = () => (
  <Fade out={8}>
    <Stage>
      <ChordMontage at={KEYS_AT} bottom={400} />
      <Kinetic text={KEYS_CARD} mode="words" size={110} hold={12} park />
    </Stage>
  </Fade>
);

const VIEWS_CARD = "7 views";
const VIEWS_AT = inLength(VIEWS_CARD, "type") + 10;
const Views: React.FC = () => (
  <Fade out={8}>
    <Stage>
      <ViewMorph at={VIEWS_AT} />
      <Kinetic text={VIEWS_CARD} mode="type" caret="|" size={140} hold={12} park />
    </Stage>
  </Fade>
);

const SCALE_CARD = `*${perf.count.toLocaleString()}* events`;
const SCALE_AT = inLength(SCALE_CARD, "chars") + 8;
const Scale: React.FC = () => (
  <Fade out={8}>
    <Stage>
      <PerfHud at={SCALE_AT} />
      <Kinetic text={SCALE_CARD} mode="chars" size={150} hold={12} park />
    </Stage>
  </Fade>
);

const QA_CARD = "Write it in *English.*";
const QA_AT = inLength(QA_CARD, "words") + 10;
const Qa: React.FC = () => (
  <Fade out={8}>
    <Stage>
      <QuickAdd at={QA_AT} />
      <Kinetic text={QA_CARD} mode="words" size={110} hold={12} park />
    </Stage>
  </Fade>
);

const PINS_CARD = "⌥ D";
const PINS_AT = inLength(PINS_CARD, "slide") + 12;
const Pins: React.FC = () => (
  <Fade out={8}>
    <Stage>
      <PinsBloom at={PINS_AT} />
      <Kinetic text={PINS_CARD} mode="slide" mono size={170} hold={12} park />
    </Stage>
  </Fade>
);

const THEMES_CARD = "*19* themes";
const THEMES_AT = inLength(THEMES_CARD, "chars") + 8;
const ThemesScene: React.FC = () => (
  <Fade out={8}>
    <Stage>
      <ThemeCycle at={THEMES_AT} />
      <Kinetic text={THEMES_CARD} mode="chars" size={150} hold={12} park />
    </Stage>
  </Fade>
);

const OUTRO_CARD2 = 92;
const OutroScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const opacity = interpolate(frame, [durationInFrames - 24, durationInFrames], [1, 0], { extrapolateLeft: "clamp" });
  const line = (at: number) =>
    interpolate(frame, [at, at + 12], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ opacity }}>
      <Stage>
        <Kinetic text={"PUT IT ON\nYOUR\n*CALENDAR*"} mode="lines" size={150} hold={38} />
        <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", gap: 26 }}>
          {frame >= OUTRO_CARD2 ? <LockupReveal at={OUTRO_CARD2} size={190} /> : null}
          <div style={{ fontFamily: MONO_STACK, fontSize: 21, letterSpacing: 6, textTransform: "uppercase", color: "#5d6274", opacity: line(OUTRO_CARD2 + 30) }}>
            announces once on drop
          </div>
          <div style={{ fontSize: 72, fontWeight: 600, letterSpacing: -2, color: "#f2f2f5", opacity: line(OUTRO_CARD2 + 38) }}>
            kloq<span style={{ color: "#818cf8" }}>.dev</span>
          </div>
          <div style={{ fontFamily: MONO_STACK, fontSize: 27, color: "#8b90a3", opacity: line(OUTRO_CARD2 + 46) }}>
            npx shadcn@latest add @kloq/kloq
          </div>
        </AbsoluteFill>
      </Stage>
    </AbsoluteFill>
  );
};

export const REEL_SCENES = [
  { id: "reel-logo", frames: 85, C: Logo },
  { id: "reel-thesis", frames: 80, C: Thesis },
  { id: "reel-spring", frames: Math.ceil(SPRING_AT + 130), C: Spring },
  { id: "reel-keys", frames: Math.ceil(KEYS_AT + chordMontageFrames() + 16), C: Keys },
  { id: "reel-views", frames: Math.ceil(VIEWS_AT + viewMorphFrames()), C: Views },
  { id: "reel-scale", frames: Math.ceil(SCALE_AT + 116), C: Scale },
  { id: "reel-quick-add", frames: Math.ceil(QA_AT + quickAddFrames()), C: Qa },
  { id: "reel-pins", frames: Math.ceil(PINS_AT + pinsBloomFrames()), C: Pins },
  { id: "reel-themes", frames: Math.ceil(THEMES_AT + themeCycleFrames()), C: ThemesScene },
  { id: "reel-outro", frames: 220, C: OutroScene },
] as const;

export const REEL_TOTAL = REEL_SCENES.reduce((a, s) => a + s.frames, 0);

const files = new Set(getStaticFiles().map((f) => f.name));

export const AssetReel: React.FC = () => {
  const { durationInFrames } = useVideoConfig();
  loadFonts();
  const music = files.has("audio/music.mp3") ? "audio/music.mp3" : "audio/voxel-revolution.mp3";
  return (
    <AbsoluteFill style={{ background: "#04050a", fontFamily: FONT_STACK }}>
      <Audio
        src={staticFile(music)}
        volume={(f) =>
          interpolate(f, [0, 20, durationInFrames - 110, durationInFrames - 30], [0, 0.6, 0.6, 0], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          })
        }
      />
      <Series>
        {REEL_SCENES.map((s) => (
          <Series.Sequence key={s.id} durationInFrames={s.frames}>
            <s.C />
          </Series.Sequence>
        ))}
      </Series>
    </AbsoluteFill>
  );
};
