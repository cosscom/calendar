import React from "react";
import { spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Capture, ChordOverlay, Shade } from "../Capture";
import { Kinetic, Stage, Window, inLength } from "../kinetic/Kinetic";
import markers from "../markers/scale.json";
import perf from "../markers/perf.json";
import { MONO_STACK } from "../ui";

export const SCALE_FROM = 12;
export const SCALE_RATE = 1.15;
const FROM = SCALE_FROM;
const RATE = SCALE_RATE;

const Stat: React.FC<{ v: string; k: string; delay: number }> = ({ v, k, delay }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = spring({ frame: frame - delay, fps, config: { damping: 16, stiffness: 200 } });
  return (
    <div style={{ opacity: t, transform: `translateY(${(1 - t) * 14}px)`, textAlign: "right" }}>
      <div style={{ fontFamily: MONO_STACK, color: "#f4f4f8", fontSize: 54, fontWeight: 700, letterSpacing: -1 }}>{v}</div>
      <div style={{ color: "#8b90a3", fontSize: 20, letterSpacing: 2, textTransform: "uppercase" }}>{k}</div>
    </div>
  );
};

const CARD1 = `*${perf.count.toLocaleString()}* events`;
const WINDOW = inLength(CARD1, "chars") + 8;
const CARD2 = 130;

export const Scale: React.FC = () => (
  <Stage>
    <Window at={WINDOW}>
      <Capture name="scale" from={FROM} rate={RATE} />
      <Shade top bottom />
      <div style={{ position: "absolute", right: 56, top: 48, display: "flex", flexDirection: "column", gap: 18, alignItems: "flex-end", padding: "18px 26px 20px", borderRadius: 18, background: "rgba(6,7,12,0.78)", border: "1px solid rgba(255,255,255,0.1)", backdropFilter: "blur(12px)" }}>
        <Stat v={`${perf.avgMs} ms`} k="avg frame · measured, headless Chromium" delay={WINDOW + 10} />
        <Stat v={`${perf.p95Ms} ms`} k="p95 frame · scroll, month, agenda, year" delay={WINDOW + 20} />
      </div>
      <ChordOverlay markers={markers} from={FROM} rate={RATE} size={60} bottom={56} />
    </Window>
    <Kinetic text={CARD1} mode="chars" size={160} hold={20} park until={CARD2} />
    <Kinetic text={`${Math.round(perf.avgMs)} ms a frame`} mode="fade" size={44} weight={600} at={CARD2} hold={70} y={488} />
  </Stage>
);
