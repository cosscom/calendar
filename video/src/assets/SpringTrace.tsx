import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { MONO_STACK } from "../ui";
import { EventBlock, WeekSil } from "./EventBlock";

export type SpringSamples = { pts: number[]; ms: number; over: number };

export const springSamples = (stiffness = 180, damping = 12, mass = 1): SpringSamples => {
  const dt = 1 / 240;
  let x = 0,
    v = 0,
    over = 0,
    settled = 0;
  const pts = [0];
  for (let i = 0; i < 240 * 8; i++) {
    const a = (-stiffness * (x - 1) - damping * v) / mass;
    v += a * dt;
    x += v * dt;
    pts.push(x);
    if (x - 1 > over) over = x - 1;
    if (Math.abs(x - 1) < 0.001 && Math.abs(v) < 0.002) {
      if (++settled > 12) break;
    } else settled = 0;
  }
  return { pts, ms: (pts.length - 1) * dt * 1000, over };
};

export const sampleAt = (s: SpringSamples, t: number) => {
  const i = Math.max(0, Math.min(1, t)) * (s.pts.length - 1);
  const lo = Math.floor(i);
  const hi = Math.min(lo + 1, s.pts.length - 1);
  return s.pts[lo] + (s.pts[hi] - s.pts[lo]) * (i - lo);
};

const S = springSamples(180, 12, 1);
const STIFF = 180;
const DAMP = 12;

/** The cold-open overlay: the drag's spring drawn beside the release, in slow motion. */
export const SpringTrace: React.FC<{ at?: number; slowmo?: number }> = ({ at = 0, slowmo = 2 }) => {
  const frame = useCurrentFrame();
  const f = frame - at;
  const settleFrames = (S.ms / 1000) * 30 * slowmo;
  const t = Math.max(0, Math.min(1, f / settleFrames));

  const W = 860;
  const H = 460;
  const pad = 26;
  const yMax = 1 + S.over * 1.2;
  const y = (v: number) => H - pad - (v / yMax) * (H - 2 * pad);
  const x = (p: number) => pad + p * (W - 2 * pad);
  let d = "";
  for (let i = 0; i <= 200; i++) {
    const p = i / 200;
    d += `${i ? "L" : "M"}${x(p).toFixed(1)} ${y(sampleAt(S, p)).toFixed(1)} `;
  }
  const v = sampleAt(S, t);
  const travel = 430;

  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
      <div style={{ display: "flex", gap: 56, alignItems: "stretch" }}>
        <div style={{ width: W, borderRadius: 20, border: "1px solid rgba(255,255,255,0.1)", background: "rgba(6,7,12,0.6)", padding: "18px 18px 8px" }}>
          <svg viewBox={`0 0 ${W} ${H}`} width={W - 36} style={{ display: "block" }}>
            <line x1={pad} y1={y(1)} x2={W - pad} y2={y(1)} stroke="rgba(255,255,255,0.16)" strokeDasharray="4 7" />
            <line x1={pad} y1={y(0)} x2={W - pad} y2={y(0)} stroke="rgba(255,255,255,0.08)" />
            <path d={d} fill="none" stroke="#818cf8" strokeWidth={4} strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - t} />
            <circle cx={x(t)} cy={y(v)} r={9} fill="#f2f2f5" />
            <text x={W - pad} y={y(1) - 12} textAnchor="end" fill="rgba(255,255,255,0.4)" fontSize={17} fontFamily={MONO_STACK}>
              target
            </text>
          </svg>
          <div style={{ fontFamily: MONO_STACK, fontSize: 20, color: "#8b90a3", padding: "8px 10px 12px" }}>
            stiffness {STIFF} · damping {DAMP} · settles {Math.round(S.ms)} ms · overshoot {(S.over * 100).toFixed(1)}%
          </div>
        </div>
        <div style={{ position: "relative", width: 720, borderRadius: 20, border: "1px solid rgba(255,255,255,0.08)", overflow: "hidden" }}>
          <WeekSil />
          <div style={{ position: "absolute", left: 48, top: "50%", transform: `translate(${v * travel}px, -50%)`, width: 230 }}>
            <EventBlock title="Design sync" time="9:30 – 10:15" hue="violet" selected s={2.1} />
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
