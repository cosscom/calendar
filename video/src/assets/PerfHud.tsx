import React from "react";
import { AbsoluteFill, interpolate, random, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { MONO_STACK } from "../ui";
import { HUES, HUE_STEPS } from "./EventBlock";
import perf from "../markers/perf.json";

const eoE = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * Math.max(0, t)));

const SCATTER = Array.from({ length: 110 }, (_, i) => ({
  x: random(`sx${i}`) * 97,
  y: random(`sy${i}`) * 94,
  w: 2.5 + random(`sw${i}`) * 7,
  h: 2 + random(`sh${i}`) * 5,
  c: HUE_STEPS[HUES[i % HUES.length]][0],
}));

const BARS = Array.from({ length: 56 }, (_, i) => perf.avgMs + (random(`bar${i}`) - 0.5) * perf.avgMs * 0.8);

/** The scale scene HUD — every number is measured (capture/perf.mjs → markers/perf.json). */
export const PerfHud: React.FC<{ at?: number }> = ({ at = 0 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const f = frame - at;
  const cardT = spring({ frame: f - 6, fps, config: { damping: 16, stiffness: 200 } });
  const count = Math.round(perf.count * eoE((f - 8) / 50));
  const shown = Math.min(BARS.length, Math.max(0, Math.floor((f - 10) * 1.4)));

  return (
    <AbsoluteFill>
      {SCATTER.map((b, i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            left: `${b.x}%`,
            top: `${b.y}%`,
            width: `${b.w}%`,
            height: `${b.h}%`,
            borderRadius: 5,
            background: b.c,
            opacity: 0.15 * interpolate(f, [i * 0.35, i * 0.35 + 10], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
          }}
        />
      ))}
      <div
        style={{
          position: "absolute",
          left: 72,
          top: 64,
          display: "flex",
          alignItems: "center",
          gap: 34,
          padding: "24px 34px",
          borderRadius: 22,
          background: "rgba(6,7,12,0.82)",
          border: "1px solid rgba(255,255,255,0.1)",
          opacity: cardT,
          transform: `translateY(${(1 - cardT) * 18}px)`,
        }}
      >
        <div>
          <div style={{ fontFamily: MONO_STACK, fontSize: 58, fontWeight: 700, color: "#4ade80", letterSpacing: -1 }}>
            {perf.avgMs} ms
          </div>
          <div style={{ fontFamily: MONO_STACK, fontSize: 17, letterSpacing: 3, color: "#8b90a3", marginTop: 6 }}>AVG FRAME</div>
        </div>
        <svg width={250} height={64} style={{ display: "block" }}>
          <line x1={0} y1={64 - perf.avgMs * 3} x2={250} y2={64 - perf.avgMs * 3} stroke="rgba(255,255,255,0.16)" strokeDasharray="3 5" />
          {BARS.slice(0, shown).map((v, i) => {
            const h = Math.min(62, v * 3);
            return <rect key={i} x={i * 4.5} y={64 - h} width={3.1} height={h} fill="#818cf8" />;
          })}
        </svg>
        <div>
          <div style={{ fontFamily: MONO_STACK, fontSize: 44, fontWeight: 700, color: "#f2f2f5", letterSpacing: -1, fontVariantNumeric: "tabular-nums" }}>
            {count.toLocaleString("en-US")}
          </div>
          <div style={{ fontFamily: MONO_STACK, fontSize: 17, letterSpacing: 3, color: "#8b90a3", marginTop: 6 }}>EVENTS</div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
