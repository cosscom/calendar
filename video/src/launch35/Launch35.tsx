import React from "react";
import { loadFont } from "@remotion/google-fonts/Manrope";
import {
  AbsoluteFill,
  Sequence,
  Series,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { ScaleDownFade } from "../components/remocn/scale-down-fade";
import { ShortSlideRight } from "../components/remocn/short-slide-right";
import { KineticCenterBuild } from "../components/remocn/kinetic-center-build";
import { LineByLineSlide } from "../components/remocn/line-by-line-slide";
import { Typewriter } from "../components/remocn/typewriter";
import { ShaderSimplexNoise } from "../components/remocn/shader-simplex-noise";
import { ShaderSmokeRing } from "../components/remocn/shader-smoke-ring";
import { CameraCapture, Capture, CAP_H, CAP_W, type Markers } from "../Capture";
import cmdk from "../markers/cmdk.json";
import designMode from "../markers/design-mode.json";
import keys from "../markers/keys.json";
import physicsWeld from "../markers/physics-weld.json";

const { fontFamily } = loadFont("normal", {
  weights: ["400", "600", "700"],
  subsets: ["latin"],
});

const BG = "#141318";
const TEXT = "#f4f1e9";
const MUTED = "#b9b4ad";
const ACCENT = "#ef4444";
const RED_DARK = "#31161c";
const FEATURE_BEAT_FRAMES = 75;

const SCENE = {
  pain: 90,
  reveal: 140,
  tagline: 60,
  positioning: 75,
  montage: FEATURE_BEAT_FRAMES * 6,
  value: 120,
  install: 150,
  outro: 149,
} as const;

export const LAUNCH_35_FRAMES = Object.values(SCENE).reduce((total, frames) => total + frames, 0);

const RadialScrim: React.FC<{ opacity?: number }> = ({ opacity = 0.72 }) => (
  <AbsoluteFill
    style={{
      background: `radial-gradient(circle at 50% 46%, rgba(20,19,24,${opacity * 0.36}) 0%, rgba(20,19,24,${opacity}) 68%, rgba(20,19,24,0.96) 100%)`,
    }}
  />
);

const EdgeRule: React.FC = () => (
  <div
    style={{
      position: "absolute",
      left: 92,
      top: 92,
      width: 56,
      height: 4,
      background: ACCENT,
    }}
  />
);

const Pain: React.FC = () => (
  <AbsoluteFill>
    <EdgeRule />
    <Series>
      <Series.Sequence durationInFrames={45}>
        <ScaleDownFade text="Calendar UI is deceptively hard." fontSize={94} fontWeight={600} color={TEXT} />
      </Series.Sequence>
      <Series.Sequence durationInFrames={45}>
        <ScaleDownFade text="Every interaction has to feel right." fontSize={98} fontWeight={700} color={TEXT} />
      </Series.Sequence>
    </Series>
  </AbsoluteFill>
);

const Reveal: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame, fps, config: { damping: 200 }, durationInFrames: 24 });

  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
      <div
        style={{
          color: TEXT,
          fontSize: 172,
          fontWeight: 700,
          lineHeight: 1,
          opacity: enter,
          transform: `scale(${interpolate(enter, [0, 1], [1.04, 1])})`,
        }}
      >
        Meet kloq<span style={{ color: ACCENT }}>.dev</span>
      </div>
    </AbsoluteFill>
  );
};

const Tagline: React.FC = () => (
  <AbsoluteFill>
    <ShortSlideRight
      text="A calendar obsessed with micro-perfection."
      fontSize={96}
      fontWeight={600}
      color={TEXT}
      distance={36}
      staggerDelay={3}
    />
  </AbsoluteFill>
);

const Positioning: React.FC = () => (
  <AbsoluteFill>
    <KineticCenterBuild
      text="Like shadcn, for calendars."
      fontSize={114}
      fontWeight={700}
      color={TEXT}
      entryOffset={112}
    />
  </AbsoluteFill>
);

type RecordedSceneProps = {
  label: string;
  children: React.ReactNode;
};

const RECORDING_WIDTH = 1480;
const RECORDING_HEIGHT = Math.round((RECORDING_WIDTH * CAP_H) / CAP_W);
const RECORDING_SCALE = RECORDING_WIDTH / CAP_W;
const RECORDING_LEFT = (1920 - RECORDING_WIDTH) / 2;

const RecordedScene: React.FC<RecordedSceneProps> = ({ label, children }) => {
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <RadialScrim opacity={0.78} />
      <div
        style={{
          position: "absolute",
          left: RECORDING_LEFT,
          top: 84,
          width: RECORDING_WIDTH,
          height: RECORDING_HEIGHT,
          overflow: "hidden",
          border: "1px solid rgba(244,241,233,0.14)",
          background: "#0b0b0e",
          boxShadow: "0 24px 80px rgba(0,0,0,0.38)",
        }}
      >
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: CAP_W,
            height: CAP_H,
            transform: `scale(${RECORDING_SCALE})`,
            transformOrigin: "0 0",
          }}
        >
          {children}
        </div>
      </div>
      <div
        style={{
          position: "absolute",
          left: RECORDING_LEFT,
          right: RECORDING_LEFT,
          bottom: 82,
          display: "flex",
          alignItems: "flex-end",
        }}
      >
        <div style={{ color: TEXT, fontSize: 68, fontWeight: 600, lineHeight: 1.04 }}>{label}</div>
      </div>
    </AbsoluteFill>
  );
};

const THEME_TILE_WIDTH = 908;
const THEME_TILE_HEIGHT = (THEME_TILE_WIDTH * CAP_H) / CAP_W;
const THEME_TILE_SCALE = THEME_TILE_WIDTH / CAP_W;

const ThemeGrid: React.FC = () => (
  <AbsoluteFill
    style={{
      display: "grid",
      gridTemplateColumns: `repeat(2, ${THEME_TILE_WIDTH}px)`,
      gridTemplateRows: `repeat(2, ${THEME_TILE_HEIGHT}px)`,
      gap: 24,
      placeContent: "center",
      background: "#0b0b0e",
    }}
  >
    {[12, 52, 92, 115].map((from) => (
      <div
        key={from}
        style={{
          position: "relative",
          width: THEME_TILE_WIDTH,
          height: THEME_TILE_HEIGHT,
          overflow: "hidden",
          border: "1px solid rgba(244,241,233,0.16)",
          background: BG,
        }}
      >
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: CAP_W,
            height: CAP_H,
            transform: `scale(${THEME_TILE_SCALE})`,
            transformOrigin: "0 0",
          }}
        >
          <Capture name="themes" from={from} to={from + FEATURE_BEAT_FRAMES} rate={1} />
        </div>
      </div>
    ))}
  </AbsoluteFill>
);

const Montage: React.FC = () => (
  <Series>
    <Series.Sequence durationInFrames={FEATURE_BEAT_FRAMES}>
      <RecordedScene label="Hand-tuned drag physics">
        <CameraCapture
          name="physics-weld"
          track={physicsWeld as Markers}
          from={6}
          to={6 + FEATURE_BEAT_FRAMES}
          rate={60 / FEATURE_BEAT_FRAMES}
          zoom={1.3}
          smooth={0.1}
        />
      </RecordedScene>
    </Series.Sequence>
    <Series.Sequence durationInFrames={FEATURE_BEAT_FRAMES}>
      <RecordedScene label="Natural-language quick add">
        <CameraCapture name="cmdk" track={cmdk as Markers} from={110} to={230} rate={120 / FEATURE_BEAT_FRAMES} zoom={1.3} camera={[0.5, 0.32]} />
      </RecordedScene>
    </Series.Sequence>
    <Series.Sequence durationInFrames={FEATURE_BEAT_FRAMES}>
      <RecordedScene label="Remappable keybindings">
        <CameraCapture name="keys" track={keys as Markers} from={45} to={170} rate={125 / FEATURE_BEAT_FRAMES} zoom={1.18} smooth={0.08} />
      </RecordedScene>
    </Series.Sequence>
    <Series.Sequence durationInFrames={FEATURE_BEAT_FRAMES}>
      <RecordedScene label="Six animated views">
        <Capture name="views" from={15} to={225} rate={210 / FEATURE_BEAT_FRAMES} />
      </RecordedScene>
    </Series.Sequence>
    <Series.Sequence durationInFrames={FEATURE_BEAT_FRAMES}>
      <RecordedScene label="Figma-style design mode">
        <CameraCapture name="design-mode" track={designMode as Markers} from={8} to={158} rate={150 / FEATURE_BEAT_FRAMES} zoom={1.14} camera={[0.62, 0.5]} />
      </RecordedScene>
    </Series.Sequence>
    <Series.Sequence durationInFrames={FEATURE_BEAT_FRAMES}>
      <RecordedScene label="Nineteen light-and-dark themes">
        <ThemeGrid />
      </RecordedScene>
    </Series.Sequence>
  </Series>
);

const Value: React.FC = () => (
  <AbsoluteFill>
    <LineByLineSlide
      text={"Every feature, free on npm.\nSix views. Nineteen themes.\nOr own the source."}
      fontSize={78}
      fontWeight={600}
      color={TEXT}
      distance={64}
    />
  </AbsoluteFill>
);

const Install: React.FC = () => {
  const frame = useCurrentFrame();
  const shellOpacity = interpolate(frame, [38, 52], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const shellY = interpolate(frame, [38, 58], [28, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill>
      <Sequence durationInFrames={60} premountFor={30}>
        <ScaleDownFade text="Own the source." fontSize={78} fontWeight={600} color={MUTED} />
      </Sequence>
      <div
        style={{
          position: "absolute",
          left: 380,
          top: 380,
          width: 1160,
          height: 320,
          border: "1px solid rgba(244,241,233,0.14)",
          background: "rgba(9,9,12,0.84)",
          boxShadow: "0 22px 70px rgba(0,0,0,0.34)",
          opacity: shellOpacity,
          transform: `translateY(${shellY}px)`,
          overflow: "hidden",
        }}
      >
        <div style={{ height: 50, borderBottom: "1px solid rgba(244,241,233,0.1)", display: "flex", alignItems: "center", gap: 10, paddingLeft: 20 }}>
          {[ACCENT, "#d6a84b", "#5aa36c"].map((color) => (
            <div key={color} style={{ width: 10, height: 10, borderRadius: "50%", background: color, opacity: 0.9 }} />
          ))}
        </div>
        <Sequence from={48} durationInFrames={102} premountFor={30}>
          <div style={{ position: "absolute", inset: 0, fontFamily: '"SFMono-Regular", Consolas, "Liberation Mono", monospace', color: TEXT }}>
            <Typewriter
              text="npx shadcn@latest add @kloq/kloq"
              charsPerSecond={24}
              fontSize={42}
              fontWeight={600}
              color={TEXT}
              cursorColor={ACCENT}
            />
          </div>
        </Sequence>
      </div>
    </AbsoluteFill>
  );
};

const FreshWordmark: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const settle = spring({ frame, fps, config: { damping: 200 }, durationInFrames: 32 });

  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
      <div
        style={{
          color: TEXT,
          fontSize: 184,
          fontWeight: 700,
          lineHeight: 1,
          transform: `scale(${interpolate(settle, [0, 1], [0.92, 1])})`,
          opacity: settle,
        }}
      >
        kloq<span style={{ color: ACCENT }}>.dev</span>
      </div>
    </AbsoluteFill>
  );
};

const Outro: React.FC = () => (
  <AbsoluteFill>
    <AbsoluteFill style={{ opacity: 0.62 }}>
      <ShaderSmokeRing
        speed={0.34}
        colorBack={BG}
        colors={["#4a252c", "#8f343d", "#b6aea5"]}
        radius={0.3}
        thickness={0.54}
        scale={1.04}
      />
    </AbsoluteFill>
    <RadialScrim opacity={0.58} />
    <FreshWordmark />
  </AbsoluteFill>
);

export const Launch35: React.FC = () => (
  <AbsoluteFill style={{ background: BG, fontFamily, letterSpacing: 0 }}>
    <ShaderSimplexNoise
      speed={0.12}
      colors={[BG, "#19171c", "#21191e", RED_DARK]}
      stepsPerColor={3}
      softness={0.42}
    />
    <RadialScrim opacity={0.64} />
    <Series>
      <Series.Sequence durationInFrames={SCENE.pain} premountFor={30}>
        <Pain />
      </Series.Sequence>
      <Series.Sequence durationInFrames={SCENE.reveal} premountFor={30}>
        <Reveal />
      </Series.Sequence>
      <Series.Sequence durationInFrames={SCENE.tagline} premountFor={30}>
        <Tagline />
      </Series.Sequence>
      <Series.Sequence durationInFrames={SCENE.positioning} premountFor={30}>
        <Positioning />
      </Series.Sequence>
      <Series.Sequence durationInFrames={SCENE.montage} premountFor={30}>
        <Montage />
      </Series.Sequence>
      <Series.Sequence durationInFrames={SCENE.value} premountFor={30}>
        <Value />
      </Series.Sequence>
      <Series.Sequence durationInFrames={SCENE.install} premountFor={30}>
        <Install />
      </Series.Sequence>
      <Series.Sequence durationInFrames={SCENE.outro} premountFor={30}>
        <Outro />
      </Series.Sequence>
    </Series>
  </AbsoluteFill>
);
