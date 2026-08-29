import React from "react";
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Caption, Capture, ChordOverlay, Shade } from "../Capture";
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

export const Scale: React.FC = () => (
  <AbsoluteFill style={{ background: "#04050a" }}>
    <Capture name="scale" from={FROM} rate={RATE} />
    <Shade top bottom />
    <Caption kicker="Scale" title={`${perf.count.toLocaleString()} events in the store`} sub="Projection is lazy. Search indexes on open. The drag loop never touches React." at={2} />
    <div style={{ position: "absolute", right: 56, top: 48, display: "flex", flexDirection: "column", gap: 18, alignItems: "flex-end", padding: "18px 26px 20px", borderRadius: 18, background: "rgba(6,7,12,0.78)", border: "1px solid rgba(255,255,255,0.1)", backdropFilter: "blur(12px)" }}>
      <Stat v={`${perf.avgMs} ms`} k="avg frame · measured, headless Chromium" delay={20} />
      <Stat v={`${perf.p95Ms} ms`} k="p95 frame · scroll, month, agenda, year" delay={30} />
    </div>
    <ChordOverlay markers={markers} from={FROM} rate={RATE} size={60} bottom={56} />
  </AbsoluteFill>
);
